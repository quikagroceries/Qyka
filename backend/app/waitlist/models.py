import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AppWaitlist(Base):
    """Someone who asked to be told when the Qyka (or Qyka Hub) app is in the
    stores, from the website's "Coming soon" buttons. One row per contact per
    app: signing up twice changes nothing."""

    __tablename__ = "app_waitlist"
    __table_args__ = (UniqueConstraint("contact", "app", name="uq_app_waitlist_contact_app"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contact: Mapped[str] = mapped_column(String(254))       # +234... or a lower-cased email
    kind: Mapped[str] = mapped_column(String(10))           # "phone" | "email"
    app: Mapped[str] = mapped_column(String(10))            # "qyka" | "hub"
    platform: Mapped[str | None] = mapped_column(String(10), nullable=True)  # "android" | "ios" | None (didn't say)
    name: Mapped[str | None] = mapped_column(String(80), nullable=True)      # as they typed it
    city: Mapped[str | None] = mapped_column(String(60), nullable=True)      # as they typed it, e.g. "Ibadan"
    role: Mapped[str | None] = mapped_column(String(10), nullable=True)      # "customer" | "agent" | "rider"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # When this sign-up went out in the owners' daily digest email (waitlist/digest.py); None = not yet.
    reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
