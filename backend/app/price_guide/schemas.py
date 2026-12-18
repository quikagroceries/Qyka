import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

Category = Literal["produce", "provisions", "protein", "spices", "fish", "grains", "household"]


def _tidy(v: str | None) -> str | None:
    return " ".join(v.split()) or None if v is not None else None


class PriceIn(BaseModel):
    item: str = Field(..., min_length=1, max_length=80, examples=["Tomatoes"])
    unit: str | None = Field(default=None, max_length=60, examples=["small basket"])
    category: Category = "provisions"
    price_low: Decimal = Field(..., gt=0, le=10_000_000, examples=["3000"])
    price_high: Decimal | None = Field(default=None, gt=0, le=10_000_000, examples=["4000"])

    @field_validator("item", "unit")
    @classmethod
    def _clean(cls, v: str | None) -> str | None:
        return _tidy(v)

    @model_validator(mode="after")
    def _range(self):
        if not self.item:
            raise ValueError("Give the item a name")
        if self.price_high is not None and self.price_high < self.price_low:
            raise ValueError("The highest price can't be lower than the lowest")
        if self.price_high == self.price_low:
            self.price_high = None
        return self


class RecentPaidOut(BaseModel):
    """The latest thing an agent actually bought in this market that matches the item, as it was written on the list."""

    description: str
    price: Decimal
    paid_at: datetime | None


class PriceOut(BaseModel):
    id: uuid.UUID
    item: str
    unit: str | None
    category: str
    price_low: Decimal
    price_high: Decimal | None
    updated_at: datetime | None
    # "staff" or "hub"
    updated_by_role: str
    recent_paid: RecentPaidOut | None = None


class GuideOut(BaseModel):
    market_id: uuid.UUID
    market_name: str
    items: list[PriceOut]
