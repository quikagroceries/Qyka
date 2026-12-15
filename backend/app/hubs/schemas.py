import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import OrderStatus


class HubOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    market_id: uuid.UUID
    name: str
    is_active: bool
    # None until the shopkeeper finishes the setup checklist; the hub takes no drop-offs until then.
    setup_completed_at: datetime | None = None


class HubSetupOut(BaseModel):
    """The Qyka Hub setup checklist, as the server sees it. `done` means the
    hub is set up (and live, unless an admin has switched it off)."""

    hub_name: str
    market_name: str
    photo: bool        # a profile photo, so agents and riders know who they're meeting
    bank: bool         # a payout account, so hub pay can be withdrawn
    done: bool
    setup_completed_at: datetime | None


class HubSetupIn(BaseModel):
    # Ticked at the end of the "how a hub works" walkthrough.
    understood: bool


class HubItemOut(BaseModel):
    """What physically has to be in the bag - no prices: the hub handles
    goods, never the customer's money."""

    id: uuid.UUID
    description: str
    quantity: int | None
    requested_note: str | None


class HubOrderOut(BaseModel):
    id: uuid.UUID
    status: OrderStatus
    agent_name: str | None
    # The rider who has claimed it (None until one does). The shopkeeper
    # releases the goods to them by entering the code the rider shows.
    rider_name: str | None
    rider_waiting: bool
    items: list[HubItemOut]
    packing_photos: list[str]
    dropped_at_hub_at: datetime | None
    hub_received_at: datetime | None
    hub_missing_item_ids: list[uuid.UUID]
    hub_receipt_note: str | None
    # For the hub's history: when it left with the rider, when the customer confirmed it, and the hub's fee.
    # `fee_earned` turns true once the customer confirms (the same rule as the Earnings tab).
    dispatched_at: datetime | None = None
    delivered_at: datetime | None = None
    hub_fee: Decimal | None = None
    fee_earned: bool = False


class HandoverIn(BaseModel):
    # The pickup code the rider shows on their phone.
    code: str = Field(..., min_length=4, max_length=8)


class ReceiveIn(BaseModel):
    # The item ids the shopkeeper actually saw arrive. Omit when everything did.
    received_item_ids: list[uuid.UUID] | None = None
    note: str | None = Field(default=None, max_length=500)
    # Photos of the goods as received - our own Cloudinary links only.
    photos: list[str] = Field(default_factory=list, max_length=10)
