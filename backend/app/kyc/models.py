import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.enums import KycPurpose


class KycUpload(Base):
    """One private identity document or selfie someone is uploading for an
    application (ID card, proof of address, selfie, licence...).

    The photo itself lives in Cloudinary as an `authenticated` asset - there
    is no public URL for it, ever. This row is the server's record of who
    may reference it: the application form stores the row's id, never a link,
    and an admin sees the image only through a short-lived signed URL.
    """

    __tablename__ = "kyc_uploads"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    purpose: Mapped[KycPurpose] = mapped_column(Enum(KycPurpose))
    # Cloudinary public id, chosen by the server (kyc/<user>/<uuid>) so the
    # client can't point us at some other asset.
    public_id: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Set when the client reports the upload finished; only confirmed
    # uploads may be attached to a submitted application.
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
