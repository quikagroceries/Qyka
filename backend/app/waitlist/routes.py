"""The app launch list: people who want to hear when Qyka / Qyka Hub is in
the App Store and Google Play. Public sign-up (no account), read by owners."""

import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.phone import normalize_phone
from app.waitlist.models import AppWaitlist

router = APIRouter()
admin_router = APIRouter(route_class=AuditedRoute)

_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
_PHONE = re.compile(r"^\+\d{10,15}$")


class WaitlistIn(BaseModel):
    contact: str = Field(..., min_length=5, max_length=254)
    app: Literal["qyka", "hub"] = "qyka"
    platform: Literal["android", "ios"] | None = None


def _clean(raw: str) -> tuple[str, str]:
    raw = raw.strip()
    if "@" in raw:
        email = raw.lower()
        if not _EMAIL.match(email):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That doesn't look like an email address")
        return email, "email"
    try:
        phone = normalize_phone(raw)
    except HTTPException:
        phone = ""
    if not _PHONE.match(phone):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a phone number or an email address")
    return phone, "phone"


@router.post("", status_code=204)
async def join(body: WaitlistIn, db: AsyncSession = Depends(get_db)) -> None:
    """Add a contact to the launch list. Joining again (same contact, same app)
    is a quiet no-op, so the form never reveals who is already on it."""
    contact, kind = _clean(body.contact)
    existing = (await db.execute(
        select(AppWaitlist).where(AppWaitlist.contact == contact, AppWaitlist.app == body.app)
    )).scalar_one_or_none()
    if existing is None:
        db.add(AppWaitlist(contact=contact, kind=kind, app=body.app, platform=body.platform))
    elif body.platform and not existing.platform:
        existing.platform = body.platform
    await db.flush()


@admin_router.get("")
async def launch_list(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin(owner_only=True)),
) -> dict:
    """Everyone waiting for the apps, newest first, with counts - to tell them at launch."""
    rows = (await db.execute(select(AppWaitlist).order_by(AppWaitlist.created_at.desc()))).scalars().all()
    counts = dict((await db.execute(select(AppWaitlist.app, func.count()).group_by(AppWaitlist.app))).all())
    return {
        "counts": {"qyka": counts.get("qyka", 0), "hub": counts.get("hub", 0)},
        "entries": [
            {"contact": r.contact, "kind": r.kind, "app": r.app, "platform": r.platform,
             "created_at": r.created_at.isoformat() if r.created_at else None}
            for r in rows
        ],
    }
