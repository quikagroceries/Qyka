"""Private identity uploads: how a photo of someone's ID gets to Cloudinary
without ever having a public link.

Flow:
  1. The app asks us to start an upload (POST /kyc-uploads). We make a
     kyc_uploads row, choose the Cloudinary public id ourselves, and sign the
     upload parameters with the API secret (which never leaves the server).
  2. The app sends the photo straight to Cloudinary with that signature. The
     asset is stored as type=authenticated: no URL works without a signature.
  3. The app tells us it finished (POST .../confirm). The application form
     refers to the row's id, never to a link.
  4. An admin reviewing the application gets a download link we sign, valid
     for ten minutes.

Without CLOUDINARY_API_SECRET (development only) uploads fall back to the
public chat preset and the form keeps that link - loudly warned about, and
refused in production by config.py.
"""

import hashlib
import logging
import time
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.config import settings
from app.core.enums import KycPurpose
from app.core.media import is_our_cloudinary_url
from app.kyc.models import KycUpload

logger = logging.getLogger(__name__)

# Tests swap this for httpx.MockTransport so no real request is ever made.
_transport = None

UPLOADS_PER_HOUR = 60
VIEW_LINK_SECONDS = 600


def signing_configured() -> bool:
    return bool(settings.cloudinary_api_secret and settings.cloudinary_api_key)


def sign(params: dict) -> str:
    """Cloudinary's documented request signature: the parameters sorted by
    name and joined as k=v&k=v, the API secret appended, SHA-1 as hex.
    (file, cloud_name, resource_type and api_key are never part of it.)"""
    to_sign = "&".join(f"{k}={params[k]}" for k in sorted(params) if params[k] not in (None, ""))
    return hashlib.sha1((to_sign + settings.cloudinary_api_secret).encode()).hexdigest()


async def start_upload(db: AsyncSession, *, user: User, purpose: KycPurpose) -> dict:
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = (await db.execute(
        select(func.count()).select_from(KycUpload).where(
            KycUpload.user_id == user.id, KycUpload.created_at >= since
        )
    )).scalar_one()
    if recent >= UPLOADS_PER_HOUR:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "That's a lot of photos. Please try again in a little while.")

    upload_id = uuid.uuid4()
    public_id = f"kyc/{user.id}/{upload_id}"
    row = KycUpload(id=upload_id, user_id=user.id, purpose=purpose, public_id=public_id)
    db.add(row)
    await db.flush()

    if not signing_configured():
        logger.warning("Cloudinary signing is not configured: KYC photo %s will be PUBLIC (development only)", upload_id)
        return {"id": str(upload_id), "mode": "unsigned"}

    timestamp = int(time.time())
    # `type=authenticated` is what makes the asset private.
    params = {"public_id": public_id, "timestamp": timestamp, "type": "authenticated"}
    return {
        "id": str(upload_id),
        "mode": "signed",
        "upload_url": f"https://api.cloudinary.com/v1_1/{settings.kyc_cloud_name}/image/upload",
        "api_key": settings.cloudinary_api_key,
        "timestamp": timestamp,
        "public_id": public_id,
        "type": "authenticated",
        "signature": sign(params),
    }


async def confirm_upload(
    db: AsyncSession, *, user: User, upload_id: uuid.UUID, url: str | None = None
) -> KycUpload:
    row = (await db.execute(select(KycUpload).where(KycUpload.id == upload_id))).scalar_one_or_none()
    if row is None or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Upload not found")
    if not signing_configured():
        # Development fallback: the photo went to the public preset, so we
        # keep its link (and only a link on our own account).
        if settings.environment == "production" or not url or not is_our_cloudinary_url(url):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That photo wasn't uploaded through Qyka")
        row.public_id = url[:200]
    row.confirmed_at = datetime.now(timezone.utc)
    await db.flush()
    return row


def view_url(row: KycUpload) -> str:
    """A link an admin can open to see this photo, good for ten minutes.
    Uses Cloudinary's private-download endpoint, which supports expiry for
    authenticated assets."""
    if row.public_id.startswith("http"):
        return row.public_id  # development fallback only
    expires_at = int(time.time()) + VIEW_LINK_SECONDS
    params = {
        "expires_at": expires_at,
        "format": "jpg",
        "public_id": row.public_id,
        "timestamp": int(time.time()),
        "type": "authenticated",
    }
    query = "&".join(
        f"{k}={v}" for k, v in {**params, "api_key": settings.cloudinary_api_key, "signature": sign(params)}.items()
    )
    return f"https://api.cloudinary.com/v1_1/{settings.kyc_cloud_name}/image/download?{query}"


async def uploads_by_id(db: AsyncSession, ids: list[uuid.UUID]) -> dict[uuid.UUID, KycUpload]:
    if not ids:
        return {}
    rows = (await db.execute(select(KycUpload).where(KycUpload.id.in_(ids)))).scalars().all()
    return {r.id: r for r in rows}


async def prune_unconfirmed(db: AsyncSession) -> int:
    """Uploads that were started but never finished (the app was closed, the
    network dropped) and are over a day old: remove the Cloudinary asset, if one
    got there, and the row. A row whose asset can't be removed right now is kept
    and tried again on the next run."""
    import httpx

    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    rows = (await db.execute(
        select(KycUpload).where(KycUpload.confirmed_at.is_(None), KycUpload.created_at < cutoff).limit(settings.jobs_batch_size)
    )).scalars().all()
    removed = 0
    async with httpx.AsyncClient(timeout=15, transport=_transport) as client:
        for row in rows:
            if signing_configured() and not row.public_id.startswith("http"):
                try:
                    res = await client.request(
                        "DELETE",
                        f"https://api.cloudinary.com/v1_1/{settings.kyc_cloud_name}/resources/image/authenticated",
                        params={"public_ids[]": row.public_id},
                        auth=(settings.cloudinary_api_key, settings.cloudinary_api_secret),
                    )
                except httpx.HTTPError:
                    continue  # can't reach Cloudinary: keep the row, try again next run
                if res.status_code not in (200, 404):
                    continue
            await db.delete(row)
            removed += 1
    await db.flush()
    return removed
