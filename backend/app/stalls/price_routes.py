"""Stall price lists (stalls/prices.py): the vendor's own page, and agents or the Hub keeping them for a vendor."""

import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.database import get_db
from app.core.enums import UserRole
from app.core.security import get_current_user, require_role
from app.hubs.models import Hub
from app.stalls import prices

vendor_router = APIRouter()
staff_router = APIRouter()


class PriceIn(BaseModel):
    item: str = Field(..., min_length=1, max_length=120, examples=["Tomatoes, big basket"])
    unit: str | None = Field(default=None, max_length=60, examples=["per basket"])
    price: Decimal = Field(..., gt=0, le=10_000_000, examples=["18000"])


class PriceChangeIn(BaseModel):
    """Only what's sent changes (send "unit": null to clear it)."""

    item: str | None = Field(default=None, min_length=1, max_length=120)
    unit: str | None = Field(default=None, max_length=60)
    price: Decimal | None = Field(default=None, gt=0, le=10_000_000)


class PriceOut(BaseModel):
    id: uuid.UUID
    item: str
    unit: str | None
    price: Decimal
    # Who last set it: "vendor", "agent" or "hub".
    source: str
    updated_at: datetime | None


class PaidOut(BaseModel):
    description: str
    price: Decimal
    paid_at: datetime | None


class MyStallOut(BaseModel):
    id: uuid.UUID
    name: str
    stall_description: str | None
    market_name: str | None
    status: str
    decision_note: str | None
    prices: list[PriceOut]
    # What Qyka agents actually paid here lately (from the payments: can't be edited).
    last_paid: list[PaidOut]


class StallMatchOut(BaseModel):
    """A stall that sells what an agent searched for (stalls/prices.search)."""

    stall_id: uuid.UUID
    name: str
    stall_description: str | None
    # Its price-list lines that match, best first.
    matches: list[PriceOut]
    # What agents bought there lately that matches.
    last_paid: list[PaidOut]


def _change(body: PriceChangeIn) -> dict:
    return {"item": body.item, "unit": body.unit, "price": body.price, "unit_sent": "unit" in body.model_fields_set}


# --- The vendor, signed in with the phone number on their stall ----------------------------------


@vendor_router.get("/stalls", response_model=list[MyStallOut])
async def my_stalls(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
    """The stalls registered with the signed-in phone number, each with its prices."""
    return await prices.my_stalls(db, user=user)


@vendor_router.post("/stalls/{stall_id}/prices", response_model=PriceOut, status_code=201)
async def vendor_add(stall_id: uuid.UUID, body: PriceIn, db: AsyncSession = Depends(get_db),
                     user: User = Depends(get_current_user)) -> dict:
    return await prices.add_price(db, user=user, stall_id=stall_id, as_=prices.VENDOR, **body.model_dump())


@vendor_router.patch("/stalls/{stall_id}/prices/{price_id}", response_model=PriceOut)
async def vendor_change(stall_id: uuid.UUID, price_id: uuid.UUID, body: PriceChangeIn,
                        db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    return await prices.update_price(db, user=user, stall_id=stall_id, price_id=price_id, as_=prices.VENDOR, **_change(body))


@vendor_router.delete("/stalls/{stall_id}/prices/{price_id}", status_code=204)
async def vendor_remove(stall_id: uuid.UUID, price_id: uuid.UUID, db: AsyncSession = Depends(get_db),
                        user: User = Depends(get_current_user)) -> None:
    await prices.remove_price(db, user=user, stall_id=stall_id, price_id=price_id, as_=prices.VENDOR)


# --- An agent in the stall's market, or its Hub, keeping prices for a vendor who doesn't ---------


async def _as(db: AsyncSession, user: User) -> str:
    hub = (await db.execute(select(Hub.id).where(Hub.user_id == user.id))).first()
    return prices.HUB if hub is not None else prices.AGENT


@staff_router.get("/{stall_id}", response_model=list[PriceOut])
async def staff_list(stall_id: uuid.UUID, db: AsyncSession = Depends(get_db),
                     user: User = Depends(require_role(UserRole.AGENT, UserRole.SHOPKEEPER))) -> list[dict]:
    stall = await prices._stall_for(db, user=user, stall_id=stall_id, as_=await _as(db, user))
    return (await prices._lines(db, [stall.id]))[stall.id]


@staff_router.post("/{stall_id}", response_model=PriceOut, status_code=201)
async def staff_add(stall_id: uuid.UUID, body: PriceIn, db: AsyncSession = Depends(get_db),
                    user: User = Depends(require_role(UserRole.AGENT, UserRole.SHOPKEEPER))) -> dict:
    return await prices.add_price(db, user=user, stall_id=stall_id, as_=await _as(db, user), **body.model_dump())


@staff_router.patch("/{stall_id}/{price_id}", response_model=PriceOut)
async def staff_change(stall_id: uuid.UUID, price_id: uuid.UUID, body: PriceChangeIn, db: AsyncSession = Depends(get_db),
                       user: User = Depends(require_role(UserRole.AGENT, UserRole.SHOPKEEPER))) -> dict:
    return await prices.update_price(db, user=user, stall_id=stall_id, price_id=price_id, as_=await _as(db, user), **_change(body))


@staff_router.delete("/{stall_id}/{price_id}", status_code=204)
async def staff_remove(stall_id: uuid.UUID, price_id: uuid.UUID, db: AsyncSession = Depends(get_db),
                       user: User = Depends(require_role(UserRole.AGENT, UserRole.SHOPKEEPER))) -> None:
    await prices.remove_price(db, user=user, stall_id=stall_id, price_id=price_id, as_=await _as(db, user))
