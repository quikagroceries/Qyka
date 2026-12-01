"""Writes the activity log by watching the database, not by every feature
remembering to call it: just before anything is saved, the changes that matter
are turned into ActivityEvent rows in the same transaction. So a new feature
that moves an order or claims a job is logged without touching this file, and
if the change is rolled back its log line goes with it.

Who did it comes from the signed-in request (core.logging.user_id_var, set in
security.get_current_user). With no request - the background worker - the
actor is empty ("Qyka" in the admin). Chat message text is never copied here:
only that a message or photo was sent; the transcript lives in `messages`.
"""

import logging
import uuid

from sqlalchemy import event
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import get_history

from app.activity.models import ActivityEvent, LocationPing
from app.core.logging import user_id_var

logger = logging.getLogger(__name__)

STATUS_TEXT = {
    "draft": "Started a list",
    "proposed": "Offered to an agent",
    "agent_assigned": "Agent assigned",
    "shopping": "Shopping started",
    "awaiting_payment": "Shopping done, waiting for the balance",
    "paid": "Balance paid",
    "dropped_at_hub": "Dropped at the hub",
    "received_by_hub": "Checked in at the hub",
    "ready_for_pickup": "Ready for a rider",
    "packed": "Packed",
    "out_for_delivery": "Out for delivery",
    "delivered": "Delivered",
    "closed": "Closed",
    "cancelled": "Cancelled",
    "cancelled_unpaid": "Cancelled: balance not paid",
    "disputed": "Disputed",
}


def _val(v):
    return getattr(v, "value", v)


def _changed(obj, attr):
    """(old, new) if `attr` changed in this flush, else None."""
    h = get_history(obj, attr)
    if not h.has_changes():
        return None
    old = _val(h.deleted[0]) if h.deleted else None
    new = _val(h.added[0]) if h.added else None
    return None if old == new else (old, new)


def _actor():
    holder = user_id_var.get() or {}
    try:
        return (uuid.UUID(holder["id"]) if holder.get("id") else None), holder.get("role")
    except (ValueError, TypeError):
        return None, None


def _order_people(order) -> dict:
    return {
        "order_id": order.id, "market_id": order.market_id, "hub_id": getattr(order, "hub_id", None),
        "customer_id": order.customer_id, "agent_id": order.agent_id, "rider_id": order.rider_id,
    }


def _events_for(session: Session) -> list[ActivityEvent]:
    # Imported here: the recorder is registered at import time of app.models, before every model module is loaded.
    from app.agent_applications.models import AgentApplication
    from app.auth.models import AuthSession, User
    from app.chat.models import Message
    from app.hubs.models import Hub
    from app.markets.models import Agent
    from app.orders.models import Order
    from app.payouts.models import Payout
    from app.riders.models import Rider

    actor_id, actor_role = _actor()
    out: list[ActivityEvent] = []

    def add(kind, summary, *, by=None, role=None, **kw):
        out.append(ActivityEvent(kind=kind, summary=summary, actor_id=by or actor_id, actor_role=role or actor_role, **kw))

    for obj in list(session.new):
        if isinstance(obj, (ActivityEvent, LocationPing)):
            continue
        if isinstance(obj, Order):
            add("order.created", "Placed an order" if obj.status is None or _val(obj.status) != "draft" else "Started a list",
                **_order_people(obj), detail={"status": _val(obj.status)})
        elif isinstance(obj, Message):
            photo = bool(obj.image_url)
            add("chat.photo" if photo else "chat.message", "Sent a photo in the chat" if photo else "Sent a message in the chat",
                by=obj.sender_id, order_id=obj.order_id, latitude=obj.photo_latitude, longitude=obj.photo_longitude,
                detail={"photo_taken_at": obj.photo_taken_at.isoformat() if obj.photo_taken_at else None} if photo else None)
        elif isinstance(obj, AuthSession):
            add("auth.sign_in", f"Signed in ({obj.client}{', ' + obj.device_label if obj.device_label else ''})", by=obj.user_id,
                detail={"client": obj.client, "device": obj.device_label})
        elif isinstance(obj, Payout):
            add("payout.requested", f"Asked to withdraw ₦{obj.amount:,.2f}", by=obj.user_id, detail={"amount": str(obj.amount)})
        elif isinstance(obj, Hub):
            add("hub.created", f"Hub created: {obj.name}", hub_id=obj.id, market_id=obj.market_id, detail={"shopkeeper_id": str(obj.user_id)})

    for obj in list(session.dirty):
        if not session.is_modified(obj, include_collections=False):
            continue
        if isinstance(obj, Order):
            people = _order_people(obj)
            if (c := _changed(obj, "status")):
                add("order.status", STATUS_TEXT.get(c[1], c[1] or "Status changed"), **people, detail={"from": c[0], "to": c[1]})
            if (c := _changed(obj, "rider_id")):
                if c[1] and not c[0]:
                    add("job.claimed", "Rider claimed the delivery", **people)
                elif c[0] and not c[1]:
                    add("job.released", "Rider gave the delivery back", **{**people, "rider_id": c[0]})
            if (c := _changed(obj, "agent_id")) and c[0] and c[1]:
                add("order.reassigned", "Order moved to another agent", **people, detail={"from_agent": str(c[0])})
            if (c := _changed(obj, "hub_id")) and c[1]:
                add("order.hub", "Drop-off hub chosen", **people)
        elif isinstance(obj, Agent):
            if (c := _changed(obj, "on_duty")):
                add("agent.duty", "Went on duty" if c[1] else "Went off duty", agent_id=obj.user_id, market_id=obj.assigned_market_id)
            if (c := _changed(obj, "assigned_market_id")) and c[0]:
                add("agent.market", "Moved to another market", agent_id=obj.user_id, market_id=c[1], detail={"from": str(c[0])})
        elif isinstance(obj, AuthSession):
            if (c := _changed(obj, "revoked_at")) and c[1] and not c[0]:
                add("auth.sign_out", f"Signed out ({obj.revoked_reason or 'ended'})", by=obj.user_id)
        elif isinstance(obj, AgentApplication):
            if (c := _changed(obj, "status")):
                add("application.status", f"{_val(obj.kind).capitalize()} registration: {c[1].replace('_', ' ')}",
                    by=actor_id or obj.user_id, detail={"application_id": str(obj.id), "from": c[0], "to": c[1]})
        elif isinstance(obj, Hub):
            for attr, on, off in (("is_active", "Hub switched on", "Hub switched off"), ("setup_completed_at", "Hub finished setup and went live", "Hub setup reset")):
                if (c := _changed(obj, attr)) is not None:
                    add(f"hub.{attr}", on if c[1] else off, hub_id=obj.id, market_id=obj.market_id)
            if (c := _changed(obj, "user_id")) and c[0]:
                add("hub.shopkeeper", "Hub handed to a new shopkeeper", hub_id=obj.id, market_id=obj.market_id, detail={"from": str(c[0]), "to": str(c[1])})
        elif isinstance(obj, Rider):
            if (c := _changed(obj, "status")):
                add("rider.status", f"Rider {c[1]}", rider_id=obj.user_id, detail={"from": c[0], "to": c[1]})
        elif isinstance(obj, Payout):
            if (c := _changed(obj, "status")):
                add("payout.status", f"Withdrawal {c[1]}", detail={"payout_id": str(obj.id), "user_id": str(obj.user_id), "to": c[1]})
        elif isinstance(obj, User):
            if (c := _changed(obj, "status")):
                add("user.status", f"Account {c[1]}", detail={"user_id": str(obj.id), "from": c[0], "to": c[1]})
    return out


@event.listens_for(Session, "before_flush")
def _record(session: Session, flush_context, instances) -> None:
    try:
        events = _events_for(session)
    except Exception:  # never let the log break the thing being logged
        logger.exception("activity recorder failed")
        return
    for e in events:
        session.add(e)


def log(db, kind: str, summary: str, *, order=None, **kw) -> None:
    """For the few changes made with one direct UPDATE statement (which the watcher above can't see): adds the event to
    the same transaction. `order` copies its people on, like the automatic events."""
    actor_id, actor_role = _actor()
    fields = {**(_order_people(order) if order is not None else {}), **kw}
    fields.setdefault("actor_id", actor_id)
    fields.setdefault("actor_role", actor_role)
    db.add(ActivityEvent(kind=kind, summary=summary, **fields))
