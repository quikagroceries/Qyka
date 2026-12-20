"""Order service — order lifecycle, item confirmation, and float wiring.

Everything that changes an order's state goes through the state machine guard.
Everything that moves money goes through the float service. Route handlers
call into here; they never touch the ledger or mutate status directly.
"""

import dataclasses
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core import roles
from app.core.config import settings
from app.core.enums import MarketStatus, OrderStatus, UserRole
from app.orders import fee_settings, fees
from app.platform_settings import service as platform
from app.orders.models import Order, OrderItem
from app.wallet import service as wallet_service
from app.orders import agent_profiles, assignment
from app.notifications import service as notif_service
from app.locations import delivery as delivery_area
from app.markets import hours as market_hours
from app.markets.models import Agent, Market
from app.orders.state_machine import IllegalTransition, assert_can_transition


async def _load(db: AsyncSession, order_id: uuid.UUID) -> Order:
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items))
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order


async def load_order_for_participant(
    db: AsyncSession, order_id: uuid.UUID, user_id: uuid.UUID
) -> Order:
    """Load an order, but only for the two people actually on it.

    Shared by anything scoped to "the customer or assigned agent of this
    order" rather than either role specifically - chat and the LiveKit call
    token endpoint both gate on this. An admin is deliberately NOT included:
    those surfaces are a private line between the two participants.
    """
    order = await _load(db, order_id)
    if user_id not in (order.customer_id, order.agent_id):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Not a participant on this order"
        )
    return order


async def load_order_for_viewer(
    db: AsyncSession, order_id: uuid.UUID, user, *, allow_agent: bool = True
) -> Order:
    """Load an order for someone allowed to READ it: an admin, the order's
    customer, or (unless allow_agent=False) its assigned agent. A merely
    *proposed* agent isn't assigned yet and gets nothing, same as the rest
    of the agent flow.

    Everyone else gets the same 404 as an order that doesn't exist, so an
    order ID seen in a link or a URL can't be used to read someone else's
    order - or even to confirm it exists.
    """
    order = await _load(db, order_id)
    if user.id == order.customer_id or await roles.has_active(db, user, UserRole.ADMIN):
        return order
    if allow_agent and order.agent_id is not None and user.id == order.agent_id:
        return order
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")


async def _transition(db: AsyncSession, order: Order, target: OrderStatus) -> None:
    try:
        assert_can_transition(order.status, target)
    except IllegalTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e))
    order.status = target
    await db.flush()


async def _estimates(
    db: AsyncSession,
    customer_id: uuid.UUID,
    items: list[dict],
    listed_items_total: Decimal,
    must_prepay: bool = False,
    cfg: fees.PricingConfig = fees.DEFAULT_PRICING,
) -> tuple[Decimal, Decimal, Decimal]:
    """(goods_estimate, estimated_value, deposit) for a list - shared by
    create_order and update_draft so an edited list is priced by exactly the
    same rules as a new one."""
    item_prices = [
        i["listed_price"] for i in items if i.get("listed_price") is not None
    ]
    priced_total = sum(item_prices, start=Decimal("0.00"))
    listed_items_total = priced_total + listed_items_total
    estimated_value = fees.estimate_order_value(listed_items_total, cfg=cfg)
    # A customer flagged must_prepay (a past non-payer) pays 100% up
    # front regardless of order size, until they complete a paid order. Read the
    # flag from their record so it can't be bypassed by the caller.
    from app.auth.models import User as _User
    cust = (
        await db.execute(select(_User).where(_User.id == customer_id))
    ).scalar_one_or_none()
    effective_prepay = must_prepay or bool(cust and cust.must_prepay)
    deposit = fees.required_deposit(
        listed_items_total, estimated_value, must_prepay=effective_prepay, cfg=cfg
    )
    return listed_items_total, estimated_value, deposit


async def create_order(
    db: AsyncSession,
    *,
    customer_id: uuid.UUID,
    market_id: uuid.UUID,
    items: list[dict],
    delivery_address: str | None = None,
    delivery_landmark: str | None = None,
    listed_items_total: Decimal = Decimal("0.00"),
    must_prepay: bool = False,
    dropoff_latitude: float | None = None,
    dropoff_longitude: float | None = None,
    voice_note_url: str | None = None,
    voice_note_seconds: int | None = None,
    list_photos: list[str] | None = None,
    recipient_name: str | None = None,
    recipient_phone: str | None = None,
) -> Order:
    """Create the order and work out whether a deposit is required.

    listed_items_total is what the CUSTOMER expects the items WITHOUT their
    own listed_price to cost — i.e. only the unstructured/budget remainder.
    It's ADDED to the sum of real per-item listed_price values, never
    overridden by them, so a single order can freely mix priced ("detailed")
    items and un-priced ("budget") items and still get a correct combined
    total. Pure detailed: every item is priced, so this stays 0.00. Pure
    budget: no item is priced, so this IS the whole goods total (unchanged
    behavior from before mixed lists existed). Either way this figure drives
    both the 30% deposit (a must_prepay customer's 100% deposit uses
    estimated_value, which adds delivery + fee) and the JIT spending cap (see jit.service.get_or_create_authorization,
    which sets cap = order.goods_estimate - goods only, since delivery/fee
    are never paid through the authorization).
    """
    # Orderable (pilot/live, not coming_soon) and open - before anything is
    # priced, saved, proposed to an agent or paid. (An unknown market_id has no hours to check; it's left
    # to behave as it always has.)
    market = (await db.execute(select(Market).where(Market.id == market_id))).scalar_one_or_none()
    if market is not None:
        if market.status is MarketStatus.COMING_SOON:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{market.name} is coming soon — not available yet.",
            )
        market_hours.ensure_open(market)

    if await platform.get(db, "orders_paused"):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            await platform.get(db, "orders_paused_message"),
        )
    cfg = await platform.pricing(db)
    if dropoff_latitude is not None and dropoff_longitude is not None:
        q = await delivery_area.quote(db, market, dropoff_latitude, dropoff_longitude)
        if not q["deliverable"]:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, q["reason"])
        # The order is priced, and keeps its price, for the distance it was placed with.
        cfg = dataclasses.replace(cfg, delivery_fee=q["delivery_fee"])
    listed_items_total, estimated_value, deposit = await _estimates(
        db, customer_id, items, listed_items_total, must_prepay, cfg
    )

    rider_fee, hub_fee = await fee_settings.resolve(db, market_id)
    order = Order(
        customer_id=customer_id,
        market_id=market_id,
        rider_fee=rider_fee,
        hub_fee=hub_fee,
        status=OrderStatus.DRAFT,
        delivery_address=delivery_address,
        delivery_landmark=delivery_landmark,
        recipient_name=recipient_name,
        recipient_phone=recipient_phone,
        voice_note_url=voice_note_url,
        voice_note_seconds=voice_note_seconds if voice_note_url else None,
        list_photos=list_photos or None,
        dropoff_latitude=dropoff_latitude,
        dropoff_longitude=dropoff_longitude,
        estimated_value=estimated_value,
        goods_estimate=listed_items_total,
        deposit_amount=deposit,
        pricing=cfg.to_snapshot(),
    )
    order.items = [
        OrderItem(
            description=i["description"],
            requested_note=i.get("requested_note"),
            listed_price=i.get("listed_price"),
            quantity=i.get("quantity"),
            preferred_stall_id=i.get("preferred_stall_id"),
        )
        for i in items
    ]
    db.add(order)
    await db.flush()
    await db.refresh(order, attribute_names=["items"])

    # --- Propose an available agent for this market (does NOT assign) ---
    # agent_id stays unset until the customer accepts - see accept_proposal.
    # The agent has no access to the order at all until that happens.
    agent = await assignment.find_available_agent(db, market_id)
    if agent is not None:
        order.proposed_agent_id = agent.user_id
        order.status = OrderStatus.PROPOSED
        await db.flush()
    # If none free, order stays DRAFT/unassigned; admin oversight surfaces it.

    return order


async def update_draft(
    db: AsyncSession,
    *,
    order_id: uuid.UUID,
    customer_id: uuid.UUID,
    items: list[dict],
    listed_items_total: Decimal = Decimal("0.00"),
    delivery_address: str | None = None,
) -> Order:
    """Replace a draft order's list. Only while DRAFT: no agent has been
    proposed or assigned and no deposit can have been taken, so nobody is
    relying on the current items. Estimates and deposit are recomputed with
    the same rules as create_order."""
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.DRAFT:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Only a draft list can be edited"
        )
    goods, estimated, deposit = await _estimates(
        db, customer_id, items, listed_items_total,
        cfg=fees.PricingConfig.from_snapshot(order.pricing),
    )
    order.goods_estimate = goods
    order.estimated_value = estimated
    order.deposit_amount = deposit
    if delivery_address is not None:
        order.delivery_address = delivery_address
    order.items = [
        OrderItem(
            description=i["description"],
            requested_note=i.get("requested_note"),
            listed_price=i.get("listed_price"),
            quantity=i.get("quantity"),
            preferred_stall_id=i.get("preferred_stall_id"),
        )
        for i in items
    ]
    await db.flush()
    await db.refresh(order, attribute_names=["items"])
    return order


async def delete_order(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID
) -> None:
    """Delete an order the customer placed but never got shopped.

    Only ever legal pre-shopping (draft, proposed, or agent_assigned) AND
    with no deposit collected. Status alone isn't a strong enough guard: a
    deposit can be paid on an agent_assigned order before shopping starts
    (see OrderDetail's deposit banner / payments.pay_deposit), so a
    pre-shopping order can still have real money attached to it. Once
    shopping starts (spending authorization opened) or a deposit is paid,
    this is no longer a harmless draft - it must go through the real
    cancel/refund paths instead. The assigned agent (if any) was never
    marked busy for a pre-shopping order - that only happens in
    start_shopping - so there's no availability flag to release here.
    """
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status not in (OrderStatus.DRAFT, OrderStatus.PROPOSED, OrderStatus.AGENT_ASSIGNED):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Can only delete an order before shopping has started",
        )
    if order.deposit_paid_at is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Cannot delete an order with a deposit already paid",
        )
    await db.delete(order)
    await db.flush()


async def cancel_order(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID
) -> Order:
    """Customer cancels before shopping starts - the real cancel/refund path
    delete_order's docstring points to for an order that already has a
    deposit on it. Same pre-shopping window as delete_order (draft,
    proposed, or agent_assigned only; once SHOPPING has opened a spending
    authorization the agent is committed and this is no longer available -
    a lapsed payment after that point is must_prepay/loss territory instead,
    see payments.service.expire_stale_orders).

    Unlike delete_order, a paid deposit does NOT block this - it's refunded
    to the wallet instead, mirroring finish_shopping's nothing-found refund
    exactly (same wallet_service.credit call, same "only refund a deposit
    that was ACTUALLY collected" guard). The order row is kept (status
    CANCELLED), not deleted, since real money already moved on it.
    """
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status not in (OrderStatus.DRAFT, OrderStatus.PROPOSED, OrderStatus.AGENT_ASSIGNED):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Can only cancel an order before shopping has started",
        )
    if order.deposit_amount > 0 and order.deposit_paid_at is not None:
        await wallet_service.credit(
            db,
            order.customer_id,
            order.deposit_amount,
            order_id=order.id,
            note="Deposit refund - order cancelled before shopping",
        )
    await _transition(db, order, OrderStatus.CANCELLED)
    return order


_ADMIN_CANCELLABLE = {
    OrderStatus.DRAFT, OrderStatus.PROPOSED, OrderStatus.AGENT_ASSIGNED,
    OrderStatus.SHOPPING, OrderStatus.AWAITING_PAYMENT, OrderStatus.PAID,
    OrderStatus.DROPPED_AT_HUB, OrderStatus.RECEIVED_BY_HUB,
    OrderStatus.READY_FOR_PICKUP, OrderStatus.PACKED, OrderStatus.OUT_FOR_DELIVERY,
}


async def admin_cancel_order(
    db: AsyncSession, *, order_id: uuid.UUID, refund_amount: Decimal, note: str
) -> Order:
    """Admin override: cancel from any state up to (not including) DELIVERED -
    a rider already out with the goods is past the point of a clean cancel -
    and refund a specific amount to the customer's wallet.

    Unlike the customer's own cancel_order (pre-shopping only, refunds
    exactly deposit_amount), this covers a stuck or disputed order at any
    later stage, and the refund figure is whatever the admin enters rather
    than assumed - see admin/service.py::admin_cancel_order for why.
    """
    order = await _load(db, order_id)
    if order.status not in _ADMIN_CANCELLABLE:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Can't cancel an order that's already {order.status.value}",
        )
    if refund_amount > 0:
        await wallet_service.credit(
            db, order.customer_id, refund_amount, order_id=order.id,
            note=f"Admin cancellation refund: {note}",
        )
    await _transition(db, order, OrderStatus.CANCELLED)
    return order


async def assign_agent(
    db: AsyncSession, *, order_id: uuid.UUID, agent_id: uuid.UUID
) -> Order:
    order = await _load(db, order_id)
    await _transition(db, order, OrderStatus.AGENT_ASSIGNED)
    order.agent_id = agent_id
    order.agent_assigned_at = datetime.now(timezone.utc)
    order.agent_wait_since = None
    await db.flush()
    await _notify_new_order(db, order)
    return order


async def _notify_new_order(db: AsyncSession, order: Order) -> None:
    """Tell the agent they have a new order to shop - the moment they gain access to it."""
    if order.agent_id is None:
        return
    market = (await db.execute(select(Market.name).where(Market.id == order.market_id))).scalar_one_or_none()
    where = f" at {market}" if market else ""
    await notif_service.send(
        db, user_id=order.agent_id, order_id=order.id, kind="order_assigned",
        message=f"You have a new order to shop{where}. Open it to get started.",
    )


async def release_order(
    db: AsyncSession, *, order_id: uuid.UUID, agent_id: uuid.UUID
) -> Order:
    """An agent releases an order before shopping starts, sending it back to
    the assignment pool - the agent-side analog of a customer deleting a
    draft. Only legal pre-shopping: once start_shopping has opened a spending
    authorization the agent is committed. Immediately retries proposing a
    new agent (same propose flow as order creation - the customer still gets
    to accept/see-another, this doesn't hard-reassign) so the order doesn't
    sit unassigned when another agent for the market is free; if none are,
    it just stays draft for admin oversight, same as an order created with
    no agent available.
    """
    order = await _load(db, order_id)
    if order.agent_id != agent_id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Not the assigned agent for this order"
        )
    if order.status is not OrderStatus.AGENT_ASSIGNED:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Can only release an order before shopping has started",
        )
    order.agent_id = None
    await _transition(db, order, OrderStatus.DRAFT)

    new_agent = await assignment.find_available_agent(db, order.market_id)
    if new_agent is not None:
        order.proposed_agent_id = new_agent.user_id
        await _transition(db, order, OrderStatus.PROPOSED)
    return order


async def accept_proposal(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID
) -> Order:
    """Customer accepts the currently proposed agent - the ONLY way an order
    moves from PROPOSED to AGENT_ASSIGNED (besides an admin's manual
    override). This is the moment the agent actually gains access to the
    order at all.

    The deposit gate: if this order requires a deposit, it must be paid
    BEFORE acceptance, not just before shopping starts (see start_shopping's
    own deposit check, kept as defense-in-depth). This means an agent is
    never assigned to - and never sees on their dashboard - an order the
    customer hasn't committed real money to yet, closing the window where an
    agent could be waiting on a customer who never pays. deposit payment
    itself has no status gate (see payments.service.pay_deposit_from_wallet),
    so it's always payable during PROPOSED, before this is ever called.
    """
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.PROPOSED or order.proposed_agent_id is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This order has no pending agent proposal"
        )
    if order.deposit_amount > 0 and order.deposit_paid_at is None:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            "Pay the deposit before accepting an agent",
        )
    order.agent_id = order.proposed_agent_id
    order.proposed_agent_id = None
    order.agent_assigned_at = datetime.now(timezone.utc)
    await _transition(db, order, OrderStatus.AGENT_ASSIGNED)
    await _notify_new_order(db, order)
    return order


async def see_another(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID
) -> dict:
    """Customer turns down the currently proposed agent and asks for a
    different one. Re-runs assignment excluding every agent already turned
    down for this order (including the one being rejected right now).

    Four outcomes:
      - "proposed": a genuinely different agent was found and is now proposed.
      - "only_option": nobody new, and exactly one agent (seen before) is
        still free - they stay proposed rather than leaving the customer
        with nothing.
      - "choose": nobody new, but several agents the customer already saw
        are still free - the app shows them to pick from (agent_choices,
        choose_agent).
      - "none": no agent is free at all - the order drops back to DRAFT.
        The customer can ask to be told when one is free (wait_for_agent)
        or cancel (the deposit goes back to their wallet).
    """
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.PROPOSED or order.proposed_agent_id is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This order has no pending agent proposal"
        )

    # rejected_agent_ids is a JSON column - stored as strings (UUID objects
    # aren't JSON-serializable), converted back to UUID for the SQL exclude.
    already_rejected = [uuid.UUID(x) for x in (order.rejected_agent_ids or [])]
    rejecting_now = already_rejected + [order.proposed_agent_id]

    next_agent = await assignment.find_available_agent(
        db, order.market_id, exclude_ids=rejecting_now
    )
    if next_agent is not None:
        order.rejected_agent_ids = [str(x) for x in rejecting_now]
        order.proposed_agent_id = next_agent.user_id
        await db.flush()
        return {"outcome": "proposed", "order": order}

    # Nobody new. Never leave the customer with nothing while someone they
    # already saw is still free: one left -> that agent stays proposed; two
    # or more -> they pick from them (agent_choices / choose_agent).
    still_free = await assignment.free_agents(db, order.market_id, only_ids=rejecting_now)
    if still_free:
        free_ids = [a.user_id for a in still_free]
        if order.proposed_agent_id not in free_ids:
            order.proposed_agent_id = free_ids[0]
        if len(still_free) > 1:
            order.rejected_agent_ids = [str(x) for x in rejecting_now]
        await db.flush()
        return {"outcome": "choose" if len(still_free) > 1 else "only_option", "order": order}

    order.proposed_agent_id = None
    order.rejected_agent_ids = [str(x) for x in rejecting_now]
    await _transition(db, order, OrderStatus.DRAFT)
    return {"outcome": "none", "order": order}


async def start_shopping(
    db: AsyncSession, *, order_id: uuid.UUID, agent_id: uuid.UUID
) -> Order:
    order = await _load(db, order_id)
    if order.agent_id != agent_id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Not the assigned agent for this order"
        )
    # When an owner requires it, only ID-verified agents may spend float.
    if await platform.get(db, "require_verified_agents"):
        agent_row = (await db.execute(select(Agent).where(Agent.user_id == agent_id))).scalar_one_or_none()
        if agent_row is None or agent_row.verified_at is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Your ID hasn't been verified yet. Qyka will verify you before your first shop.",
            )
    # THE DEPOSIT GATE: if this order required a deposit, it must be paid before
    # any company money is spent shopping. This is the fix for the leak where
    # the deposit was deducted from the bill but never actually collected.
    if order.deposit_amount > 0 and order.deposit_paid_at is None:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            "Deposit must be paid before shopping can start",
        )
    # The agent fee is time-based, so the clock starts here.
    order.shopping_started_at = datetime.now(timezone.utc)
    # Open the spending authorization (cap = goods estimate).
    from app.jit import service as jit_service
    await jit_service.get_or_create_authorization(db, order)
    await assignment.set_agent_availability(db, agent_id, available=False)
    await _transition(db, order, OrderStatus.SHOPPING)
    return order


async def finish_shopping(
    db: AsyncSession, *, order_id: uuid.UUID, agent_id: uuid.UUID
) -> Order:
    """Close shopping, compute fees, open the payment window."""
    order = await _load(db, order_id)
    if order.agent_id != agent_id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Not the assigned agent for this order"
        )

    # Purchase-photo policy: every successful vendor transfer needs a proof
    # photo before shopping can be marked done. The transfer itself was never
    # blocked on this (see jit.service.pay_vendor - photo_ref stays optional
    # there, so a slow/failed upload in a weak-signal market never holds up
    # real money moving); this is where it's actually enforced.
    from app.jit import service as jit_service
    missing = await jit_service.purchases_missing_photos(db, order_id=order.id)
    if missing:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Attach a purchase photo for {len(missing)} stall purchase(s) "
            "before finishing shopping.",
        )

    # Any item still waiting on the customer ("not here", unanswered) is left
    # out - never bought, never charged - and the customer is told.
    from app.orders import availability as _availability
    from app.orders import overage as _overage
    await _availability.leave_out_unanswered(db, order)
    _overage.resolve_unanswered(order)

    confirmed = [it for it in order.items if it.confirmed_price is not None]

    # --- Refund case B: nothing found in the whole market ---
    # The agent found none of the listed items. Any deposit is refunded in
    # full to the customer's wallet and the order is cancelled.
    if not confirmed:
        # Only refund a deposit that was ACTUALLY collected (deposit_paid_at set).
        # This closes the leak where an uncollected deposit could be "refunded"
        # as real money into the customer's wallet.
        if order.deposit_amount > 0 and order.deposit_paid_at is not None:
            await wallet_service.credit(
                db,
                order.customer_id,
                order.deposit_amount,
                order_id=order.id,
                note="Full refund - none of your items were available",
            )
        await assignment.set_agent_availability(db, agent_id, available=True)
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id,
            kind="order_cancelled",
            message="None of your items were available. Everything you paid is back in your wallet.",
        )
        await _transition(db, order, OrderStatus.CANCELLED)
        return order

    items_total = sum(
        (it.confirmed_price for it in confirmed), start=Decimal("0.00")
    )

    # Agent fee is time-based: measure from when shopping actually started.
    shopping_seconds = 0.0
    if order.shopping_started_at is not None:
        started = order.shopping_started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        shopping_seconds = (
            datetime.now(timezone.utc) - started
        ).total_seconds()

    # EMTL: ₦50 per confirmed item transfer >= ₦10,000. Once the JIT transfer
    # layer is live these come from actual vendor_transfers; for now they're
    # derived from confirmed item prices, which is the same set of payments.
    cfg = fees.PricingConfig.from_snapshot(order.pricing)
    emtl_total = sum(
        (fees.emtl_for_transfer(it.confirmed_price, cfg) for it in confirmed),
        start=Decimal("0.00"),
    )
    breakdown = fees.calculate_fees(
        items_total,
        shopping_seconds,
        emtl_total=emtl_total,
        transfer_fees_total=order.transfer_fees_total,
        delivery_fee=order.delivery_fee if order.delivery_fee else None,
        cfg=cfg,
    )
    order.items_total = breakdown["items_total"]
    order.combined_fee = breakdown["combined_fee"]
    order.company_share = breakdown["company_share"]
    order.agent_share = breakdown["agent_share"]
    order.delivery_fee = breakdown["delivery_fee"]
    order.emtl_total = breakdown["emtl_total"]
    order.grand_total = breakdown["grand_total"]

    # --- The change: the real bill came in below what was paid up front ---
    # Orders pay their whole estimate up front (fees.required_deposit), so this
    # is the usual case: bargaining, cheaper prices or items not found. The
    # difference goes straight back to the customer's wallet.
    collected_deposit = (
        order.deposit_amount if order.deposit_paid_at is not None else Decimal("0.00")
    )
    refunded = Decimal("0.00")
    if collected_deposit > order.grand_total:
        refunded = collected_deposit - order.grand_total
        await wallet_service.credit(
            db,
            order.customer_id,
            refunded,
            order_id=order.id,
            note="Change from your order - the final bill came in below what you paid",
        )
        order.deposit_amount = order.grand_total

    await assignment.set_agent_availability(db, agent_id, available=True)

    # --- Already covered: no second payment, straight on to delivery ---
    if order.deposit_paid_at is not None and order.deposit_amount >= order.grand_total:
        await _transition(db, order, OrderStatus.AWAITING_PAYMENT)
        await _transition(db, order, OrderStatus.PAID)
        order.paid_at = datetime.now(timezone.utc)
        from app.auth.models import User as _User
        cust = (await db.execute(select(_User).where(_User.id == order.customer_id))).scalar_one_or_none()
        if cust is not None and cust.must_prepay:
            cust.must_prepay = False
        change = f" N{refunded} you didn't spend is back in your wallet." if refunded > 0 else ""
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id,
            kind="shopping_done",
            message=f"Shopping done. Your final bill is N{order.grand_total}.{change} "
                    f"Your order is on its way to the hub.",
        )
        return order

    # --- The real bill came in higher (an approved price rise, an added item) ---
    order.payment_window_expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=await platform.get(db, "payment_window_minutes")
    )
    collected = order.deposit_amount if order.deposit_paid_at is not None else Decimal("0.00")
    amount_due = order.grand_total - collected
    await notif_service.send(
        db, user_id=order.customer_id, order_id=order.id,
        kind="payment_due",
        message=f"Shopping done. Your final bill is N{order.grand_total}, "
                f"N{amount_due} more than you paid. Pay the difference to start delivery.",
    )
    await _transition(db, order, OrderStatus.AWAITING_PAYMENT)
    return order


async def add_item(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID, item: dict
) -> OrderItem:
    """Customer adds a new item to an order that's actively being shopped.

    Additions ONLY - there is deliberately no companion "remove" or "reduce"
    on this same path. The customer explicitly asked for that split: an
    agent may already be en route or bargaining, so pulling an item back out
    isn't offered here at all (existing items are still droppable through
    the normal unavailable-item flow if the AGENT can't find them, but the
    customer can't retract one they already committed to). Only legal while
    SHOPPING - before that the customer can just edit their draft list
    directly (no fee, no endpoint needed); after, the agent isn't buying
    anything else for this order.

    Costs a flat ADD_ITEM_FEE (fees.py), charged immediately from the
    customer's wallet - a platform fee, not goods money, so it's kept OUT of
    the spending authorization the same way delivery/combined_fee already
    are (see jit.get_or_create_authorization's own comment). The
    authorization's cap is separately raised by the new item's own
    listed_price, in the same call an agent-requested overage uses, so the
    agent actually has room to buy it.
    """
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.SHOPPING:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Can only add an item while your agent is actively shopping",
        )

    try:
        await wallet_service.debit(
            db, customer_id, fees.PricingConfig.from_snapshot(order.pricing).add_item_fee, order_id=order.id,
            note="Mid-order add-item fee",
        )
    except ValueError:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            "Insufficient wallet balance to add an item - top up your wallet",
        )

    new_item = OrderItem(
        order_id=order.id,
        description=item["description"],
        requested_note=item.get("requested_note"),
        listed_price=item["listed_price"],
        quantity=item.get("quantity"),
        preferred_stall_id=item.get("preferred_stall_id"),
    )
    db.add(new_item)
    await db.flush()

    from app.jit import service as jit_service
    await jit_service.raise_authorization(db, order.id, item["listed_price"])

    await notif_service.send(
        db, user_id=order.agent_id, order_id=order.id,
        kind="item_added",
        message=f"The customer added a new item to the list: {new_item.description}.",
    )

    return new_item


async def get_order(db: AsyncSession, order_id: uuid.UUID) -> Order:
    return await _load(db, order_id)


async def get_assigned_agent(
    db: AsyncSession, order_id: uuid.UUID, customer_id: uuid.UUID
) -> dict | None:
    """The profile of the agent actually assigned to this order (accepted,
    not merely proposed), for the order's own customer only. Same profile as
    before accepting (agent_profiles), still with no phone number. None until
    one is assigned."""
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.agent_id is None:
        return None
    return await agent_profiles.profile(db, order.agent_id)


async def get_proposed_agent(db: AsyncSession, order_id: uuid.UUID) -> dict | None:
    """The proposed agent's profile (agent_profiles: ratings, orders done,
    reviews - no phone number), so the customer can see who they're being
    asked to accept. None when there is no pending proposal."""
    order = await _load(db, order_id)
    if order.status is not OrderStatus.PROPOSED or order.proposed_agent_id is None:
        return None
    return await agent_profiles.profile(db, order.proposed_agent_id)


async def agent_choices(db: AsyncSession, order_id: uuid.UUID) -> list[dict]:
    """Every agent free in the order's market right now, best rated first,
    for the "pick an agent" list once "see another" has run out of new ones."""
    order = await _load(db, order_id)
    if order.status is not OrderStatus.PROPOSED:
        return []
    free = await assignment.free_agents(db, order.market_id)
    found = await agent_profiles.profiles(db, [a.user_id for a in free])
    return sorted(found, key=lambda p: (-(p["rating"] or 0), -p["orders_completed"]))


async def choose_agent(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID, agent_id: uuid.UUID
) -> Order:
    """Customer picks a specific free agent from agent_choices and accepts
    them in one step (same deposit gate and notification as accept_proposal)."""
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.PROPOSED:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order isn't choosing an agent")
    free = await assignment.free_agents(db, order.market_id, only_ids=[agent_id])
    if not free:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "That agent isn't free any more. Pick another."
        )
    order.proposed_agent_id = agent_id
    await db.flush()
    return await accept_proposal(db, order_id=order_id, customer_id=customer_id)


async def wait_for_agent(
    db: AsyncSession, *, order_id: uuid.UUID, customer_id: uuid.UUID
) -> Order:
    """Nobody was free: the customer asks to be told when an agent is.
    match_waiting_orders then proposes the next free agent and notifies them.
    If someone is already free again, they're proposed straight away."""
    order = await _load(db, order_id)
    if order.customer_id != customer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your order")
    if order.status is not OrderStatus.DRAFT:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order isn't waiting for an agent")
    agent = await assignment.find_available_agent(db, order.market_id)
    if agent is not None:
        order.proposed_agent_id = agent.user_id
        order.rejected_agent_ids = []
        order.agent_wait_since = None
        await _transition(db, order, OrderStatus.PROPOSED)
        return order
    if order.agent_wait_since is None:
        order.agent_wait_since = datetime.now(timezone.utc)
    await db.flush()
    return order


async def match_waiting_orders(db: AsyncSession) -> int:
    """Background job: for each order whose customer is waiting for an agent,
    propose the next free agent in that market and tell the customer.
    Oldest wait first; each agent is offered to one waiting order per run.
    Idempotent: an order stops waiting the moment it is matched."""
    waiting = (await db.execute(
        select(Order)
        .where(Order.status == OrderStatus.DRAFT, Order.agent_wait_since.is_not(None))
        .order_by(Order.agent_wait_since)
        .limit(100)
    )).scalars().all()
    offered: set[uuid.UUID] = set()
    matched = 0
    for order in waiting:
        agent = await assignment.find_available_agent(db, order.market_id, exclude_ids=list(offered))
        if agent is None:
            continue
        offered.add(agent.user_id)
        order.proposed_agent_id = agent.user_id
        order.rejected_agent_ids = []
        order.agent_wait_since = None
        await _transition(db, order, OrderStatus.PROPOSED)
        market = await db.get(Market, order.market_id)
        where = f" at {market.name}" if market and market.name else ""
        await notif_service.send(
            db, user_id=order.customer_id, order_id=order.id, kind="agent_found",
            message=f"Good news: an agent{where} is free now. Open your order to see them and accept.",
        )
        matched += 1
    return matched


async def list_orders_for_agent(db: AsyncSession, agent_id: uuid.UUID) -> list[Order]:
    result = await db.execute(
        select(Order)
        .where(Order.agent_id == agent_id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    )
    return list(result.scalars().all())


async def list_orders_for_customer(
    db: AsyncSession, *, customer_id: uuid.UUID
) -> list[Order]:
    result = await db.execute(
        select(Order)
        .where(Order.customer_id == customer_id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    )
    return list(result.scalars().all())


async def get_bargained_list(db: AsyncSession, order_id: uuid.UUID) -> dict:
    """The customer-facing view after bargaining: real prices, real total.

    amount_due subtracts any deposit already paid, so the customer sees
    exactly what's left to pay.
    """
    order = await _load(db, order_id)
    items = [
        {
            "description": it.description,
            "requested_note": it.requested_note,
            "price_paid": it.confirmed_price,
            "found": it.confirmed_price is not None,
        }
        for it in order.items
    ]
    collected = order.deposit_amount if order.deposit_paid_at is not None else Decimal("0.00")
    amount_due = order.grand_total - collected
    if amount_due < 0:
        amount_due = Decimal("0.00")
    return {
        "order_id": order.id,
        "status": order.status,
        "items": items,
        "items_total": order.items_total,
        "combined_fee": order.combined_fee,
        "delivery_fee": order.delivery_fee,
        "emtl_total": order.emtl_total,
        "transfer_fees_total": order.transfer_fees_total,
        "grand_total": order.grand_total,
        "deposit_paid": order.deposit_amount,
        "amount_due": amount_due,
    }


async def write_up_voice_list(
    db: AsyncSession, *, order_id: uuid.UUID, agent_id: uuid.UUID, items: list[dict]
) -> Order:
    """The agent turns the customer's voice note, or photos of their handwritten list, into list items, so
    each can be bought, paid for and photographed like a typed list.

    A spoken or photographed list arrives as one budget item, and paying a stall ticks
    items off one by one, so it has to be written up before anything is bought. Only the order's own
    agent can do it, only for an order that has a voice note or list photos, only while nothing has been bought yet,
    and only while the agent is assigned or shopping. The new items carry no price: they all share the
    customer's budget, so the estimate, the deposit and the spending limit stay exactly as they were.
    The customer sees the written-up list on their order, next to their voice note."""
    order = await _load(db, order_id)
    if order.agent_id != agent_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This isn't your order")
    if not order.voice_note_url and not order.list_photos:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order has a written list already")
    if order.status not in (OrderStatus.AGENT_ASSIGNED, OrderStatus.SHOPPING):
        raise HTTPException(status.HTTP_409_CONFLICT, "The list can only be written up before paying")
    if any(i.confirmed_price is not None for i in order.items):
        raise HTTPException(status.HTTP_409_CONFLICT, "Something on this list is already bought")
    order.items = [
        OrderItem(
            description=i["description"].strip(),
            quantity=i.get("quantity"),
            requested_note=(i.get("requested_note") or "").strip() or None,
            listed_price=None,
        )
        for i in items
    ]
    await db.flush()
    await db.refresh(order, attribute_names=["items"])
    return order
