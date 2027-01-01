"""Sending an order out with an outside courier (a delivery company or a dispatch rider, not a Qyka rider).

An admin books the courier themselves, then records here who is carrying the order and what they charge. The order
goes out for delivery; the customer's own confirmation ends it, as always. There is no drop-off code and no live
map: the courier has no Qyka app to check one or send the other.
"""

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.enums import OrderStatus
from app.hubs.models import Hub
from app.markets.models import Market
from app.notifications import service as notif_service
from app.notifications.delivery import send_sms
from app.orders.models import Order
from app.orders.state_machine import assert_can_transition


async def _order(db: AsyncSession, order_id: uuid.UUID, *, lock: bool = False) -> Order:
    q = select(Order).where(Order.id == order_id)
    if lock:
        # Two admins sending it at once, a rider claiming it, or the customer confirming: one at a time.
        q = q.with_for_update().execution_options(populate_existing=True)
    order = (await db.execute(q)).scalar_one_or_none()
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order


def _out(order: Order) -> dict:
    return {
        "id": str(order.id),
        "status": order.status.value,
        "courier_name": order.courier_name,
        "courier_phone": order.courier_phone,
        "courier_cost": f"{order.courier_cost:.2f}" if order.courier_cost is not None else None,
        "delivery_fee": str(order.delivery_fee),
        "dispatched_at": order.dispatched_at.isoformat() if order.dispatched_at else None,
    }


async def details(db: AsyncSession, order_id: uuid.UUID) -> dict:
    """Who is carrying it, what they charge, and what to tell them: where to collect, where to take it and who to
    call. Admin only: the customer never sees the cost."""
    order = await _order(db, order_id)
    return {**_out(order), "job": await _job(db, order)}


async def _job(db: AsyncSession, order: Order) -> dict:
    hub = (await db.execute(select(Hub).where(Hub.id == order.hub_id))).scalar_one_or_none()
    market = (await db.execute(select(Market).where(Market.id == order.market_id))).scalar_one_or_none()
    customer = (await db.execute(select(User).where(User.id == order.customer_id))).scalar_one_or_none()
    return {
        "pickup": ", ".join(p for p in (hub.name if hub else None, market.name if market else None) if p),
        "address": order.delivery_address,
        "landmark": order.delivery_landmark,
        # Whoever meets the courier: the person it's for, if the customer is sending it to someone else.
        "receiver_name": order.recipient_name or (customer.full_name if customer else None),
        "receiver_phone": order.recipient_phone or (customer.phone if customer else None),
        "latitude": order.dropoff_latitude,
        "longitude": order.dropoff_longitude,
    }


async def send(db: AsyncSession, *, order_id: uuid.UUID, name: str, phone: str, cost: Decimal) -> dict:
    """Send a ready order out with this courier. On an order already out with a courier it corrects the details
    (a wrong number, another courier, a different price) until the customer confirms."""
    order = await _order(db, order_id, lock=True)
    first_time = order.status is OrderStatus.READY_FOR_PICKUP
    if not first_time and not (order.status is OrderStatus.OUT_FOR_DELIVERY and order.courier_name):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only an order that's ready at the hub can go with a courier")
    if order.rider_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "A rider has claimed this order. Release them first")

    someone_new = first_time or (order.courier_name, order.courier_phone) != (name, phone)
    order.courier_name, order.courier_phone, order.courier_cost = name, phone, cost
    if first_time:
        assert_can_transition(order.status, OrderStatus.OUT_FOR_DELIVERY)
        order.status = OrderStatus.OUT_FOR_DELIVERY
        order.dispatched_at = datetime.now(timezone.utc)
        order.handover_code = None  # the courier has no app to check one
    await db.flush()
    if someone_new:
        await _tell_everyone(db, order, first_time=first_time)
    return {**_out(order), "job": await _job(db, order)}


async def _tell_everyone(db: AsyncSession, order: Order, *, first_time: bool) -> None:
    who = f"{order.courier_name} ({order.courier_phone})"
    hub_user_id = (await db.execute(select(Hub.user_id).where(Hub.id == order.hub_id))).scalar_one_or_none()
    if hub_user_id is not None:
        await notif_service.send(
            db, user_id=hub_user_id, order_id=order.id, kind="courier_coming",
            message=f"{who} is collecting order #{str(order.id)[:8]}. Check their name before you hand it over.",
        )

    lead = "is on its way with" if first_time else "is now with a different courier:"
    if order.recipient_phone:
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id, kind="out_for_delivery",
            message=(
                f"Your order for {order.recipient_name} {lead} {who}. We've texted them the courier's number. "
                "Confirm in the app once they have it."
            ),
        )
        await send_sms(order.recipient_phone, "recipient_courier", await recipient_text(db, order))
    else:
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id, kind="out_for_delivery",
            message=f"Your order {lead} {who}. Confirm in the app once you have it.",
        )


async def recipient_text(db: AsyncSession, order: Order) -> str:
    """The text to the person receiving an order someone else paid for (send_sms adds "Qyka: ")."""
    payer = (await db.execute(select(User.full_name).where(User.id == order.customer_id))).scalar_one_or_none()
    sender = (payer or "Someone").split()[0]
    return (
        f"Hi {order.recipient_name.split()[0]}, {sender} sent you groceries. "
        f"{order.courier_name} is bringing them: {order.courier_phone}"
    )
