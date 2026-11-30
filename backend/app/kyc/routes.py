import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.database import get_db
from app.core.enums import KycPurpose
from app.core.security import get_current_user
from app.kyc import service

router = APIRouter()


class StartUploadIn(BaseModel):
    purpose: KycPurpose


class ConfirmUploadIn(BaseModel):
    # Only used by the development fallback (no Cloudinary signing configured).
    url: str | None = Field(default=None, max_length=500)


@router.post("", status_code=201)
async def start_upload(
    body: StartUploadIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Begin a private upload of an ID document, selfie or similar. Returns
    signed parameters to send the photo straight to Cloudinary (never a public link)."""
    return await service.start_upload(db, user=user, purpose=body.purpose)


@router.post("/{upload_id}/confirm")
async def confirm_upload(
    upload_id: uuid.UUID,
    body: ConfirmUploadIn | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The app finished sending the photo; it can now be attached to an application."""
    row = await service.confirm_upload(db, user=user, upload_id=upload_id, url=body.url if body else None)
    return {"id": str(row.id), "confirmed": True}
