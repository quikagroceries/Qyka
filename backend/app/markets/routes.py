import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.enums import UserRole
from app.core import roles
from app.core.security import get_current_user, get_current_user_optional, require_role
from app.markets import service
from app.markets.models import Market
from app.jit.models import Seller
from app.stalls.price_routes import StallMatchOut
from app.markets.schemas import (
    AgentStallOut,
    AgentStatusOut,
    CreateMarketIn,
    CreateVendorIn,
    EdgeSuggestionOut,
    MarketOut,
    OutlineOut,
    SetDutyIn,
    ShopActivityOut,
    UpdateMarketIn,
    VendorOut,
    WalkIn,
)

router = APIRouter(route_class=AuditedRoute)


@router.post("", response_model=MarketOut, status_code=201)
async def create_market(
    body: CreateMarketIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.create", owner_only=True)),
) -> Market:
    return await service.create_market(
        db, name=body.name, city=body.city, state=body.state,
        slug=body.slug, description=body.description, status=body.status,
        categories=body.categories, image_url=body.image_url,
        venue_type=body.venue_type,
        latitude=body.latitude, longitude=body.longitude,
        opening_time=body.opening_time, closing_time=body.closing_time,
        timezone=body.timezone,
    )


@router.patch("/{market_id}", response_model=MarketOut)
async def update_market(
    market_id: uuid.UUID,
    body: UpdateMarketIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.update")),
) -> Market:
    return await service.update_market(db, market_id=market_id, **body.model_dump())


@router.get("", response_model=list[MarketOut])
async def list_markets(
    active_only: bool = True,
    venue_type: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
) -> list[Market]:
    """Active markets are public (guest browse). Listing inactive markets
    requires an authenticated admin.
    """
    if not active_only:
        if user is None or not await roles.has_active(db, user, UserRole.ADMIN):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return await service.list_markets(db, active_only=active_only, venue_type=venue_type)


@router.get("/slug/{slug}", response_model=MarketOut)
async def get_market_by_slug(slug: str, db: AsyncSession = Depends(get_db)) -> Market:
    """One market by its stable slug - what the website's /markets/<slug>
    pages fetch. Public, like the market list."""
    return await service.get_market_by_slug(db, slug=slug)


@router.get("/activity", response_model=ShopActivityOut)
async def shop_activity(db: AsyncSession = Depends(get_db)) -> dict:
    """Public pulse for the shop hero — agents on duty + venue counts."""
    return await service.shop_activity(db)


@router.get("/{market_id}/vendors", response_model=list[VendorOut])
async def list_vendors(
    market_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> list[Seller]:
    """Public stall list for a market — guest shop browse."""
    return await service.list_vendors(db, market_id=market_id)


@router.get("/{market_id}/stalls", response_model=list[AgentStallOut])
async def list_agent_stalls(
    market_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> list[dict]:
    """The market's stalls for an agent: which can be paid, which are waiting for the hub, which were turned
    down, and whose account each pays (bank name, last 4 digits)."""
    return await service.list_agent_stalls(db, market_id=market_id)


@router.get("/{market_id}/edges")
async def market_edges(
    market_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.AGENT, UserRole.SHOPKEEPER)),
) -> list[list[dict]]:
    """The market's walked edges, for drawing it on a map: each piece's points ([{"latitude", "longitude"}, ...]).
    Just the shapes (who walked them is for admins: GET /{market_id}/outlines). Empty until it's been walked."""
    return [o["points"] for o in await service.list_outlines(db, market_id=market_id)]


@router.get("/{market_id}/search", response_model=list[StallMatchOut])
async def search_stalls(
    market_id: uuid.UUID,
    q: str,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> list[dict]:
    """Which confirmed stalls in the market sell this: by their price lists, and by what agents bought there lately.
    Best matches first (stalls/prices.py)."""
    from app.stalls import prices

    return await prices.search(db, market_id=market_id, q=q)


@router.post("/{market_id}/vendors", response_model=AgentStallOut, status_code=201)
async def create_vendor(
    market_id: uuid.UUID,
    body: CreateVendorIn,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> dict:
    """Agent registers a stall at the stall, with the owner's payout account. It waits for the market's Hub
    shopkeeper to confirm it before it can be paid (or shows up for customers)."""
    stall = await service.create_vendor(
        db, market_id=market_id, name=body.name,
        stall_description=body.stall_description, phone=body.phone,
        latitude=body.latitude, longitude=body.longitude, accuracy_m=body.accuracy_m,
        account_number=body.account_number, bank_code=body.bank_code, agent_id=agent.id,
        photo_ref=body.photo_ref, location_mocked=body.location_mocked,
    )
    return service.agent_stall(stall)


@router.get("/{market_id}/outlines", response_model=list[OutlineOut])
async def list_outlines(
    market_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> list[dict]:
    """The walked pieces of a market's edges (markets/perimeter.py)."""
    return await service.list_outlines(db, market_id=market_id)


@router.post("/{market_id}/outlines", response_model=OutlineOut, status_code=201)
async def add_outline(
    market_id: uuid.UUID,
    body: WalkIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.edges.add")),
) -> dict:
    """Keep a loop walked around (part of) the market's edge, as a piece of its shape. New stalls are checked
    against all its pieces together."""
    return await service.add_outline(
        db, market_id=market_id, points=[p.model_dump() for p in body.points], admin_id=admin.id,
    )


@router.delete("/{market_id}/outlines/{outline_id}", status_code=204)
async def remove_outline(
    market_id: uuid.UUID,
    outline_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.edges.remove")),
) -> None:
    """Delete a piece walked wrong."""
    await service.remove_outline(db, market_id=market_id, outline_id=outline_id)


@router.get("/{market_id}/edge-suggestions", response_model=list[EdgeSuggestionOut])
async def edge_suggestions(
    market_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> list[dict]:
    """Confirmed stalls outside the walked edges, nearest first: include one to grow the market, or ignore it."""
    return await service.edge_suggestions(db, market_id=market_id)


@router.post("/{market_id}/edge-suggestions/{stall_id}/include", status_code=204)
async def include_edge_suggestion(
    market_id: uuid.UUID,
    stall_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.edges.include_stall")),
) -> None:
    """The market reaches this stall: a small round piece is added around where it was registered."""
    await service.review_edge_suggestion(db, market_id=market_id, stall_id=stall_id, include=True, admin_id=admin.id)


@router.post("/{market_id}/edge-suggestions/{stall_id}/ignore", status_code=204)
async def ignore_edge_suggestion(
    market_id: uuid.UUID,
    stall_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("market.edges.ignore_stall")),
) -> None:
    """Not part of the market: don't suggest this stall again."""
    await service.review_edge_suggestion(db, market_id=market_id, stall_id=stall_id, include=False, admin_id=admin.id)


@router.get("/agents/me", response_model=AgentStatusOut)
async def my_agent_status(
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> AgentStatusOut:
    """The current agent's own on_duty/availability - drives the in-app
    agent/customer view switch and its default on load."""
    return await service.get_my_agent_status(db, user_id=agent.id)


@router.patch("/agents/me/duty", response_model=AgentStatusOut)
async def set_my_duty(
    body: SetDutyIn,
    db: AsyncSession = Depends(get_db),
    agent: User = Depends(require_role(UserRole.AGENT)),
) -> AgentStatusOut:
    """Flip between agent view (on_duty=true) and customer view (false)."""
    return await service.set_duty(db, user_id=agent.id, on_duty=body.on_duty)
