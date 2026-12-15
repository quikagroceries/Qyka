import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean, DateTime, Enum, Float, ForeignKey, Integer, Numeric, String, Text, func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.enums import TransactionStatus


class SpendingAuthorization(Base):
    """Per-order spending ceiling. NOT a wallet — no money sits here.

    It is a permission: the agent may transfer up to `cap` for this order.
    `spent` tracks actual vendor transfers. The float pool is the only place
    real money lives; this just bounds what the agent may draw from it.

    The cap starts at the customer's goods estimate and can be raised ONLY by
    explicit customer approval (price overage or added items).
    """

    __tablename__ = "spending_authorizations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id"), unique=True, index=True
    )
    cap: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    spent: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class StallStatus:
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class Seller(Base):
    """A market seller as an entity, separate from the account that receives.

    Registered separately so price/behaviour can be tracked per seller even
    when payment routes through a third-party account (POS/neighbour).
    """

    __tablename__ = "sellers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    market_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    name: Mapped[str] = mapped_column(String(120))
    stall_description: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Captured once, from the registering agent's device, at the moment they
    # save the stall - a single point, not a tracked path (see Market's own
    # lat/lng, which is geocoded once from the market name; this is the same
    # idea, sourced from the phone's GPS instead). Never blocks stall
    # creation if location isn't available - same "never blocks" convention
    # as VendorTransfer.photo_ref.
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    # That point against the market's walked edges (markets/perimeter.py): "inside"; "unchecked" (not walked yet);
    # or, for an admin to review (the Hub can't confirm these), "outside" or "vague" (GPS too rough to tell).
    # Empty for stalls registered before the check existed. A faked location is never saved.
    location_check: Mapped[str | None] = mapped_column(String(16), nullable=True)
    # How sure the phone was of that point, in metres.
    location_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    # How far outside the edges it was, when "outside".
    location_outside_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Where the market's Hub shopkeeper pinned it, standing at the stall (stalls/service.pin): more accurate than the
    # agent's quick reading above, which is kept as the record of where it was registered from. The map and
    # "Show on map" use the pin when there is one (best_location).
    pinned_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    pinned_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    pinned_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pinned_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    def best_location(self) -> tuple[float, float] | None:
        """Where the stall is, as best we know: the Hub's pin, else where it was registered from."""
        if self.pinned_latitude is not None and self.pinned_longitude is not None:
            return self.pinned_latitude, self.pinned_longitude
        if self.latitude is not None and self.longitude is not None:
            return self.latitude, self.longitude
        return None

    # Where its money goes. Agents can only pay a stall, never a typed-in account (jit.service.pay_vendor),
    # so this is what stops a payment being diverted to a friend. The name is the bank's, checked when the
    # stall is registered. Empty on stalls registered before payouts were kept on the stall: those can't be paid.
    account_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    bank_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    account_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # PENDING until the market's Hub shopkeeper (or an admin) confirms it's a real stall; only a CONFIRMED stall
    # can be paid. REJECTED keeps the record (and the reason) but it can never be paid.
    status: Mapped[str] = mapped_column(String(16), default="pending", server_default="confirmed", index=True)
    # The live photo of the stall taken when it was registered (a URL on our own storage).
    photo_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=True)
    # Who confirmed or rejected it, when, and (for a rejection) why: shown to the agent.
    decided_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # When admins were told it was still waiting for the hub to confirm it (stalls.service.escalate_waiting).
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A confirmed stall outside the market's walked edges is suggested to admins (markets.service.edge_suggestions):
    # "included" (a small piece was added round it) or "ignored". Empty: not looked at yet.
    edge_review: Mapped[str | None] = mapped_column(String(16), nullable=True)


class VendorAccount(Base):
    """A receiving account. Registered so first-time accounts can be flagged.

    times_used / distinct agents lets the system spot the fraud signal: an
    account only ever paid by ONE agent is almost certainly not a real vendor.
    """

    __tablename__ = "vendor_accounts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    account_number: Mapped[str] = mapped_column(String(20), index=True)
    bank_code: Mapped[str] = mapped_column(String(10))
    account_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    first_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    times_used: Mapped[int] = mapped_column(Integer, default=0)
    is_third_party: Mapped[bool] = mapped_column(Boolean, default=False)


class VendorTransfer(Base):
    """A real payment to a vendor. This IS the receipt.

    Under JIT the item's confirmed price equals this transfer's amount — the
    price and the payment are the same verified fact. `fee` is what the rail
    charged; `emtl` is the ₦50 stamp duty when >= ₦10,000.
    """

    __tablename__ = "vendor_transfers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id"), index=True
    )
    seller_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    account_number: Mapped[str] = mapped_column(String(20))
    bank_code: Mapped[str] = mapped_column(String(10))
    # The name the bank gave for this account when it was paid (see
    # jit.service.lookup_account_name) - who actually received the money.
    account_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    emtl: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    reference: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    status: Mapped[TransactionStatus] = mapped_column(
        Enum(TransactionStatus), default=TransactionStatus.PENDING
    )
    # Purchase photo (proof of goods). A reference/URL into file storage, never
    # the bytes. One photo may cover several items bought together.
    photo_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Where that photo was taken, checked by the server (jit/photos.py): "inside" the market, "outside", "faked",
    # "no_location" or "vague". The flagged ones are told to admins; none of them ever held up the payment.
    photo_check: Mapped[str | None] = mapped_column(String(16), nullable=True)
    photo_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class StallPrice(Base):
    """One line of a stall's price list: what it sells, per what, for how much. Free text on purpose, like order
    items: there is no product catalogue (orders.models.OrderItem.description). Kept by the vendor on the website
    (signed in with the phone number on the stall), or by an agent or the Hub for vendors who don't. Agents search
    these to find which stalls sell an item (stalls/prices.py); what agents actually paid there sits beside them."""

    __tablename__ = "stall_prices"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    seller_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    item: Mapped[str] = mapped_column(String(120))
    # "per basket", "per kg", "1 paint bucket"... optional.
    unit: Mapped[str | None] = mapped_column(String(60), nullable=True)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    # Who last set it: "vendor", "agent" or "hub".
    source: Mapped[str] = mapped_column(String(16))
    updated_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
