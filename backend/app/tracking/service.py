"""Live tracking of an order out for delivery, for the customer's map.

How it stays live without asking Google every second (the same split Uber and Bolt use):

* The rider's phone sends its position every few seconds (activity/routes.py -> record_position). That's our own
  server, so it costs nothing, and the customer's map moves the rider's dot with it.
* The road route and arrival time come from Google's Routes API with live traffic (locations/roads.py), which is
  billed per request. So it's asked again only every ROUTE_EVERY_S, or straight away if the rider has left the
  route. In between, the customer's phone trims the line behind the rider and counts the arrival time down.

Only the customer on the order sees it, and only while it's out for delivery and the rider hasn't yet handed it
over. Positions are cleared once the rider delivers.
"""

import math
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.enums import OrderStatus
from app.locations import roads
from app.markets.models import Market
from app.orders.models import Order

# How often to ask Google for a fresh route and arrival time while the rider is on it (billed per request).
ROUTE_EVERY_S = 30
# Further than this from the last route's line and the rider has taken another way: ask Google again now.
OFF_ROUTE_M = 120
# How often the customer's phone should ask us for the rider's position.
REFRESH_S = 4
# A position older than this is shown as "last seen", not live (the rider's phone lost signal, say).
STALE_S = 60


def _aware(ts: datetime | None) -> datetime | None:
    return ts if ts is None or ts.tzinfo else ts.replace(tzinfo=timezone.utc)


def _metres(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distance between two nearby points, in metres (accurate enough at city scale)."""
    lat = math.radians((a[0] + b[0]) / 2)
    dx = math.radians(b[1] - a[1]) * math.cos(lat)
    dy = math.radians(b[0] - a[0])
    return 6_371_000 * math.hypot(dx, dy)


def _off_route(rider: tuple[float, float], polyline: str | None) -> bool:
    if not polyline:
        return True
    points = roads.decode_polyline(polyline)
    return not points or min(_metres(rider, p) for p in points) > OFF_ROUTE_M


def _live(order: Order) -> bool:
    # An outside courier sends no position, so there's nothing to follow.
    return (
        order.status is OrderStatus.OUT_FOR_DELIVERY and order.rider_delivered_at is None and order.courier_name is None
    )


async def record_position(
    db: AsyncSession, *, order_id: uuid.UUID, latitude: float, longitude: float, heading: float | None
) -> None:
    """The rider's newest position, kept on the order while it's out for delivery (and only then)."""
    await db.execute(
        update(Order)
        .where(
            Order.id == order_id,
            Order.status == OrderStatus.OUT_FOR_DELIVERY,
            Order.rider_delivered_at.is_(None),
        )
        .values(
            rider_latitude=latitude,
            rider_longitude=longitude,
            rider_heading=heading,
            rider_seen_at=datetime.now(timezone.utc),
        )
        .execution_options(synchronize_session=False)
    )


def clear(order: Order) -> None:
    """Forget where the rider was once the job is done: the customer's map has no further use for it."""
    order.rider_latitude = order.rider_longitude = order.rider_heading = None
    order.rider_seen_at = None
    order.route_polyline = None
    order.route_eta_at = order.route_computed_at = None
    order.route_distance_m = None


async def _refresh_route(order: Order, now: datetime) -> None:
    rider = (order.rider_latitude, order.rider_longitude)
    door = (order.dropoff_latitude, order.dropoff_longitude)
    computed = _aware(order.route_computed_at)
    due = computed is None or (now - computed).total_seconds() >= ROUTE_EVERY_S
    if not due and not _off_route(rider, order.route_polyline):
        return
    route = await roads.live_route(rider, door)
    # Asked either way, so a Google outage doesn't turn into a request on every refresh.
    order.route_computed_at = now
    if route is None:
        return
    order.route_polyline = route["polyline"]
    order.route_distance_m = route["distance_m"]
    order.route_eta_at = now + timedelta(seconds=route["duration_s"])


async def get_tracking(db: AsyncSession, *, user: User, order_id: uuid.UUID) -> dict:
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if order is None or order.customer_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    out: dict = {"order_id": order.id, "status": order.status, "live": False, "refresh_in_s": REFRESH_S}
    if not _live(order):
        return out

    market = (await db.execute(select(Market).where(Market.id == order.market_id))).scalar_one_or_none()
    rider = (await db.execute(select(User).where(User.id == order.rider_id))).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    seen = _aware(order.rider_seen_at)
    has_door = order.dropoff_latitude is not None and order.dropoff_longitude is not None
    has_rider = order.rider_latitude is not None and order.rider_longitude is not None

    if has_door and has_rider:
        await _refresh_route(order, now)
        await db.flush()

    out.update(
        live=True,
        rider_name=rider.full_name if rider else None,
        rider_phone=rider.phone if rider else None,
        rider=(
            {"latitude": order.rider_latitude, "longitude": order.rider_longitude, "heading": order.rider_heading,
             "seen_at": seen, "stale": seen is None or (now - seen).total_seconds() > STALE_S}
            if has_rider else None
        ),
        door=({"latitude": order.dropoff_latitude, "longitude": order.dropoff_longitude} if has_door else None),
        market=(
            {"name": market.name, "latitude": market.latitude, "longitude": market.longitude}
            if market is not None and market.latitude is not None else None
        ),
        route=(
            {"polyline": order.route_polyline, "distance_m": order.route_distance_m,
             "eta_at": _aware(order.route_eta_at), "computed_at": _aware(order.route_computed_at)}
            if order.route_polyline else None
        ),
    )
    return out


async def live_for_admin(db: AsyncSession, *, market_id: uuid.UUID | None = None) -> dict:
    """Every order out for delivery right now, for the admin's live map: where each rider is, the customer's door,
    the market it left from and the last road route the customer's map fetched.

    This never asks Google itself (each route is billed): the route and arrival time are whatever the customer's own
    map last fetched, with `computed_at` so the admin can tell how fresh they are. Orders whose rider hasn't sent a
    position for STALE_S, or whose arrival time has passed, come back flagged so they can be chased first."""
    from sqlalchemy.orm import aliased

    rider_u, customer_u = aliased(User), aliased(User)
    q = (
        select(Order, Market, rider_u, customer_u)
        .outerjoin(Market, Market.id == Order.market_id)
        .outerjoin(rider_u, rider_u.id == Order.rider_id)
        .outerjoin(customer_u, customer_u.id == Order.customer_id)
        .where(Order.status == OrderStatus.OUT_FOR_DELIVERY, Order.rider_delivered_at.is_(None),
               Order.courier_name.is_(None))
        .order_by(Order.dispatched_at.asc().nulls_last())
    )
    if market_id is not None:
        q = q.where(Order.market_id == market_id)
    rows = (await db.execute(q)).all()

    now = datetime.now(timezone.utc)
    deliveries, markets = [], {}
    for order, market, rider, customer in rows:
        seen = _aware(order.rider_seen_at)
        eta = _aware(order.route_eta_at)
        has_rider = order.rider_latitude is not None and order.rider_longitude is not None
        has_door = order.dropoff_latitude is not None and order.dropoff_longitude is not None
        stale = not has_rider or seen is None or (now - seen).total_seconds() > STALE_S
        late = eta is not None and eta < now
        if market is not None and market.latitude is not None:
            markets[str(market.id)] = {"id": market.id, "name": market.name,
                                       "latitude": market.latitude, "longitude": market.longitude}
        deliveries.append({
            "order_id": order.id,
            "market_id": order.market_id,
            "market_name": market.name if market else None,
            "dispatched_at": _aware(order.dispatched_at),
            "rider_name": rider.full_name if rider else None,
            "rider_phone": rider.phone if rider else None,
            "customer_name": customer.full_name if customer else None,
            "customer_phone": customer.phone if customer else None,
            "address": order.delivery_address,
            "rider": (
                {"latitude": order.rider_latitude, "longitude": order.rider_longitude,
                 "heading": order.rider_heading, "seen_at": seen}
                if has_rider else None
            ),
            "door": {"latitude": order.dropoff_latitude, "longitude": order.dropoff_longitude} if has_door else None,
            "route": (
                {"polyline": order.route_polyline, "distance_m": order.route_distance_m, "eta_at": eta,
                 "computed_at": _aware(order.route_computed_at)}
                if order.route_polyline else None
            ),
            "stale": stale,
            "late": late,
        })
    return {"deliveries": deliveries, "markets": list(markets.values()), "stale_after_s": STALE_S,
            "refresh_in_s": REFRESH_S, "now": now}
