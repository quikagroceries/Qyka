import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.media import require_our_image_url


class ItemPriceIn(BaseModel):
    item_id: uuid.UUID
    # What the agent actually paid for THIS item - recorded exactly as
    # typed, never synthesized from an even split of a stall total.
    price: Decimal = Field(..., gt=0, examples=["1500.00"])


class PhotoLocationIn(BaseModel):
    """Where the phone was when the photo was taken. `mocked`: the phone says a location-changing app is on."""

    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: float = Field(..., ge=0)
    mocked: bool = False


class PayVendorIn(BaseModel):
    # The stall being paid. The money goes to the account kept on the stall, never to a number typed here:
    # only a registered stall the Hub shopkeeper has confirmed can be paid (jit.service.pay_vendor).
    seller_id: uuid.UUID
    # One transfer can still cover several items bought from the same
    # stall - but each carries its own agent-typed price. The transfer
    # amount is ALWAYS the sum of these, never a separate free-typed figure,
    # so there's no way for the recorded prices to disagree with the money
    # that actually moved.
    items: list[ItemPriceIn] = Field(..., min_length=1)
    photo_ref: str | None = None
    # Where the receipt photo was taken (empty: the phone had no location). Checked, never blocking: jit/photos.py.
    photo_location: PhotoLocationIn | None = None

    @field_validator("photo_ref")
    @classmethod
    def _receipt_is_ours(cls, v):
        return None if v in (None, "") else require_our_image_url(v)


class VendorTransferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID
    account_number: str
    account_name: str | None = None
    amount: Decimal
    fee: Decimal
    emtl: Decimal
    reference: str
    status: str
    photo_ref: str | None


class AttachPhotoIn(BaseModel):
    photo_ref: str = Field(..., min_length=1)
    photo_location: PhotoLocationIn | None = None

    @field_validator("photo_ref")
    @classmethod
    def _receipt_is_ours(cls, v):
        return require_our_image_url(v)


class RaiseCapIn(BaseModel):
    extra: Decimal = Field(..., gt=0, examples=["500.00"])


class AuthorizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    order_id: uuid.UUID
    cap: Decimal
    spent: Decimal


class AccountNameOut(BaseModel):
    account_name: str
