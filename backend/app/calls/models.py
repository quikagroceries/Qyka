import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Call(Base):
    """One voice call between an order's customer and its agent.

    The sound itself goes through LiveKit (the room is the order id); this row is how the two phones agree on what's
    happening: who rang whom, whether it was answered, and when it ended. A call is RINGING until the other person
    answers (ACTIVE) or turns it down (DECLINED), or the caller gives up (MISSED); it's ENDED once either hangs up.
    Ringing goes stale after RING_FOR (service.py) and then counts as missed, so a phone that died mid-ring doesn't
    leave a call ringing forever.
    """

    __tablename__ = "calls"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    caller_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    callee_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # ringing | active | ended | declined | missed
    status: Mapped[str] = mapped_column(String(16), default="ringing", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
