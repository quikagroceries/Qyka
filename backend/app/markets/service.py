import uuid
from datetime import datetime, time, timedelta
from datetime import timezone as tz  # `timezone` is also a market field below

from fastapi import HTTPException, status
from fastapi import status as http_status  # `status` is also a market field below
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.enums import MarketStatus, VenueType
from app.activity import recorder
from app.core.media import uploaded_at
from app.jit import service as jit_service
from app.notifications import service as notif_service
from app.jit.models import Seller, StallStatus
from app.markets import directory, hours, perimeter
from app.markets.models import Agent, Market, MarketOutline


async def create_market(
    db: AsyncSession,
    *,
    name: str,
    city: str,
    state: str,
    slug: str | None = None,
    description: str | None = None,
    status: MarketStatus = MarketStatus.COMING_SOON,
    categories: list[str] | None = None,
    image_url: str | None = None,
    venue_type: VenueType | str = VenueType.LOCAL_MARKET,
    latitude: float | None = None,
    longitude: float | None = None,
    opening_time: time | None = None,
    closing_time: time | None = None,
    timezone: str | None = None,
) -> Market:
    vt = venue_type.value if isinstance(venue_type, VenueType) else venue_type
    if slug is not None:
        slug = slug.strip().lower()
        if not directory.SLUG_RE.match(slug):
            raise HTTPException(
                http_status.HTTP_422_UNPROCESSABLE_ENTITY,
                "Slug must be lowercase letters, numbers and single hyphens (e.g. mile-12)",
            )
        if (await db.execute(select(Market.id).where(Market.slug == slug))).first() is not None:
            raise HTTPException(http_status.HTTP_409_CONFLICT, f"The slug '{slug}' is already used by another market")
    else:
        slug = await directory.unique_slug(db, directory.slugify(name))
    market = Market(
        slug=slug,
        description=description,
        status=status,
        categories=list(categories or []),
        image_url=image_url or None,
        name=name,
        city=city,
        state=state,
        venue_type=vt or VenueType.LOCAL_MARKET.value,
        latitude=latitude,
        longitude=longitude,
        opening_time=opening_time or hours.DEFAULT_OPENING_TIME,
        closing_time=closing_time or hours.DEFAULT_CLOSING_TIME,
        timezone=hours.validate_timezone(timezone or hours.DEFAULT_TIMEZONE),
    )
    db.add(market)
    await db.flush()
    return market


async def list_markets(
    db: AsyncSession,
    *,
    active_only: bool,
    venue_type: str | None = None,
) -> list[Market]:
    stmt = select(Market)
    if active_only:
        stmt = stmt.where(Market.is_active.is_(True))
    if venue_type:
        stmt = stmt.where(Market.venue_type == venue_type)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_market_by_slug(db: AsyncSession, *, slug: str) -> Market:
    market = (await db.execute(select(Market).where(Market.slug == slug))).scalar_one_or_none()
    if market is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")
    return market


async def get_market(db: AsyncSession, *, market_id: uuid.UUID) -> Market:
    result = await db.execute(select(Market).where(Market.id == market_id))
    market = result.scalar_one_or_none()
    if market is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")
    return market


async def list_vendors(db: AsyncSession, *, market_id: uuid.UUID) -> list[Seller]:
    """The market's stalls for customers: only confirmed ones."""
    await get_market(db, market_id=market_id)
    result = await db.execute(
        select(Seller)
        .where(Seller.market_id == market_id, Seller.status == StallStatus.CONFIRMED)
        .order_by(Seller.name)
    )
    return list(result.scalars().all())


def agent_stall(stall: Seller) -> dict:
    """A stall as an agent sees it (AgentStallOut): its status, and whose account it pays, without the full
    account number."""
    best = stall.best_location()
    return {
        **{k: getattr(stall, k) for k in (
            "id", "market_id", "name", "stall_description", "phone",
            "location_check", "status", "photo_ref", "account_name", "decision_note", "created_at",
        )},
        # The Hub's pin when there is one (more accurate), else where the agent registered it from.
        "latitude": best[0] if best else None,
        "longitude": best[1] if best else None,
        "pinned": stall.pinned_at is not None,
        "account_last4": stall.account_number[-4:] if stall.account_number else None,
    }


async def list_agent_stalls(db: AsyncSession, *, market_id: uuid.UUID) -> list[dict]:
    """Every stall in the market for an agent: confirmed ones to pay, and pending or turned-down ones so they
    can see where their registrations stand. Newest registrations first after the payable ones."""
    await get_market(db, market_id=market_id)
    result = await db.execute(select(Seller).where(Seller.market_id == market_id))
    order = {StallStatus.CONFIRMED: 0, StallStatus.PENDING: 1, StallStatus.REJECTED: 2}
    stalls = sorted(result.scalars().all(), key=lambda v: (order.get(v.status, 3), v.name.lower()))
    return [agent_stall(v) for v in stalls]


# A stall's photo must have been uploaded this recently: taken at the stall, now, not an old picture.
STALL_PHOTO_MAX_AGE = timedelta(minutes=30)


async def _check_stall_photo(db: AsyncSession, photo_ref: str) -> None:
    """The stall's photo was just taken (uploaded in the last 30 minutes, by Cloudinary's own clock) and isn't
    already another stall's photo."""
    taken = uploaded_at(photo_ref)
    if taken is None or datetime.now(tz.utc) - taken > STALL_PHOTO_MAX_AGE:
        raise HTTPException(
            http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Take a new photo of the stall now. An older photo can't be used.",
        )
    if (await db.execute(select(Seller.id).where(Seller.photo_ref == photo_ref))).first() is not None:
        raise HTTPException(
            http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            "That photo is already used for another stall. Take a new photo of this stall.",
        )


async def _refuse_faked_location(
    db: AsyncSession, *, market: Market, agent_id: uuid.UUID, latitude: float, longitude: float
) -> None:
    """The phone reported a faked location: refused, kept in the activity log, and every admin is told."""
    agent = (await db.execute(select(User).where(User.id == agent_id))).scalar_one_or_none()
    who = (agent.full_name or agent.phone) if agent else "An agent"
    recorder.log(
        db, "stall.faked_location", f"{who} tried to register a stall at {market.name} with a faked location",
        agent_id=agent_id, market_id=market.id, latitude=latitude, longitude=longitude,
    )
    await notif_service.notify_admins(
        db, kind="stall_alert",
        message=f"Faked location: {who} tried to register a stall at {market.name} with a location-changing app on.",
    )
    # A commit, not just a flush: the 422 below makes the request roll back, which would undo the log and alerts.
    await db.commit()
    raise HTTPException(
        http_status.HTTP_422_UNPROCESSABLE_ENTITY,
        "Your phone's location looks faked (an app that changes your location is on). "
        "Turn it off to register a stall. Admins have been told.",
    )


async def create_vendor(
    db: AsyncSession,
    *,
    market_id: uuid.UUID,
    name: str,
    stall_description: str | None = None,
    phone: str | None = None,
    latitude: float,
    longitude: float,
    accuracy_m: float,
    account_number: str,
    bank_code: str,
    agent_id: uuid.UUID,
    photo_ref: str,
    location_mocked: bool = False,
) -> Seller:
    """Agent registers a stall on the fly while shopping.

    No approval workflow — the stall is live immediately and shows up in
    list_vendors right away. This is the only way a Seller row gets created
    outside of dev-seeding: there is no admin authorship path, by design
    ("the agent is the product" — stalls exist because an agent actually
    found them, not because someone curated a directory in advance).

    Where the agent's phone is, is checked against the market's walked edges
    (markets/perimeter.py): inside, it goes to the Hub; outside the edges or
    too rough to tell, only an admin can confirm it. A market not walked yet
    can't be checked: "unchecked". A faked location is refused outright.

    It's saved with the owner's payout account (the bank must recognise it), and
    starts PENDING: it can't be paid until the market's Hub shopkeeper confirms it.
    """
    market = await get_market(db, market_id=market_id)
    if location_mocked:
        await _refuse_faked_location(db, market=market, agent_id=agent_id, latitude=latitude, longitude=longitude)
    await _check_stall_photo(db, photo_ref)
    pieces = (await db.execute(select(MarketOutline.points).where(MarketOutline.market_id == market.id))).scalars().all()
    # Outside the edges, or too rough to tell: saved all the same (the agent isn't stuck at the stall), for an admin
    # to review; the Hub can't confirm these (stalls/service.py).
    location_check, outside_m = perimeter.check(
        market, list(pieces), latitude=latitude, longitude=longitude, accuracy_m=accuracy_m,
    )
    account_number = account_number.strip()
    bank_code = bank_code.strip()
    account_name = await jit_service.lookup_account_name(account_number, bank_code)
    vendor = Seller(
        market_id=market_id,
        name=name,
        stall_description=stall_description,
        phone=phone,
        latitude=latitude,
        longitude=longitude,
        location_check=location_check,
        location_accuracy_m=accuracy_m,
        location_outside_m=round(outside_m) if outside_m is not None else None,
        account_number=account_number,
        bank_code=bank_code,
        account_name=account_name,
        status=StallStatus.PENDING,
        created_by=agent_id,
        photo_ref=photo_ref,
    )
    db.add(vendor)
    await db.flush()
    # Ask the market's Hub shopkeeper to confirm it, and tell admins (stalls/service.py).
    from app.stalls import service as stalls_service  # here: stalls imports markets

    await stalls_service.announce(db, stall=vendor, market=market, agent_id=agent_id)
    return vendor


async def shop_activity(db: AsyncSession) -> dict:
    agents = await db.execute(
        select(func.count())
        .select_from(Agent)
        .where(Agent.on_duty.is_(True), Agent.is_available.is_(True))
    )
    markets = await db.execute(
        select(func.count())
        .select_from(Market)
        .where(
            Market.is_active.is_(True),
            Market.venue_type == VenueType.LOCAL_MARKET.value,
        )
    )
    supers = await db.execute(
        select(func.count())
        .select_from(Market)
        .where(
            Market.is_active.is_(True),
            Market.venue_type == VenueType.SUPERMARKET.value,
        )
    )
    return {
        "agents_on_duty": int(agents.scalar_one() or 0),
        "active_markets": int(markets.scalar_one() or 0),
        "active_supermarkets": int(supers.scalar_one() or 0),
    }


async def update_market(
    db: AsyncSession,
    *,
    market_id: uuid.UUID,
    name: str | None = None,
    slug: str | None = None,
    description: str | None = None,
    status: MarketStatus | None = None,
    categories: list[str] | None = None,
    image_url: str | None = None,
    city: str | None = None,
    state: str | None = None,
    is_active: bool | None = None,
    venue_type: VenueType | str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
    opening_time: time | None = None,
    closing_time: time | None = None,
    timezone: str | None = None,
    edge_margin_m: int | None = None,
) -> Market:
    result = await db.execute(select(Market).where(Market.id == market_id))
    market = result.scalar_one_or_none()
    if market is None:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "Market not found")
    if slug is not None and slug.strip().lower() != market.slug:
        raise HTTPException(
            http_status.HTTP_400_BAD_REQUEST,
            "A market's slug can't be changed after it's created - links and the website depend on it",
        )
    if name is not None:
        market.name = name
    if description is not None:
        market.description = description.strip() or None
    if status is not None:
        market.status = status
    if categories is not None:
        market.categories = list(categories)
    if image_url is not None:
        market.image_url = image_url or None
    if city is not None:
        market.city = city
    if state is not None:
        market.state = state
    if is_active is not None:
        market.is_active = is_active
    if venue_type is not None:
        market.venue_type = (
            venue_type.value if isinstance(venue_type, VenueType) else venue_type
        )
    if latitude is not None:
        market.latitude = latitude
    if longitude is not None:
        market.longitude = longitude
    if opening_time is not None:
        market.opening_time = opening_time
    if closing_time is not None:
        market.closing_time = closing_time
    if timezone is not None:
        market.timezone = hours.validate_timezone(timezone)
    if edge_margin_m is not None:
        market.edge_margin_m = edge_margin_m
    await db.flush()
    return market


async def _get_agent(db: AsyncSession, user_id: uuid.UUID) -> Agent:
    result = await db.execute(select(Agent).where(Agent.user_id == user_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent record not found")
    return agent


async def get_my_agent_status(db: AsyncSession, *, user_id: uuid.UUID) -> Agent:
    return await _get_agent(db, user_id)


async def set_duty(db: AsyncSession, *, user_id: uuid.UUID, on_duty: bool) -> Agent:
    """Flip an agent between their agent view (on_duty) and customer view.

    This is the agent-side of core.roles.set_active_role, which owns the
    rules: going off-duty is refused while the agent has a live order
    (assigned or actively shopping) - the analog of "you can't clock out
    mid-delivery" - and for someone who never registered as a customer.
    Auto-assignment (orders.assignment.find_available_agent) requires
    on_duty, so once this succeeds the agent is out of the pool and can never
    be handed a new order - including one they place themselves while
    shopping as a customer.
    """
    from app.core import roles
    from app.core.enums import UserRole

    agent = await _get_agent(db, user_id)
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one()
    await roles.set_active_role(
        db, user=user, role=UserRole.AGENT if on_duty else UserRole.CUSTOMER
    )
    await db.refresh(agent)
    return agent


async def list_outlines(db: AsyncSession, *, market_id: uuid.UUID) -> list[dict]:
    """The walked pieces of a market's edges, oldest first, with who walked each."""
    await get_market(db, market_id=market_id)
    rows = (await db.execute(
        select(MarketOutline).where(MarketOutline.market_id == market_id).order_by(MarketOutline.created_at)
    )).scalars().all()
    ids = {r.created_by for r in rows if r.created_by}
    names = {
        u.id: u.full_name or u.email or u.phone
        for u in (await db.execute(select(User).where(User.id.in_(ids)))).scalars().all()
    } if ids else {}
    stall_ids = {r.from_stall_id for r in rows if r.from_stall_id}
    stalls = {
        v.id: v.name for v in (await db.execute(select(Seller).where(Seller.id.in_(stall_ids)))).scalars().all()
    } if stall_ids else {}
    return [
        {"id": r.id, "points": r.points, "area_m2": r.area_m2, "created_at": r.created_at,
         "created_by": names.get(r.created_by), "from_stall": stalls.get(r.from_stall_id)}
        for r in rows
    ]


async def _edges_changed(db: AsyncSession, market: Market) -> None:
    """After a piece is added or removed: the count, when, and the market's map point (the middle of all its
    pieces, which is better than the point looked up from its name)."""
    rows = (await db.execute(
        select(MarketOutline.points, MarketOutline.area_m2).where(MarketOutline.market_id == market.id)
    )).all()
    market.outline_count = len(rows)
    market.edges_updated_at = datetime.now(tz.utc)
    centre = perimeter.centre_of([{"points": pts, "area_m2": area} for pts, area in rows])
    if centre is not None:
        market.latitude, market.longitude = centre
    await db.flush()


async def add_outline(db: AsyncSession, *, market_id: uuid.UUID, points: list[dict], admin_id: uuid.UUID) -> dict:
    """Keep one walk around (part of) the market as a piece of its edges, cleaned up first (perimeter.clean_walk)."""
    market = await get_market(db, market_id=market_id)
    walk = perimeter.clean_walk(points)
    piece = MarketOutline(market_id=market.id, points=walk["points"], area_m2=walk["area_m2"], created_by=admin_id)
    db.add(piece)
    await db.flush()
    await _edges_changed(db, market)
    return next(o for o in await list_outlines(db, market_id=market.id) if o["id"] == piece.id)


async def remove_outline(db: AsyncSession, *, market_id: uuid.UUID, outline_id: uuid.UUID) -> None:
    """Delete a piece that was walked wrong (or a part that's no longer the market)."""
    market = await get_market(db, market_id=market_id)
    piece = (await db.execute(
        select(MarketOutline).where(MarketOutline.id == outline_id, MarketOutline.market_id == market.id)
    )).scalar_one_or_none()
    if piece is None:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "That piece isn't part of this market")
    await db.delete(piece)
    await db.flush()
    await _edges_changed(db, market)




async def edge_suggestions(db: AsyncSession, *, market_id: uuid.UUID) -> list[dict]:
    """Confirmed stalls registered outside the market's walked edges (before it was walked, or past the edge), not
    yet looked at: evidence of where the market really reaches. An admin includes each (it grows the market) or
    ignores it. Nothing is added by itself, so nobody can stretch the market by registering stalls further and
    further out. Ones within the market's edge slack aren't worth suggesting."""
    market = await get_market(db, market_id=market_id)
    pieces = list((await db.execute(select(MarketOutline.points).where(MarketOutline.market_id == market_id))).scalars().all())
    if not pieces:
        return []  # nothing walked yet: walk the edges first
    stalls = (await db.execute(select(Seller).where(
        Seller.market_id == market_id, Seller.status == StallStatus.CONFIRMED, Seller.edge_review.is_(None),
    ))).scalars().all()
    out = []
    for v in stalls:
        best = v.best_location()  # the Hub's pin when there is one
        if best is None:
            continue
        far = perimeter.outside_by(pieces, *best)
        if far > perimeter.margin(market):
            accuracy = v.pinned_accuracy_m if v.pinned_at else v.location_accuracy_m
            out.append({"id": v.id, "name": v.name, "latitude": best[0], "longitude": best[1],
                        "accuracy_m": accuracy, "outside_by_m": round(far)})
    return sorted(out, key=lambda s: s["outside_by_m"])


async def review_edge_suggestion(
    db: AsyncSession, *, market_id: uuid.UUID, stall_id: uuid.UUID, include: bool, admin_id: uuid.UUID
) -> None:
    """Include a suggested stall (a small round piece is added around where it was registered) or ignore it."""
    market = await get_market(db, market_id=market_id)
    stall = (await db.execute(select(Seller).where(Seller.id == stall_id, Seller.market_id == market.id))).scalar_one_or_none()
    if stall is None or stall.best_location() is None or stall.status != StallStatus.CONFIRMED:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "That stall isn't a suggestion for this market")
    if stall.edge_review is not None:
        raise HTTPException(http_status.HTTP_409_CONFLICT, f"{stall.name} has already been {stall.edge_review}")
    stall.edge_review = "included" if include else "ignored"
    if include:
        accuracy = stall.pinned_accuracy_m if stall.pinned_at else stall.location_accuracy_m
        radius = max(perimeter.STALL_PIECE_RADIUS_M, accuracy or 0)
        piece = perimeter.round_piece(*stall.best_location(), radius)
        db.add(MarketOutline(market_id=market.id, points=piece["points"], area_m2=piece["area_m2"],
                             created_by=admin_id, from_stall_id=stall.id))
        await db.flush()
        await _edges_changed(db, market)
    await db.flush()
