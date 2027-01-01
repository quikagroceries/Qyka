import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Float,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.enums import OrderStatus
from app.payments.models import JsonType


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), index=True
    )
    # ONLY ever set once the customer accepts a proposal (or an admin
    # manually assigns) - see proposed_agent_id below for the pre-acceptance
    # candidate. Every other part of the app that gates on "is this agent
    # on this order" (chat, /orders/mine, JIT, delivery) keys off THIS field
    # specifically, which is exactly what keeps a proposed-but-not-yet-
    # accepted agent from seeing or touching the order at all.
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    # The agent currently proposed, pending the customer's accept / see
    # another - set while status is PROPOSED, cleared the moment it resolves
    # either way (accepted -> becomes agent_id; none left -> back to DRAFT).
    proposed_agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    # Every agent the customer has tapped "see another" past, for THIS
    # order - the exclude-list so re-proposing never repeats one they
    # already turned down. A JSON array of agent user-ids (not FK-enforced,
    # same loose-reference convention as agent_id itself).
    rejected_agent_ids: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Set when nobody was free and the customer chose "tell me when an agent
    # is free": the match_waiting_orders job proposes the next free agent and
    # notifies them, then clears this. None = not waiting.
    agent_wait_since: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Stamped every time agent_id is set (initial auto-assign, admin assign,
    # or re-assign after a release) - the customer-facing status timeline's
    # "Agent assigned" step. Always earlier than paid_at: an agent must be
    # assigned before shopping (and therefore payment) can happen at all.
    agent_assigned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # The rider's USER id (same convention as agent_id). Set when a rider
    # claims the order from the pool - see riders/service.py and the rider
    # custody columns further down.
    rider_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )
    market_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))

    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus), default=OrderStatus.DRAFT, index=True
    )

    # Fees, computed once shopping completes. Money is ALWAYS Numeric/Decimal.
    items_total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    # The service fee - 7.5% of goods, the single customer-facing fee line -
    # and its internal split (orders/fees.py). Named `combined_fee` from the
    # old model; company_share may be NEGATIVE (agent overtime on a cheap order).
    combined_fee: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    company_share: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    agent_share: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    # Pass-through costs the customer covers on their own lines.
    emtl_total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    transfer_fees_total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    delivery_fee: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    # What the rider and the hub earn for this order, snapshotted from the
    # admin's fee settings when the order is CREATED - changing the settings
    # later never touches an order already in progress. Paid out of the float
    # pool on delivery confirmation (delivery/service.py::confirm_delivery).
    rider_fee: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00"), server_default="0"
    )
    hub_fee: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00"), server_default="0"
    )
    grand_total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )

    # Risk model: the payment gate. Nothing dispatches until paid, and the
    # window closes at this timestamp -> auto-cancel if unpaid.
    payment_window_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Stamped exactly once, the moment the order first reaches PAID (wallet
    # or confirmed Paystack webhook - see payments.service). Drives the
    # agent's earnings-by-day dashboard; distinct from created_at, which can
    # be days earlier than when the customer actually paid.
    paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Agent fee is time-based, so we stamp when shopping actually began.
    shopping_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Pre-shopping estimate: the only total that exists before bargaining.
    # A must_prepay customer's 100% deposit. Combined (goods + delivery + fee) -
    # NOT what the spending authorization cap should be (see goods_estimate).
    estimated_value: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    # Goods-only portion of the pre-shopping estimate (listed_items_total at
    # creation, before delivery/fee are added). This - never estimated_value
    # - is what the agent's spending authorization cap is set from: the
    # authorization exists to bound vendor spending (goods), and delivery/fee
    # are never paid through it, so including them in the cap would let an
    # agent overspend real goods money by roughly a delivery-quote's worth.
    goods_estimate: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )

    # Deposit taken up front on orders past the threshold. This is PARTIAL
    # PAYMENT, not a held sum — it counts toward the final bill.
    deposit_amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00")
    )
    deposit_paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Where the courier delivers to. Captured now; used for courier quotes
    # once Kwik/Sendbox are integrated.
    delivery_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    # "Green gate, next to the pharmacy": what the rider needs when the pin is not enough.
    delivery_landmark: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Delivering to someone else ("you pay, Mum receives"): who meets the rider. When set, the rider sees and
    # calls this person, and the drop-off code is also texted to this phone. Empty when the customer receives it.
    recipient_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    recipient_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # The shopping list as a voice note, for people who would rather say it than type it: a link to the
    # recording on our Cloudinary account (checked by core.media), and how long it is. The agent plays it
    # while shopping. The order still carries its items: a spoken list arrives as one budget item.
    voice_note_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    voice_note_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # The shopping list as photos of a handwritten list (a JSON array of links on our Cloudinary account, up to 3
    # pages). Works like the voice note: the order arrives as one budget item and the agent reads the photos and
    # writes the list up before buying (see service.write_up_voice_list).
    list_photos: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Packing photos (proof the full order was assembled and handed to courier).
    # A JSON array of storage refs — never the bytes. Uploads must NEVER block
    # the money or the handover; they attach best-effort.
    packing_photos: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Drop-off coordinates for courier quotes. From a map pin or geocoding.
    dropoff_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    dropoff_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Legacy: tracking reference from the old third-party courier. Nothing
    # sets it any more (riders claim jobs in-app); kept so past orders still
    # show theirs.
    courier_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # The outside courier carrying this order (delivery/courier.py): who, their number, and what they charge Qyka.
    # courier_cost is ours to know - never send it to the customer (orders/schemas.py leaves it out on purpose).
    courier_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    courier_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    courier_cost: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    # Short PIN shown to the customer and given to the rider at drop-off; the
    # rider app checks it (riders/service.py::deliver). Generated when the
    # shopkeeper releases the goods to the rider.
    handover_code: Mapped[str | None] = mapped_column(String(8), nullable=True)

    # Status-timeline timestamps (packed/dispatched/delivered) - each stamped
    # exactly once, at the matching transition in delivery.service. Together
    # with created_at/agent_assigned_at/paid_at above, these back the
    # customer's post-payment status feed end to end.
    # packed_at is stamped when the shopkeeper marks the order ready for a
    # rider (READY_FOR_PICKUP) - the timeline's "packed" step.
    packed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Hub custody: which hub the agent dropped at, when, and when the
    # shopkeeper confirmed receipt. hub_missing_item_ids lists item ids the
    # shopkeeper did NOT see arrive (receipt is still recorded - accountability
    # catches up, the goods never wait on it).
    hub_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )
    dropped_at_hub_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    hub_received_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    hub_missing_item_ids: Mapped[list | None] = mapped_column(JSON, nullable=True)
    hub_receipt_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The fee rules this order is priced by, copied from the platform settings
    # when it was created (orders/fees.py PricingConfig). NULL on orders from
    # before pricing was editable: they were priced by the built-in defaults.
    pricing: Mapped[dict | None] = mapped_column(JsonType, nullable=True)
    # Rider custody (rider_id above). A rider claims a ready order from the pool, which also
    # issues pickup_code: the rider shows it at the hub and the shopkeeper
    # enters it to release the goods. rider_delivered_at is the rider
    # confirming drop-off with the customer's handover_code; the customer's
    # own confirmation (not this) still ends the order and releases payouts.
    rider_claimed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    pickup_code: Mapped[str | None] = mapped_column(String(8), nullable=True)
    rider_delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    dispatched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Live tracking while out for delivery (tracking/service.py). The rider's latest position, sent every few
    # seconds, and the last road route from there to the customer's door from Google (with live traffic): the
    # encoded polyline, and when Google expects the rider to arrive. Cleared once the order is delivered.
    rider_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    rider_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    rider_heading: Mapped[float | None] = mapped_column(Float, nullable=True)
    rider_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    route_polyline: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_eta_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    route_distance_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    route_computed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    @property
    def delivery_quote(self) -> Decimal:
        """What delivery was quoted at when this order was created - the
        pre-shopping estimate shows this, not today's (possibly changed) rate."""
        from app.orders.fees import PricingConfig

        return PricingConfig.from_snapshot(self.pricing).delivery_fee

    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id"), index=True
    )

    # DELIBERATELY free text. There is no product catalogue — the moment this
    # becomes a FK to a products table, Qyka is a supermarket app.
    description: Mapped[str] = mapped_column(Text)
    requested_note: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )  # e.g. "Mama Chidinma's stall, ripe ones"
    # Display-only quantity from the detailed list builder (e.g. "3" bags of
    # rice). listed_price already holds that row's full amount (price x qty),
    # so this never factors into any total - it's shown alongside the
    # description, nothing more.
    quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # What the customer stated they'd pay (their listed price), so the
    # "buy as listed" fallback has a target when the customer doesn't answer.
    listed_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )

    # A strong HINT, not a binding order — set only when the customer added
    # this item while browsing a specific stall's page (jit.models.Seller).
    # The agent tries to buy it there first, but a pinned stall can always be
    # closed/sold-out/gone that day; when that happens it's routed through
    # the SAME unavailable-item flow below, not a separate mechanism. No FK
    # constraint - loose reference, same convention as Seller.market_id.
    preferred_stall_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )

    # Not-available flow. When the agent can't find an item at the stall they
    # flag it 'unavailable'; the customer decides buy_elsewhere or drop; if they
    # don't answer within orders.availability.ANSWER_WITHIN it's left out
    # (dropped), and the customer is told. A pinned
    # vendor being closed/out-of-stock/gone goes through this exact same flow -
    # "vendor unavailable" is not a distinct case from "item unavailable".
    #   pending | unavailable | buy_elsewhere | dropped | bought
    availability: Mapped[str] = mapped_column(String(20), default="pending")
    # When the agent last said "not here", and why (a quick reason or a short
    # note: "Sold out", "Only small ones left"). Drives the customer's answer
    # window; cleared when the agent finds it after all.
    unavailable_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    unavailable_note: Mapped[str | None] = mapped_column(String(140), nullable=True)

    confirmed_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Which stall purchase (jit.models.VendorTransfer) this item's price was
    # confirmed by - set alongside confirmed_price in jit.service.pay_vendor.
    # Lets the customer-facing checklist show the actual purchase photo next
    # to each item, not just a flat list of receipts with no connection to
    # what they bought. No FK constraint (VendorTransfer lives in a different
    # module/table set already reached from either side by order_id) - just
    # an id reference, same pattern as agent_id/customer_id elsewhere here.
    vendor_transfer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )

    # Per-item overage flow (#5): set when the agent finds this item's REAL
    # price above listed_price and requests approval for just this item,
    # rather than the whole order's spending cap (that's a separate,
    # aggregate-level concern in jit.service). overage_decision is None while
    # pending, "approved" (agent may now buy it, normally via pay-vendor) or
    # "declined" (skipped - see orders.overage.resolve_unanswered for the
    # same outcome when the customer never answers at all).
    overage_requested_price: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    overage_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    overage_decision: Mapped[str | None] = mapped_column(String(20), nullable=True)

    order: Mapped["Order"] = relationship(back_populates="items")
