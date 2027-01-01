import re
import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import field_validator, model_validator, BaseModel, ConfigDict, Field

from app.core.enums import OrderStatus
from app.core.media import require_our_image_url
from app.core.phone import normalize_phone


class OrderItemIn(BaseModel):
    description: str = Field(..., examples=["500 naira pepper"])
    requested_note: str | None = Field(
        default=None, examples=["Mama Chidinma's stall, ripe ones"]
    )
    # What the customer expects to pay for THIS item. Optional - items with no
    # listed_price are "budget" items; their share of the goods total comes
    # instead from CreateOrderIn.listed_items_total. See create_order in
    # service.py for how the two combine.
    listed_price: Decimal | None = Field(default=None, ge=0, examples=["500.00"])
    # Display-only (see OrderItem.quantity) — never factored into totals.
    quantity: int | None = Field(default=None, ge=1, examples=[2])
    # A hint, not a guarantee — see OrderItem.preferred_stall_id. Set only
    # when the customer added this item from a specific stall's page.
    preferred_stall_id: uuid.UUID | None = Field(default=None)


class AddItemIn(BaseModel):
    """A single item added mid-shopping (see orders.service.add_item).

    Unlike OrderItemIn at order creation, listed_price is REQUIRED here, not
    optional - a mid-order addition has no "budget/unstructured" bucket to
    fall back into (that's only ever set once, at CreateOrderIn.listed_items_total),
    so an item added without a price would give the agent no extra spending
    room to actually buy it (see jit.raise_authorization, called with this
    exact amount).
    """

    description: str = Field(..., examples=["A bag of onions"])
    requested_note: str | None = Field(
        default=None, examples=["Mama Chidinma's stall, ripe ones"]
    )
    listed_price: Decimal = Field(..., gt=0, examples=["500.00"])
    quantity: int | None = Field(default=None, ge=1, examples=[2])
    preferred_stall_id: uuid.UUID | None = Field(default=None)


class CreateOrderIn(BaseModel):
    delivery_address: str | None = None
    delivery_landmark: str | None = Field(default=None, max_length=300)
    # Where the customer dropped the delivery pin (optional - an address
    # alone still works). Used for courier quotes.
    dropoff_latitude: float | None = Field(default=None, ge=-90, le=90)
    dropoff_longitude: float | None = Field(default=None, ge=-180, le=180)
    # The customer's estimate for whichever items DON'T carry their own
    # listed_price (the budget/unstructured portion of the list) — added to
    # the sum of itemized prices, not overridden by them, so a list can freely
    # mix priced and un-priced items. Drives the deposit check.
    listed_items_total: Decimal = Decimal("0.00")
    market_id: uuid.UUID
    items: list[OrderItemIn] = Field(..., min_length=1)
    # The list as a voice note (see Order.voice_note_url): uploaded from the phone, so it must be on our account.
    voice_note_url: str | None = Field(default=None, max_length=500)
    voice_note_seconds: int | None = Field(default=None, ge=1, le=600)
    # The list as photos of a handwritten list (see Order.list_photos): taken on the phone, so they must be on our account.
    list_photos: list[str] | None = Field(default=None, max_length=3)
    # Delivering to someone else: their name and phone (both, or neither). They get the drop-off code by text.
    recipient_name: str | None = Field(default=None, max_length=80)
    recipient_phone: str | None = Field(default=None, max_length=20)

    @field_validator("voice_note_url")
    @classmethod
    def _voice_note_is_ours(cls, v: str | None) -> str | None:
        return None if v is None else require_our_image_url(v, "Voice note must be recorded in the Qyka app")

    @field_validator("list_photos")
    @classmethod
    def _list_photos_are_ours(cls, v: list[str] | None) -> list[str] | None:
        if not v:
            return None
        return [require_our_image_url(u, "List photos must be taken in the Qyka app") for u in v]

    @field_validator("recipient_name")
    @classmethod
    def _clean_recipient_name(cls, v: str | None) -> str | None:
        return " ".join(v.split()) or None if v is not None else None

    @field_validator("recipient_phone")
    @classmethod
    def _recipient_phone_is_nigerian(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        phone = normalize_phone(v)
        if not re.fullmatch(r"\+234[789]\d{9}", phone):
            raise ValueError("Enter the receiver's Nigerian phone number, like 0803 123 4567")
        return phone

    @model_validator(mode="after")
    def _recipient_needs_both(self) -> "CreateOrderIn":
        if bool(self.recipient_name) != bool(self.recipient_phone):
            raise ValueError("Give both the receiver's name and phone number, or neither")
        return self


class VoiceListItemIn(BaseModel):
    description: str = Field(..., min_length=1, max_length=200)
    quantity: int | None = Field(default=None, ge=1)
    requested_note: str | None = Field(default=None, max_length=300)


class WriteUpVoiceListIn(BaseModel):
    """The agent's written-up version of a spoken or photographed list (see service.write_up_voice_list)."""

    items: list[VoiceListItemIn] = Field(..., min_length=1, max_length=60)


class UpdateDraftIn(BaseModel):
    """Full replacement of a draft order's list - same shape as CreateOrderIn
    minus market (a draft's market is fixed)."""

    delivery_address: str | None = None
    listed_items_total: Decimal = Decimal("0.00")
    items: list[OrderItemIn] = Field(..., min_length=1)


class AssignAgentIn(BaseModel):
    # The agent's USER id (a user whose role is AGENT). Order.agent_id holds
    # this same user id, so item confirmation can match on the logged-in user.
    agent_id: uuid.UUID


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="after")
    def _answer_by(self):
        if self.availability == "unavailable" and self.unavailable_at is not None:
            from app.orders.availability import ANSWER_WITHIN
            self.answer_by = self.unavailable_at + ANSWER_WITHIN
        return self

    id: uuid.UUID
    description: str
    requested_note: str | None
    listed_price: Decimal | None
    quantity: int | None
    preferred_stall_id: uuid.UUID | None
    availability: str
    unavailable_at: datetime | None = None
    unavailable_note: str | None = None
    # When an unanswered "not here" is left out automatically (None unless
    # the item is waiting on the customer).
    answer_by: datetime | None = None
    confirmed_price: Decimal | None
    confirmed_at: datetime | None
    vendor_transfer_id: uuid.UUID | None
    overage_requested_price: Decimal | None
    overage_requested_at: datetime | None
    overage_decision: str | None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    customer_id: uuid.UUID
    agent_id: uuid.UUID | None
    proposed_agent_id: uuid.UUID | None
    market_id: uuid.UUID
    status: OrderStatus
    items_total: Decimal
    combined_fee: Decimal
    company_share: Decimal
    agent_share: Decimal
    delivery_fee: Decimal
    delivery_quote: Decimal
    emtl_total: Decimal
    transfer_fees_total: Decimal
    grand_total: Decimal
    estimated_value: Decimal
    goods_estimate: Decimal
    deposit_amount: Decimal
    deposit_paid_at: datetime | None
    delivery_address: str | None
    payment_window_expires_at: datetime | None
    agent_assigned_at: datetime | None
    agent_wait_since: datetime | None = None
    paid_at: datetime | None
    packed_at: datetime | None
    hub_id: uuid.UUID | None
    dropped_at_hub_at: datetime | None
    hub_received_at: datetime | None
    rider_id: uuid.UUID | None
    rider_claimed_at: datetime | None
    rider_delivered_at: datetime | None
    dispatched_at: datetime | None
    delivered_at: datetime | None
    courier_reference: str | None
    courier_name: str | None = None
    courier_phone: str | None = None
    handover_code: str | None
    packing_photos: list[str] | None
    delivery_landmark: str | None = None
    recipient_name: str | None = None
    recipient_phone: str | None = None
    voice_note_url: str | None = None
    voice_note_seconds: int | None = None
    list_photos: list[str] | None = None
    dropoff_latitude: float | None
    dropoff_longitude: float | None
    created_at: datetime
    items: list[OrderItemOut]


class AgentReviewOut(BaseModel):
    stars: int
    comment: str | None
    created_at: datetime


class ProposedAgentOut(BaseModel):
    """What the customer sees about an agent before choosing them: real
    ratings, orders done, time on Qyka, ID check and recent reviews.
    Deliberately no phone number - a customer only browsing agents must not
    collect their personal numbers; contact goes through the order chat."""

    id: uuid.UUID
    full_name: str | None
    avatar_url: str | None = None
    verified: bool = False
    rating: float | None = None
    rating_count: int = 0
    orders_completed: int = 0
    agent_since: datetime | None = None
    reviews: list[AgentReviewOut] = []


class ChooseAgentIn(BaseModel):
    agent_id: uuid.UUID


class SeeAnotherOut(BaseModel):
    # "proposed": a new agent is proposed. "only_option": nobody new; the one
    # free agent stays proposed. "choose": nobody new, but several agents the
    # customer already saw are still free - show them to pick from
    # (GET /orders/{id}/agent-choices). "none": nobody free; back to draft.
    outcome: str
    order: OrderOut


class BargainedItemOut(BaseModel):
    """One line of the bargained list the customer reviews before paying."""

    description: str
    requested_note: str | None
    price_paid: Decimal | None
    found: bool


class BargainedListOut(BaseModel):
    """What the customer sees after the agent finishes bargaining.

    Shows the real negotiated price of every item, what wasn't available, the
    fee breakdown, any deposit already paid, and the balance still owed.
    """

    order_id: uuid.UUID
    status: OrderStatus
    items: list[BargainedItemOut]
    items_total: Decimal
    combined_fee: Decimal
    delivery_fee: Decimal
    emtl_total: Decimal
    transfer_fees_total: Decimal
    grand_total: Decimal
    deposit_paid: Decimal
    amount_due: Decimal
