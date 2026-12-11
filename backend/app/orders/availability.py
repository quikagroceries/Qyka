"""Item-not-available flow.

The agent can't find a listed item: they say "not here", with a quick reason
("Sold out", "Poor quality"...). The customer is asked at once: look at
another stall, or leave it out? They have ANSWER_WITHIN to answer; if they
don't, the item is left out (never bought, never charged) and both sides are
told - shopping is never blocked on a customer who's busy.

The agent can take it back ("found it after all") while the customer hasn't
answered yet. If the customer says "another stall" and the agent still can't
find it, the agent says "not here" again and the customer is asked again.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.models import User
from app.core.enums import OrderStatus
from app.notifications import service as notif_service
from app.orders.models import Order, OrderItem

# How long the customer has to answer before the item is left out.
ANSWER_WITHIN = timedelta(minutes=10)
NOTE_MAX = 140


def _item(order: Order, item_id: uuid.UUID) -> OrderItem:
    item = next((it for it in order.items if it.id == item_id), None)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not on this order")
    return item


async def _first_name(db: AsyncSession, user_id: uuid.UUID | None, fallback: str) -> str:
    if user_id is None:
        return fallback
    name = (await db.execute(select(User.full_name).where(User.id == user_id))).scalar_one_or_none()
    return (name or "").split(" ")[0] or fallback


async def flag_unavailable(
    db: AsyncSession, *, order: Order, agent_id: uuid.UUID, item_id: uuid.UUID, note: str | None = None
) -> OrderItem:
    """Agent says an item isn't here; the customer is asked what to do."""
    if order.agent_id != agent_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not the assigned agent")
    if order.status is not OrderStatus.SHOPPING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only while shopping")
    item = _item(order, item_id)
    if item.confirmed_price is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This item is already bought")
    if item.availability == "dropped":
        raise HTTPException(status.HTTP_409_CONFLICT, "The customer has already left this out")
    if item.availability == "overage_pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "Waiting on the customer about this item's price")
    note = " ".join((note or "").split())[:NOTE_MAX] or None
    again = item.availability == "buy_elsewhere"
    item.availability = "unavailable"
    item.unavailable_at = datetime.now(timezone.utc)
    item.unavailable_note = note
    agent = await _first_name(db, order.agent_id, "Your agent")
    where = "at your preferred stall" if item.preferred_stall_id and not again else "here"
    reason = f" ({note})" if note else ""
    lead = (
        f"{agent} still couldn't find '{item.description}' at another stall{reason}."
        if again else
        f"'{item.description}' isn't available {where}{reason}."
    )
    await notif_service.send(
        db, user_id=order.customer_id, order_id=order.id, kind="item_unavailable",
        message=(
            f"{lead} Should {agent} try another stall, or leave it out? "
            f"If we don't hear from you in {int(ANSWER_WITHIN.total_seconds() // 60)} minutes, we'll leave it out."
        ),
    )
    await db.flush()
    return item


async def found_after_all(
    db: AsyncSession, *, order: Order, agent_id: uuid.UUID, item_id: uuid.UUID
) -> OrderItem:
    """Agent takes back a "not here" (found it after all) before the customer answers."""
    if order.agent_id != agent_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not the assigned agent")
    if order.status is not OrderStatus.SHOPPING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only while shopping")
    item = _item(order, item_id)
    if item.availability != "unavailable":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "The customer has already answered about this item" if item.availability in ("dropped", "buy_elsewhere")
            else "This item isn't marked as not here",
        )
    item.availability = "pending"
    item.unavailable_at = None
    item.unavailable_note = None
    agent = await _first_name(db, order.agent_id, "Your agent")
    await notif_service.send(
        db, user_id=order.customer_id, order_id=order.id, kind="item_decided",
        message=f"Good news: {agent} found '{item.description}' after all. No need to answer.",
    )
    await db.flush()
    return item


async def customer_decide(
    db: AsyncSession,
    *,
    order: Order,
    customer_id: uuid.UUID,
    item_id: uuid.UUID,
    decision: str,
) -> OrderItem:
    """Customer chooses 'buy_elsewhere' (try another stall) or 'dropped' (leave it out)."""
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if decision not in ("buy_elsewhere", "dropped"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid decision")
    item = _item(order, item_id)
    if item.availability != "unavailable":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This item was left out because we didn't hear back in time" if item.availability == "dropped"
            else "Your agent found this item after all" if item.availability == "pending"
            else "Item is not awaiting a decision",
        )
    item.availability = decision
    customer = await _first_name(db, order.customer_id, "The customer")
    message = (
        f"{customer} wants you to try another stall for '{item.description}'."
        if decision == "buy_elsewhere" else
        f"{customer} said leave out '{item.description}'. Carry on with the rest."
    )
    # order.agent_id is set: only an assigned agent can flag an item.
    await notif_service.send(db, user_id=order.agent_id, order_id=order.id, kind="item_decided", message=message)
    await db.flush()
    return item


async def _leave_out(db: AsyncSession, order: Order, item: OrderItem, *, tell_agent: bool) -> None:
    item.availability = "dropped"
    await notif_service.send(
        db, user_id=order.customer_id, order_id=order.id, kind="item_decided",
        message=f"We left out '{item.description}' because we didn't hear back. You won't pay for it.",
    )
    if tell_agent and order.agent_id is not None:
        await notif_service.send(
            db, user_id=order.agent_id, order_id=order.id, kind="item_decided",
            message=f"No answer about '{item.description}', so it's left out. Carry on with the rest.",
        )


async def leave_out_unanswered(db: AsyncSession, order: Order) -> list[OrderItem]:
    """At shopping's end, any item still waiting on the customer is left out
    (never bought, never charged), and the customer is told."""
    left = [it for it in order.items if it.availability == "unavailable"]
    for it in left:
        await _leave_out(db, order, it, tell_agent=False)
    return left


async def expire_unanswered(db: AsyncSession) -> int:
    """Background job: leave out every "not here" the customer hasn't
    answered within ANSWER_WITHIN, and tell both sides. Idempotent."""
    cutoff = datetime.now(timezone.utc) - ANSWER_WITHIN
    items = (await db.execute(
        select(OrderItem)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            OrderItem.availability == "unavailable",
            OrderItem.unavailable_at.is_not(None),
            OrderItem.unavailable_at <= cutoff,
            Order.status == OrderStatus.SHOPPING,
        )
        .limit(200)
    )).scalars().all()
    for it in items:
        order = (await db.execute(
            select(Order).where(Order.id == it.order_id).options(selectinload(Order.items))
        )).scalar_one()
        await _leave_out(db, order, it, tell_agent=True)
    await db.flush()
    return len(items)
