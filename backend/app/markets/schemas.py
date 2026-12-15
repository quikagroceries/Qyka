import re
import uuid
from datetime import datetime, time

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import MarketStatus, VenueType
from app.core.media import require_our_image_url
from app.core.phone import normalize_phone

FoodCategory = Literal["produce", "provisions", "protein", "spices", "fish", "grains", "household"]


def _check_image_url(v: str | None) -> str | None:
    # "" is kept as-is: on an update it means "remove the image" (None = unchanged).
    if v is None or v == "":
        return v
    return require_our_image_url(v, "Market images must be uploaded through Qyka")


class CreateMarketIn(BaseModel):
    name: str = Field(..., examples=["Mile 12 Market"])
    # Optional: derived from the name when omitted. Fixed for good once set.
    slug: str | None = Field(default=None, max_length=80, examples=["mile-12"])
    description: str | None = None
    # New markets start coming_soon by default - flip to pilot/live to launch.
    status: MarketStatus = MarketStatus.COMING_SOON
    categories: list[FoodCategory] = Field(default_factory=list)
    image_url: str | None = Field(default=None, max_length=500)
    city: str = Field(..., examples=["Lagos"])
    state: str = Field(..., examples=["Lagos"])
    venue_type: VenueType = VenueType.LOCAL_MARKET
    latitude: float | None = None
    longitude: float | None = None
    # Omitted -> the 08:00-20:00 Africa/Lagos default (markets/hours.py).
    opening_time: time | None = Field(default=None, examples=["08:00"])
    closing_time: time | None = Field(default=None, examples=["20:00"])
    timezone: str | None = Field(default=None, examples=["Africa/Lagos"])

    _image = field_validator("image_url")(classmethod(lambda cls, v: _check_image_url(v)))


class UpdateMarketIn(BaseModel):
    # Every field optional and only applied when actually sent - same
    # "omitted means unchanged" convention as auth.UpdateProfileIn.
    name: str | None = None
    # Accepted only so a client resending the current slug isn't rejected;
    # any CHANGE is refused (markets.service.update_market) - slugs are immutable.
    slug: str | None = None
    description: str | None = None
    status: MarketStatus | None = None
    categories: list[FoodCategory] | None = None
    image_url: str | None = Field(default=None, max_length=500)
    city: str | None = None
    state: str | None = None
    is_active: bool | None = None
    venue_type: VenueType | None = None
    latitude: float | None = None
    longitude: float | None = None
    opening_time: time | None = None
    closing_time: time | None = None
    timezone: str | None = None
    # Slack at the market's edge for checks, in metres (markets/perimeter.py): more for one that spills onto the road.
    edge_margin_m: int | None = Field(default=None, ge=0, le=200)

    _image = field_validator("image_url")(classmethod(lambda cls, v: _check_image_url(v)))


class MarketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    status: MarketStatus
    categories: list[str]
    image_url: str | None
    city: str
    state: str
    is_active: bool
    venue_type: str
    latitude: float | None
    longitude: float | None
    # Local market time; whether it's open is computed against `timezone`.
    opening_time: time
    closing_time: time
    timezone: str
    # How many walked pieces make up its edges (markets/perimeter.py), and when they last changed. 0: not walked.
    outline_count: int = 0
    edges_updated_at: datetime | None = None
    edge_margin_m: int = 15


class GpsPointIn(BaseModel):
    """Where a phone is, and how sure it is (metres, as the phone reports it)."""

    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: float = Field(..., ge=0)


class WalkPointIn(GpsPointIn):
    # When the phone took it (milliseconds since 1970), so impossible jumps can be spotted. Optional.
    at: int | None = None


class WalkIn(BaseModel):
    """One loop walked around (part of) the market's edge, as the phone recorded it, in walking order
    (markets/perimeter.clean_walk tidies it before it's kept)."""

    points: list[WalkPointIn] = Field(..., min_length=3, max_length=5000)


class OutlineOut(BaseModel):
    """One walked piece of a market's edges."""

    id: uuid.UUID
    points: list[dict]
    area_m2: float
    created_at: datetime | None
    created_by: str | None
    # The stall it was added around, when it came from the suggestions rather than a walk.
    from_stall: str | None = None


class EdgeSuggestionOut(BaseModel):
    """A confirmed stall registered outside the market's walked edges: maybe the market reaches further."""

    id: uuid.UUID
    name: str
    latitude: float
    longitude: float
    accuracy_m: float | None
    outside_by_m: int


class CreateVendorIn(BaseModel):
    """A stall registered by an agent on the fly while shopping — no hours,
    no approval gate. Live the moment it's created."""

    name: str = Field(..., examples=["Mama Chidinma's stall"])
    # Rough location/category, free text — e.g. "Produce, near the east gate".
    stall_description: str | None = Field(default=None, examples=["Fresh produce, row 3"])
    # The owner's phone number: required, because it's how the vendor signs in to keep their prices (/vendor).
    phone: str = Field(..., examples=["08031234567"])
    # Where the agent's phone is as they save it: required, and checked against the market's
    # measured edges (markets/perimeter.py), so there's evidence the stall is really in the market.
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: float = Field(..., ge=0)
    # Where the stall's money goes: the only account it can ever be paid to. The bank's name for it is
    # checked before the stall is saved (jit.service.lookup_account_name).
    account_number: str = Field(..., examples=["9012345678"])
    bank_code: str = Field(..., examples=["999992"])
    # A live photo of the stall, just taken (the app only allows the camera) and uploaded to our storage.
    # The server checks it was uploaded in the last few minutes and isn't another stall's photo.
    photo_ref: str
    # The phone says its location is faked (Android: a "mock location" app is on). Refused, and admins alerted.
    location_mocked: bool = False

    _photo = field_validator("photo_ref")(classmethod(lambda cls, v: require_our_image_url(v, "Take the stall's photo in the Qyka app")))

    @field_validator("phone")
    @classmethod
    def _nigerian_mobile(cls, v: str) -> str:
        phone = normalize_phone(v)
        if not re.fullmatch(r"\+234[789][01]\d{8}", phone):
            raise ValueError("Enter the owner's mobile number, like 0803 123 4567")
        return phone


class VendorOut(BaseModel):
    """A stall / seller inside a market — customer browse surface."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    market_id: uuid.UUID
    name: str
    stall_description: str | None
    phone: str | None
    latitude: float | None
    longitude: float | None
    # "inside" the walked market; "unchecked" (not walked yet); "outside" or "vague": an admin reviews it.
    location_check: str | None = None


class AgentStallOut(VendorOut):
    """A stall as an agent sees it: whether it can be paid yet, and whose account it pays (the bank's name and
    the last 4 digits only). Never in the public list: VendorOut has no payout details."""

    status: str
    photo_ref: str | None = None
    # True when the market's Hub pinned it standing at the stall (latitude/longitude are then the pin).
    pinned: bool = False
    account_name: str | None = None
    account_last4: str | None = None
    decision_note: str | None = None
    created_at: datetime | None = None


class ShopActivityOut(BaseModel):
    """Honest live pulse for the shop hero banner."""

    agents_on_duty: int
    active_markets: int
    active_supermarkets: int


class SetDutyIn(BaseModel):
    on_duty: bool


class AgentStatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    on_duty: bool
    is_available: bool
    assigned_market_id: uuid.UUID | None
