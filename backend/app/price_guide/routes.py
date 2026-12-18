"""The market price guide (price_guide/service.py): public to read; staff keep any market's, a Hub shopkeeper their own."""

import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.enums import UserRole
from app.core.security import require_role
from app.hubs.service import hub_for_shopkeeper
from app.price_guide import service
from app.price_guide.schemas import Category, GuideOut, PriceIn, PriceOut

public_router = APIRouter()
admin_router = APIRouter(route_class=AuditedRoute)
hub_router = APIRouter()


@public_router.get("", response_model=dict[str, int])
async def priced_markets(db: AsyncSession = Depends(get_db)) -> dict:
    """Which markets have a price guide yet, and how many items each: {market_id: count}. Open to everyone."""
    return await service.counts(db)


@public_router.get("/{market_id}", response_model=GuideOut)
async def market_guide(
    market_id: uuid.UUID, q: str | None = None, category: Category | None = None, db: AsyncSession = Depends(get_db)
) -> dict:
    """What everyday items usually cost at this market. Open to everyone, signed in or not."""
    return await service.guide(db, market_id=market_id, q=q, category=category)


# --- Qyka staff: any market ------------------------------------------------------------------------


@admin_router.post("/{market_id}", response_model=PriceOut, status_code=201)
async def staff_add(
    market_id: uuid.UUID, body: PriceIn, db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("price_guide.set")),
) -> dict:
    return await service.add(db, market_id=market_id, user=admin, role="staff", data=body.model_dump())


@admin_router.put("/items/{price_id}", response_model=PriceOut)
async def staff_change(
    price_id: uuid.UUID, body: PriceIn, db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("price_guide.set")),
) -> dict:
    return await service.change(db, price_id=price_id, user=admin, role="staff", data=body.model_dump())


@admin_router.delete("/items/{price_id}", status_code=204)
async def staff_remove(
    price_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin("price_guide.remove")),
) -> Response:
    await service.remove(db, price_id=price_id)
    return Response(status_code=204)


# --- A Hub shopkeeper: their own market ------------------------------------------------------------


@hub_router.get("/me/prices", response_model=GuideOut)
async def hub_guide(db: AsyncSession = Depends(get_db), user: User = Depends(require_role(UserRole.SHOPKEEPER))) -> dict:
    hub = await hub_for_shopkeeper(db, user)
    return await service.guide(db, market_id=hub.market_id)


@hub_router.post("/me/prices", response_model=PriceOut, status_code=201)
async def hub_add(body: PriceIn, db: AsyncSession = Depends(get_db), user: User = Depends(require_role(UserRole.SHOPKEEPER))) -> dict:
    hub = await hub_for_shopkeeper(db, user)
    return await service.add(db, market_id=hub.market_id, user=user, role="hub", data=body.model_dump())


@hub_router.put("/me/prices/{price_id}", response_model=PriceOut)
async def hub_change(
    price_id: uuid.UUID, body: PriceIn, db: AsyncSession = Depends(get_db), user: User = Depends(require_role(UserRole.SHOPKEEPER))
) -> dict:
    hub = await hub_for_shopkeeper(db, user)
    return await service.change(db, price_id=price_id, user=user, role="hub", data=body.model_dump(), market_id=hub.market_id)


@hub_router.delete("/me/prices/{price_id}", status_code=204)
async def hub_remove(price_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(require_role(UserRole.SHOPKEEPER))) -> Response:
    hub = await hub_for_shopkeeper(db, user)
    await service.remove(db, price_id=price_id, market_id=hub.market_id)
    return Response(status_code=204)
