import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Hub(Base):
    """A drop-off point inside a market, run by one shopkeeper.

    Agents drop the goods they've bought here; the shopkeeper confirms
    receipt and hands them to a rider. A market normally has one hub but
    nothing stops it having several, so market_id is deliberately NOT unique.
    A shopkeeper runs exactly one hub (user_id is unique).
    Created by approving a shopkeeper application (or by an owner admin
    directly). A new hub takes no drop-offs until its shopkeeper has worked
    through the setup checklist in Qyka Hub (setup_completed_at): photo,
    payout bank, and how a hub works. `is_live` is the one test for that.
    """

    __tablename__ = "hubs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    market_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    # Set when the shopkeeper finishes the setup checklist; until then agents can't drop here.
    setup_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # When our team last sent the WhatsApp invite to download Qyka Hub (admin > Hubs).
    invite_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    @classmethod
    def live(cls):
        """SQL filter for hubs agents may drop at: switched on AND set up."""
        return (cls.is_active.is_(True)) & (cls.setup_completed_at.is_not(None))
