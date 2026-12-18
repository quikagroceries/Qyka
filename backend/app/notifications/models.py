import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(50))  # e.g. "payment_due"
    message: Mapped[str] = mapped_column(Text)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    # When the push job dealt with it (sent to the person's phones, or skipped: no phone, or too old). NULL = not yet.
    pushed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PushToken(Base):
    """A phone that can receive push notifications for a signed-in person: the
    Expo push token one of the apps registered after sign-in (Expo relays it
    through Firebase on Android and Apple's service on iPhone). Removed on
    sign-out, or when Expo says the app was uninstalled."""

    __tablename__ = "push_tokens"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    token: Mapped[str] = mapped_column(String(255), unique=True)
    app: Mapped[str] = mapped_column(String(20))        # "qyka" | "hub": which app's name goes on the notification
    platform: Mapped[str] = mapped_column(String(20))   # "android" | "ios"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WhatsAppMessage(Base):
    """An order update we sent on WhatsApp (notifications/whatsapp.py). Meta only says later, through the webhook,
    whether it was delivered or failed; this row is how a failure finds the update again to send it by SMS instead."""

    __tablename__ = "whatsapp_messages"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Meta's id for the message ("wamid...."), which the webhook reports statuses against.
    wamid: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    order_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    kind: Mapped[str] = mapped_column(String(50))
    message: Mapped[str] = mapped_column(Text)
    phone: Mapped[str] = mapped_column(String(32))
    # sent | delivered | read | failed - the latest Meta has told us.
    status: Mapped[str] = mapped_column(String(16), default="sent")
    error_code: Mapped[int | None] = mapped_column(nullable=True)
    # The SMS that went out instead after a failure (only for the critical kinds).
    sms_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
