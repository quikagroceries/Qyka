import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class MarketPrice(Base):
    """One line of a market's price guide: what an everyday item usually costs there, so customers can plan their list
    and budget before ordering ("Tomatoes, small basket: ₦3,000 - ₦4,000").

    Kept by Qyka staff (any market) and by the market's Hub shopkeeper (their own market). It is a guide, not a price
    list anyone sells from: agents still bargain, and what they actually paid is shown beside it (see service.guide).
    """

    __tablename__ = "market_prices"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    market_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("markets.id", ondelete="CASCADE"), index=True)
    item: Mapped[str] = mapped_column(String(80))
    # "per small basket", "per paint", "per bottle" - what the price is for. Free text, like the rest of Qyka's lists.
    unit: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # One of the market food categories (produce, provisions, protein, spices, fish, grains, household).
    category: Mapped[str] = mapped_column(String(20), default="provisions")
    # The usual range; price_high is empty when there is one usual price.
    price_low: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    price_high: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # Who last set it: "staff" or "hub".
    updated_by_role: Mapped[str] = mapped_column(String(10), default="staff")
