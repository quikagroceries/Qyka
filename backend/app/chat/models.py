import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    sender_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))

    # A message is either text or a photo (or, loosely, could be both) - never
    # neither. Enforced in schemas.MessageIn, not here.
    text: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # A photo is a LIVE camera photo, recorded with when and where it was taken (as the phone reported them; the
    # trusted time is created_at, which the server sets on arrival). Location is optional: poor signal in a market
    # must not stop someone sending a photo, but its absence is visible to whoever reads the chat.
    photo_taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    photo_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ChatRead(Base):
    """Where a person has read up to in one order's chat: any message from the
    OTHER participant created after `last_read_at` is unread for them. One row
    per (user, order), so unread counts are per-person - the customer reading a
    thread doesn't mark it read for the agent."""

    __tablename__ = "chat_reads"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), primary_key=True
    )
    last_read_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
