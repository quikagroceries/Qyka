"""Shopkeeper-side hub custody: see what's been dropped, confirm what
actually arrived, then mark it ready for a rider."""

import secrets
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.models import User
from app.core.enums import OrderStatus, RiderStatus
from app.core.media import is_our_cloudinary_url
from app.delivery.earnings import PAID_OUT
from app.hubs.models import Hub
from app.markets.models import Market
from app.payouts.models import PayoutAccount
from app.notifications import service as notif_service
from app.notifications.delivery import send_sms
from app.orders.models import Order
from app.riders.models import Rider
from app.orders.state_machine import IllegalTransition, assert_can_transition

# Items that never made it into the bag: nothing to receive for them.
_NOT_BOUGHT = ("unavailable", "dropped")

_AT_HUB = (
    OrderStatus.DROPPED_AT_HUB,
    OrderStatus.RECEIVED_BY_HUB,
    OrderStatus.READY_FOR_PICKUP,
)


async def hub_for_shopkeeper(db: AsyncSession, user: User) -> Hub:
    hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
    if hub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No hub is linked to this account")
    return hub


async def setup_status(db: AsyncSession, user: User) -> dict:
    hub = await hub_for_shopkeeper(db, user)
    market = (await db.execute(select(Market).where(Market.id == hub.market_id))).scalar_one_or_none()
    bank = (await db.execute(select(PayoutAccount.id).where(PayoutAccount.user_id == user.id))).first()
    photo, has_bank = bool(user.avatar_url), bank is not None
    return {
        "hub_name": hub.name,
        "market_name": market.name if market else "",
        "photo": photo,
        "bank": has_bank,
        "done": hub.setup_completed_at is not None,
        "setup_completed_at": hub.setup_completed_at,
    }


async def complete_setup(db: AsyncSession, user: User, *, understood: bool) -> dict:
    """The hub goes live once the shopkeeper has a photo, a payout account,
    and has been through how a hub works. Idempotent."""
    hub = await hub_for_shopkeeper(db, user)
    status_now = await setup_status(db, user)
    if hub.setup_completed_at is None:
        missing = {}
        if not status_now["photo"]:
            missing["photo"] = "Add a profile photo"
        if not status_now["bank"]:
            missing["bank"] = "Add the bank account your hub pay goes to"
        if not understood:
            missing["understood"] = "Go through how a hub works"
        if missing:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"message": "A few setup steps are left", "errors": missing},
            )
        hub.setup_completed_at = datetime.now(timezone.utc)
        await db.flush()
    return await setup_status(db, user)


def _bought(order: Order) -> list:
    return [i for i in order.items if i.availability not in _NOT_BOUGHT]


async def _hub_order(db: AsyncSession, hub: Hub, order_id: uuid.UUID) -> Order:
    """An order at THIS hub. Anything else 404s, same as a missing order, so
    one shopkeeper can't probe another hub's orders."""
    order = (await db.execute(
        select(Order).where(Order.id == order_id).options(selectinload(Order.items))
    )).scalar_one_or_none()
    if order is None or order.hub_id != hub.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order


async def _out(db: AsyncSession, order: Order) -> dict:
    agent = None
    if order.agent_id is not None:
        agent = (await db.execute(select(User).where(User.id == order.agent_id))).scalar_one_or_none()
    rider = None
    if order.rider_id is not None:
        rider = (await db.execute(select(User).where(User.id == order.rider_id))).scalar_one_or_none()
    return {
        "id": order.id,
        "status": order.status,
        "agent_name": agent.full_name if agent is not None else None,
        # An outside courier shows in the same place, so the Hub app says who took it.
        "rider_name": rider.full_name if rider is not None else order.courier_name,
        "rider_waiting": rider is not None and order.status is OrderStatus.READY_FOR_PICKUP,
        "items": [
            {"id": i.id, "description": i.description, "quantity": i.quantity,
             "requested_note": i.requested_note}
            for i in _bought(order)
        ],
        "packing_photos": list(order.packing_photos or []),
        "dropped_at_hub_at": order.dropped_at_hub_at,
        "hub_received_at": order.hub_received_at,
        "hub_missing_item_ids": list(order.hub_missing_item_ids or []),
        "hub_receipt_note": order.hub_receipt_note,
        "dispatched_at": order.dispatched_at,
        "delivered_at": order.delivered_at,
        "hub_fee": order.hub_fee,
        "fee_earned": order.status in PAID_OUT and order.delivered_at is not None,
    }


async def list_orders(db: AsyncSession, *, user: User) -> list[dict]:
    """Orders currently at this hub, oldest drop first."""
    hub = await hub_for_shopkeeper(db, user)
    orders = (await db.execute(
        select(Order)
        .where(Order.hub_id == hub.id, Order.status.in_(_AT_HUB))
        .options(selectinload(Order.items))
        .order_by(Order.dropped_at_hub_at)
    )).scalars().all()
    return [await _out(db, o) for o in orders]


async def history(db: AsyncSession, *, user: User, limit: int = 100) -> list[dict]:
    """Orders that have left this hub (handed to a rider, delivered, cancelled...), most recent first. Kept on
    the server, so it survives the app closing and works on any phone the shopkeeper signs in on."""
    hub = await hub_for_shopkeeper(db, user)
    orders = (await db.execute(
        select(Order)
        .where(Order.hub_id == hub.id, Order.status.not_in(_AT_HUB))
        .options(selectinload(Order.items))
        .order_by(Order.dispatched_at.desc().nulls_last(), Order.dropped_at_hub_at.desc().nulls_last())
        .limit(limit)
    )).scalars().all()
    return [await _out(db, o) for o in orders]


async def get_order(db: AsyncSession, *, user: User, order_id: uuid.UUID) -> dict:
    hub = await hub_for_shopkeeper(db, user)
    return await _out(db, await _hub_order(db, hub, order_id))


def _transition(order: Order, target: OrderStatus) -> None:
    try:
        assert_can_transition(order.status, target)
    except IllegalTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e))
    order.status = target


async def receive(
    db: AsyncSession,
    *,
    user: User,
    order_id: uuid.UUID,
    received_item_ids: list[uuid.UUID] | None,
    note: str | None,
    photos: list[str],
) -> dict:
    """Shopkeeper confirms what actually arrived. Custody passes to the hub.

    Anything not seen is recorded (and needs a note saying why) but never
    blocks the receipt - the goods are physically here either way, so the
    accountability trail is what catches up, not the flow.
    """
    hub = await hub_for_shopkeeper(db, user)
    order = await _hub_order(db, hub, order_id)
    if order.status is not OrderStatus.DROPPED_AT_HUB:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Cannot confirm receipt from {order.status.value}",
        )
    if not all(is_our_cloudinary_url(p) for p in photos):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Image must be uploaded through Qyka")

    expected = {i.id for i in _bought(order)}
    missing: list[uuid.UUID] = []
    if received_item_ids is not None:
        seen = set(received_item_ids)
        if not seen <= expected:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown item for this order")
        missing = sorted(expected - seen, key=str)
    note = (note or "").strip() or None
    if missing and note is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Add a note about what's missing"
        )

    _transition(order, OrderStatus.RECEIVED_BY_HUB)
    order.hub_received_at = datetime.now(timezone.utc)
    order.hub_missing_item_ids = [str(i) for i in missing]
    order.hub_receipt_note = note
    if photos:
        order.packing_photos = list(order.packing_photos or []) + photos
    await db.flush()
    return await _out(db, order)


async def mark_ready(db: AsyncSession, *, user: User, order_id: uuid.UUID) -> dict:
    """Shopkeeper has the goods bagged and ready to go out. Admins are told,
    so one of them can book a courier (delivery/courier.py)."""
    hub = await hub_for_shopkeeper(db, user)
    order = await _hub_order(db, hub, order_id)
    _transition(order, OrderStatus.READY_FOR_PICKUP)
    order.packed_at = datetime.now(timezone.utc)
    await db.flush()
    await _notify_riders(db, order)
    await _ask_for_a_courier(db, order)
    return await _out(db, order)


async def _ask_for_a_courier(db: AsyncSession, order: Order) -> None:
    market = (await db.execute(select(Market.name).where(Market.id == order.market_id))).scalar_one_or_none()
    await notif_service.notify_admins(
        db, kind="courier_needed", order_id=order.id, email=True,
        message=f"Order #{str(order.id)[:8]} is ready at {market or 'the hub'} and needs a courier.",
    )


async def _notify_riders(db: AsyncSession, order: Order) -> None:
    """Tell every active rider who can claim this order (same market, or riders not tied to one -
    the same rule as riders.service.list_pool) that it's waiting at the hub. First to claim gets it."""
    riders = (await db.execute(
        select(Rider.user_id).where(
            Rider.status == RiderStatus.ACTIVE,
            Rider.user_id.is_not(None),
            or_(Rider.market_id == order.market_id, Rider.market_id.is_(None)),
        )
    )).scalars().all()
    if not riders:
        return
    market = (await db.execute(select(Market.name).where(Market.id == order.market_id))).scalar_one_or_none()
    where = f" at {market}" if market else ""
    for rider_user_id in riders:
        await notif_service.send(
            db, user_id=rider_user_id, order_id=order.id, kind="pickup_ready",
            message=f"An order is ready to collect{where}. Claim it before another rider does.",
        )


async def handover(
    db: AsyncSession, *, user: User, order_id: uuid.UUID, code: str
) -> dict:
    """Shopkeeper releases the goods to the rider who claimed them, by
    entering the pickup code that rider shows. This is the moment the order
    goes out for delivery and the customer gets their drop-off PIN."""
    hub = await hub_for_shopkeeper(db, user)
    order = await _hub_order(db, hub, order_id)
    if order.status is not OrderStatus.READY_FOR_PICKUP:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Cannot hand over from {order.status.value}"
        )
    if order.rider_id is None or not order.pickup_code:
        raise HTTPException(status.HTTP_409_CONFLICT, "No rider has claimed this order yet")
    if not secrets.compare_digest(code.strip(), order.pickup_code):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That code doesn't match the rider's")

    order.handover_code = f"{secrets.randbelow(10_000):04d}"
    order.dispatched_at = datetime.now(timezone.utc)
    _transition(order, OrderStatus.OUT_FOR_DELIVERY)
    await db.flush()
    # Critical: in-app AND email/SMS, whatever the customer's toggles - this
    # is the one message they need even with the app closed.
    if order.recipient_phone:
        # Delivering to someone else: they meet the rider, so the code goes to them by text (they may not have the
        # app), and the customer who paid is told who it's going to and gets the code too, in case they're asked.
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id, kind="out_for_delivery",
            message=(
                f"Your order for {order.recipient_name} is on its way. We've texted them the code "
                f"to give the rider: {order.handover_code}."
            ),
        )
        await send_sms(order.recipient_phone, "recipient_code", await recipient_text(db, order))
    else:
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id, kind="out_for_delivery",
            message=(
                "Your order is on its way. "
                f"Give the rider this code at handover: {order.handover_code}."
            ),
        )
    return await _out(db, order)


async def recipient_text(db: AsyncSession, order: Order) -> str:
    """The text to the person receiving an order someone else paid for: who sent it, that a rider is coming, and the
    code to give them. Short enough for one SMS (send_sms adds "Qyka: ")."""
    payer = (await db.execute(select(User.full_name).where(User.id == order.customer_id))).scalar_one_or_none()
    sender = (payer or "Someone").split()[0]
    return (
        f"Hi {order.recipient_name.split()[0]}, {sender} sent you groceries. A rider is on the way. "
        f"Give them this code when they arrive: {order.handover_code}"
    )
