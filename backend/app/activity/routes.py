"""The activity log's endpoints.

* POST /activity/location - an agent's or rider's phone, about once a minute.
  Stored only while they have a job in progress (never off duty), at most one
  per 45 seconds.
* GET /admin/activity - the timeline: everything, or one person, order or hub.
  Any admin (no message text in it).
* GET /admin/orders/{id}/chat - an order's full chat. Owners and super admins
  only; each look is written to the audit log.
* GET /admin/locations - where an agent or rider went during a job. Owners and
  super admins only; audited.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.activity.models import ActivityEvent, LocationPing
from app.tracking import service as tracking
import app.activity.recorder  # noqa: F401  (registers the save hook that writes the log; the API and worker both import this module)
from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.chat.models import Message
from app.core.database import get_db
from app.core.enums import OrderStatus, UserRole
from app.core.security import require_role
from app.orders.models import Order

router = APIRouter()
admin_router = APIRouter(route_class=AuditedRoute)

KEEP_DAYS = 365
PING_EVERY_S = 45

# Where an agent is working an order: from accepting it until it's dropped at the hub.
_AGENT_LIVE = (OrderStatus.AGENT_ASSIGNED, OrderStatus.SHOPPING, OrderStatus.AWAITING_PAYMENT, OrderStatus.PAID)
# Where a rider is working one: claimed at the hub until delivered.
_RIDER_LIVE = (OrderStatus.READY_FOR_PICKUP, OrderStatus.OUT_FOR_DELIVERY)


class LocationIn(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0, le=100_000)
    # Which way they're moving (0-360, north = 0), for the arrow on the customer's map. Optional.
    heading: float | None = Field(default=None, ge=0, le=360)


@router.post("/location", status_code=204)
async def report_location(
    body: LocationIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role(UserRole.AGENT, UserRole.RIDER)),
) -> None:
    """Where this agent or rider is now. Ignored (not stored) when they have no
    job in progress, so nothing is ever recorded off duty."""
    role = user.active_role.value if user.active_role else ""
    if role == "rider":
        job = (await db.execute(
            select(Order.id).where(Order.rider_id == user.id, Order.status.in_(_RIDER_LIVE)).limit(1)
        )).scalar_one_or_none()
        # Out for delivery: every position goes on the order straight away, for the customer's live map
        # (tracking/service.py). The history below is still kept only about once a minute.
        if job is not None:
            await tracking.record_position(db, order_id=job, latitude=body.latitude, longitude=body.longitude,
                                           heading=body.heading)
    else:
        job = (await db.execute(
            select(Order.id).where(Order.agent_id == user.id, Order.status.in_(_AGENT_LIVE)).order_by(Order.created_at.desc()).limit(1)
        )).scalar_one_or_none()
    if job is None:
        return
    last = (await db.execute(
        select(LocationPing.at).where(LocationPing.user_id == user.id).order_by(LocationPing.at.desc()).limit(1)
    )).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if last is not None and (now - (last if last.tzinfo else last.replace(tzinfo=timezone.utc))).total_seconds() < PING_EVERY_S:
        return
    db.add(LocationPing(user_id=user.id, role=role, order_id=job, latitude=body.latitude,
                        longitude=body.longitude, accuracy_m=body.accuracy))


def _event_out(e: ActivityEvent, names: dict) -> dict:
    return {
        "id": str(e.id), "at": e.at.isoformat() if e.at else None, "kind": e.kind, "summary": e.summary,
        "actor_id": str(e.actor_id) if e.actor_id else None, "actor_role": e.actor_role,
        "actor_name": names.get(e.actor_id) if e.actor_id else "Qyka",
        "order_id": str(e.order_id) if e.order_id else None, "hub_id": str(e.hub_id) if e.hub_id else None,
        "customer_id": str(e.customer_id) if e.customer_id else None, "agent_id": str(e.agent_id) if e.agent_id else None,
        "rider_id": str(e.rider_id) if e.rider_id else None,
        "latitude": e.latitude, "longitude": e.longitude, "detail": e.detail,
    }


async def _names(db: AsyncSession, ids: set) -> dict:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    rows = (await db.execute(select(User.id, User.full_name, User.phone, User.email).where(User.id.in_(ids)))).all()
    return {r.id: (r.full_name or r.phone or r.email or "Someone") for r in rows}


@admin_router.get("/activity")
async def activity_feed(
    person: uuid.UUID | None = None,
    order_id: uuid.UUID | None = None,
    hub_id: uuid.UUID | None = None,
    kind: str | None = Query(default=None, max_length=60),
    before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict:
    """Newest first. `person` matches anything they did or that happened on an
    order of theirs (as customer, agent or rider). `kind` is a whole kind
    ("job.claimed") or a group ("chat.")."""
    stmt = select(ActivityEvent)
    if person:
        stmt = stmt.where(or_(ActivityEvent.actor_id == person, ActivityEvent.customer_id == person,
                              ActivityEvent.agent_id == person, ActivityEvent.rider_id == person))
    if order_id:
        stmt = stmt.where(ActivityEvent.order_id == order_id)
    if hub_id:
        stmt = stmt.where(ActivityEvent.hub_id == hub_id)
    if kind:
        stmt = stmt.where(ActivityEvent.kind.startswith(kind) if kind.endswith(".") else ActivityEvent.kind == kind)
    if before:
        stmt = stmt.where(ActivityEvent.at < before)
    rows = (await db.execute(stmt.order_by(ActivityEvent.at.desc()).limit(limit + 1))).scalars().all()
    more = len(rows) > limit
    rows = rows[:limit]
    names = await _names(db, {r.actor_id for r in rows})
    return {
        "events": [_event_out(r, names) for r in rows],
        "next_before": rows[-1].at.isoformat() if more and rows and rows[-1].at else None,
    }


@admin_router.get("/orders/{order_id}/chat")
async def order_chat(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("chat.view", owner_only=True)),
) -> dict:
    """The whole conversation on an order, photos with when and where they were
    taken. Opening it is recorded in the audit log."""
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    msgs = (await db.execute(select(Message).where(Message.order_id == order_id).order_by(Message.created_at))).scalars().all()
    names = await _names(db, {m.sender_id for m in msgs} | {order.customer_id, order.agent_id, order.rider_id})
    role_of = {order.customer_id: "customer", order.agent_id: "agent", order.rider_id: "rider"}
    return {
        "order_id": str(order_id),
        "messages": [
            {
                "id": str(m.id), "at": m.created_at.isoformat() if m.created_at else None,
                "sender_id": str(m.sender_id), "sender_name": names.get(m.sender_id, "Someone"),
                "sender_role": role_of.get(m.sender_id, "other"), "text": m.text, "image_url": m.image_url,
                "photo_taken_at": m.photo_taken_at.isoformat() if m.photo_taken_at else None,
                "latitude": m.photo_latitude, "longitude": m.photo_longitude,
            }
            for m in msgs
        ],
    }


@admin_router.get("/locations")
async def locations(
    user_id: uuid.UUID | None = None,
    order_id: uuid.UUID | None = None,
    since: datetime | None = None,
    limit: int = Query(default=500, ge=1, le=2000),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("location.view", owner_only=True)),
) -> dict:
    """Where an agent or rider went while working: one person, one order, or both."""
    if not user_id and not order_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a person or an order")
    stmt = select(LocationPing)
    if user_id:
        stmt = stmt.where(LocationPing.user_id == user_id)
    if order_id:
        stmt = stmt.where(LocationPing.order_id == order_id)
    if since:
        stmt = stmt.where(LocationPing.at >= since)
    rows = (await db.execute(stmt.order_by(LocationPing.at.desc()).limit(limit))).scalars().all()
    return {"points": [
        {"at": p.at.isoformat() if p.at else None, "latitude": p.latitude, "longitude": p.longitude,
         "accuracy_m": p.accuracy_m, "order_id": str(p.order_id) if p.order_id else None, "role": p.role, "user_id": str(p.user_id)}
        for p in reversed(rows)
    ]}


async def prune(db: AsyncSession) -> int:
    """Job "prune_activity": activity, location history and chat older than 12 months go."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)
    n = 0
    for stmt in (
        delete(ActivityEvent).where(ActivityEvent.at < cutoff),
        delete(LocationPing).where(LocationPing.at < cutoff),
        delete(Message).where(Message.created_at < cutoff),
    ):
        n += (await db.execute(stmt)).rowcount or 0
    await db.flush()
    return n
