import uuid
from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

CONFIRMED, DECLINED, NO_ANSWER, OVERRIDE = "confirmed", "declined", "no_answer", "override"


class GuarantorCall(Base):
    """One phone call to a guarantor, as our team recorded it. A guarantor's standing is the latest outcome for the
    number that is on the form NOW (change the number and the earlier calls no longer count: it is a different
    person). Slot 0 holds the written reason when approval went ahead without both confirmed (outcome "override")."""

    __tablename__ = "guarantor_calls"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    application_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    slot: Mapped[int] = mapped_column(Integer)            # 1 or 2 (0 = the override record)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)   # normalised +234..., the number that was called
    outcome: Mapped[str] = mapped_column(String(16))
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    called_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
