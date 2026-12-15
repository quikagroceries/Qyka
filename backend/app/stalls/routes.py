"""Confirming new stalls (stalls/service.py): the Hub shopkeeper's side, and the admins'."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.enums import UserRole
from app.core.security import require_role
from app.stalls import service

hub_router = APIRouter()
admin_router = APIRouter(route_class=AuditedRoute)


class StallReviewOut(BaseModel):
    """A stall as someone confirming it sees it: the photo, whose account it pays (the bank's name and last 4
    digits), where it was registered from, and by whom."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    market_id: uuid.UUID
    market_name: str | None
    name: str
    stall_description: str | None
    phone: str | None
    photo_ref: str | None
    account_name: str | None
    account_last4: str | None
    bank_code: str | None
    latitude: float | None
    longitude: float | None
    location_check: str | None
    location_accuracy_m: float | None
    # How far outside the market's edges it was registered from, when location_check is "outside".
    location_outside_m: float | None
    status: str
    # Where the market's Hub pinned it, standing at the stall (more accurate than the registration reading).
    pinned_latitude: float | None = None
    pinned_longitude: float | None = None
    pinned_accuracy_m: float | None = None
    pinned_at: datetime | None = None
    pinned_by: str | None = None
    # In the Hub's list of all its market's stalls: how many price lines it has.
    price_count: int | None = None
    created_at: datetime | None
    registered_by: str | None
    decision_note: str | None
    decided_at: datetime | None
    decided_by: str | None


class DecisionIn(BaseModel):
    # Needed to turn a stall down: the agent who registered it sees it.
    note: str | None = None


async def _one(db: AsyncSession, stall) -> dict:
    return (await service.review_rows(db, [stall]))[0]


# --- The Hub shopkeeper: stalls in their hub's market ---------------------------------------------


@hub_router.get("/me/stalls", response_model=list[StallReviewOut])
async def hub_stalls(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> list[dict]:
    """New stalls in the hub's market waiting to be confirmed (oldest first), then recent decisions."""
    return await service.list_for_hub(db, user=user)


@hub_router.post("/me/stalls/{stall_id}/confirm", response_model=StallReviewOut)
async def hub_confirm(
    stall_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> dict:
    """It's a real stall in this market: it can be paid from now on."""
    stall = await service.decide_as_shopkeeper(db, user=user, stall_id=stall_id, confirm=True, note=None)
    return await _one(db, stall)


@hub_router.post("/me/stalls/{stall_id}/reject", response_model=StallReviewOut)
async def hub_reject(
    stall_id: uuid.UUID,
    body: DecisionIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> dict:
    """Not a real stall here (or not the owner's account): it can never be paid. The reason goes to the agent."""
    stall = await service.decide_as_shopkeeper(db, user=user, stall_id=stall_id, confirm=False, note=body.note)
    return await _one(db, stall)


class PinIn(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy_m: float = Field(..., ge=0)
    mocked: bool = False


@hub_router.get("/me/market-stalls", response_model=list[StallReviewOut])
async def hub_market_stalls(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> list[dict]:
    """Every stall in the hub's market (confirmed first), with how many prices each has."""
    return await service.list_market_for_hub(db, user=user)


@hub_router.get("/me/stalls/{stall_id}", response_model=StallReviewOut)
async def hub_stall(
    stall_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> dict:
    return await service.one_for_hub(db, user=user, stall_id=stall_id)


@hub_router.post("/me/stalls/{stall_id}/pin", response_model=StallReviewOut)
async def hub_pin(
    stall_id: uuid.UUID,
    body: PinIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.SHOPKEEPER)),
) -> dict:
    """Standing at the stall: pin where it really is. Refused when the GPS is rough (over 30 m) or faked."""
    stall = await service.pin(db, user=user, stall_id=stall_id, **body.model_dump())
    return await _one(db, stall)


# --- Admins: any market (no hub there, or the hub didn't answer) ---------------------------------


@admin_router.get("", response_model=list[StallReviewOut])
async def admin_stalls(
    market_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> list[dict]:
    """Stalls waiting to be confirmed (oldest first), then recent decisions; one market or all."""
    return await service.list_for_admin(db, market_id=market_id)


@admin_router.post("/{stall_id}/confirm", response_model=StallReviewOut)
async def admin_confirm(
    stall_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("stall.confirm")),
) -> dict:
    stall = await service.decide_as_admin(db, user=admin, stall_id=stall_id, confirm=True, note=None)
    return await _one(db, stall)


@admin_router.post("/{stall_id}/reject", response_model=StallReviewOut)
async def admin_reject(
    stall_id: uuid.UUID,
    body: DecisionIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("stall.reject")),
) -> dict:
    stall = await service.decide_as_admin(db, user=admin, stall_id=stall_id, confirm=False, note=body.note)
    return await _one(db, stall)
