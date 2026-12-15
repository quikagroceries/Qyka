"""JIT service — the authorization + vendor-transfer engine.

This replaces "agent types a price." The agent REQUESTS a payment to a vendor
account; the system validates it against the order's spending authorization and
the safety caps, executes the transfer on the rail, and records it. The item's
confirmed price BECOMES the transferred amount — price and payment are one fact.

Kills structurally:
  - agent absconds with cash (no cash; money goes company -> vendor only)
  - price over-reporting (the price IS the transfer)
  - change skimming (exact amounts)

Idempotency: each attempt has a unique reference. On an unknown/failed result
the agent may retry; the service verifies with the rail before resending, so a
vendor is never double-paid.
"""

import uuid
from datetime import datetime, timezone
from decimal import Decimal

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.enums import LedgerDirection, OrderStatus, TransactionStatus
from app.float import service as float_service
from app.jit import photos
from app.jit.models import Seller, SpendingAuthorization, StallStatus, VendorAccount, VendorTransfer
from app.notifications import service as notif_service
from app.orders import fees
from app.platform_settings import service as platform
from app.orders.models import Order
from app.payments import transfers


async def list_purchases(
    db: AsyncSession, *, order_id: uuid.UUID
) -> list[VendorTransfer]:
    """Successful vendor transfers for an order - the receipts, including
    each stall's purchase photo (photo_ref). Proof of goods bought, for the
    order's customer or assigned agent to review."""
    result = await db.execute(
        select(VendorTransfer)
        .where(
            VendorTransfer.order_id == order_id,
            VendorTransfer.status == TransactionStatus.SUCCESS,
        )
        .order_by(VendorTransfer.created_at.asc())
    )
    return list(result.scalars().all())


async def purchases_missing_photos(
    db: AsyncSession, *, order_id: uuid.UUID
) -> list[VendorTransfer]:
    """Successful transfers with no proof-of-purchase photo attached yet.

    Backs the "required" half of the purchase-photo policy: the transfer
    itself is never blocked on a photo (see pay_vendor - photo_ref stays
    optional there, since a slow/failed upload in a weak-signal market must
    never hold up real money moving), but finish_shopping refuses to close
    out the order while any successful purchase is still missing one - the
    money moves immediately, the accountability catches up before the order
    can be considered done.
    """
    purchases = await list_purchases(db, order_id=order_id)
    return [t for t in purchases if not t.photo_ref]


async def attach_photo(
    db: AsyncSession,
    *,
    order: Order,
    agent_id: uuid.UUID,
    transfer_id: uuid.UUID,
    photo_ref: str,
    photo_location: dict | None = None,
) -> VendorTransfer:
    """Agent attaches (or replaces) a purchase photo on an already-completed
    transfer - the deferred half of the "required" photo policy. Never
    blocks anything by itself; finish_shopping is what actually enforces
    every purchase has one before the order can close out.
    """
    if order.agent_id != agent_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not the assigned agent")
    result = await db.execute(
        select(VendorTransfer).where(
            VendorTransfer.id == transfer_id,
            VendorTransfer.order_id == order.id,
        )
    )
    transfer = result.scalar_one_or_none()
    if transfer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Purchase not found on this order")
    await photos.check_receipt(db, order=order, photo_ref=photo_ref, transfer_id=transfer.id)
    transfer.photo_ref = photo_ref
    await db.flush()
    await photos.record(db, transfer=transfer, order=order, agent_id=agent_id, loc=photo_location)
    return transfer


async def get_or_create_authorization(
    db: AsyncSession, order: Order
) -> SpendingAuthorization:
    result = await db.execute(
        select(SpendingAuthorization).where(
            SpendingAuthorization.order_id == order.id
        )
    )
    auth = result.scalar_one_or_none()
    if auth is None:
        # Cap starts at the customer's GOODS estimate only - never
        # order.estimated_value, which also includes delivery + the combined
        # fee. Neither is ever paid through this authorization (delivery is
        # billed separately, the fee is deducted from the bill, not spent at
        # a vendor), so including them here would let an agent overspend
        # real goods money by roughly a delivery-quote's worth.
        auth = SpendingAuthorization(
            order_id=order.id,
            cap=order.goods_estimate,
            spent=Decimal("0.00"),
        )
        db.add(auth)
        await db.flush()
    return auth


async def raise_authorization(
    db: AsyncSession, order_id: uuid.UUID, extra: Decimal
) -> SpendingAuthorization:
    """Raise the cap by a customer-approved amount (overage or added item).

    Called only after the customer has explicitly approved. Never automatic.
    """
    result = await db.execute(
        select(SpendingAuthorization).where(
            SpendingAuthorization.order_id == order_id
        )
    )
    auth = result.scalar_one()
    auth.cap = auth.cap + extra
    await db.flush()
    return auth


async def lookup_account_name(account_number: str, bank_code: str) -> str:
    """Whose account this is, from the bank (Paystack), so the agent can see
    the name before any money moves. 400 with a plain message when the number
    is malformed or the bank can't find it. Outside production the rail hands
    back a placeholder ("TEST ACCOUNT 1234")."""
    if not (account_number.isdigit() and len(account_number) == 10):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "An account number has 10 digits")
    if not bank_code.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose the stall owner's bank")
    try:
        found = await transfers.resolve_account(account_number=account_number, bank_code=bank_code)
    except httpx.HTTPError:
        found = {}
    name = (found.get("account_name") or "").strip()
    if not name:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "We couldn't find that account. Check the number and the bank.",
        )
    return name


async def _register_account_use(
    db: AsyncSession, account_number: str, bank_code: str, account_name: str | None = None
) -> VendorAccount:
    result = await db.execute(
        select(VendorAccount).where(VendorAccount.account_number == account_number)
    )
    acct = result.scalar_one_or_none()
    if acct is None:
        acct = VendorAccount(
            account_number=account_number, bank_code=bank_code,
            account_name=account_name, times_used=1,
        )
        db.add(acct)
    else:
        acct.times_used += 1
        if account_name:
            acct.account_name = account_name
    await db.flush()
    return acct


async def payable_stall(db: AsyncSession, *, seller_id: uuid.UUID, market_id: uuid.UUID) -> Seller:
    """The stall, if it can be paid now: in this order's market, confirmed by the Hub shopkeeper (or an
    admin), and with a payout account kept on it. Otherwise a 409 that tells the agent what to do."""
    stall = (await db.execute(select(Seller).where(Seller.id == seller_id))).scalar_one_or_none()
    if stall is None or stall.market_id != market_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That stall isn't registered in this order's market")
    if stall.status == StallStatus.PENDING:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{stall.name} is waiting for the hub to confirm it. You can pay it once it's confirmed.",
        )
    if stall.status == StallStatus.REJECTED:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{stall.name} was turned down" + (f": {stall.decision_note}" if stall.decision_note else "")
            + ". It can't be paid.",
        )
    if not (stall.account_number and stall.bank_code):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{stall.name} has no payout account on record. Register the stall again with the owner's account.",
        )
    return stall


async def _daily_outbound(db: AsyncSession) -> Decimal:
    """Sum of successful vendor transfers today, for the daily cap check."""
    start = datetime.now(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    result = await db.execute(
        select(VendorTransfer).where(
            VendorTransfer.status == TransactionStatus.SUCCESS,
            VendorTransfer.created_at >= start,
        )
    )
    return sum(
        (t.amount for t in result.scalars().all()), start=Decimal("0.00")
    )


async def pay_vendor(
    db: AsyncSession,
    *,
    order: Order,
    agent_id: uuid.UUID,
    seller_id: uuid.UUID,
    items: list[dict],
    photo_ref: str | None = None,
    photo_location: dict | None = None,
) -> VendorTransfer:
    """The core JIT operation: authorize, transfer, record, debit the pool.

    The money goes to the account kept on the stall (`seller_id`), never to one typed in for this payment,
    and only once the market's Hub shopkeeper has confirmed the stall: that is what stops an agent paying a
    friend. See payable_stall.

    `items` is `[{"item_id": ..., "price": ...}, ...]` - the order items this
    one transfer covers (a stall purchase can cover several) together with
    what the agent actually paid for EACH one. The transfer amount is always
    the sum of these - there is no separate free-typed total, so the money
    that moves and the prices recorded can never disagree. Each item's own
    confirmed_price is set from its own entry, never an even split of the
    transfer total.
    """
    if order.agent_id != agent_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not the assigned agent")
    if order.status is not OrderStatus.SHOPPING:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Can only pay vendors while shopping"
        )
    stall = await payable_stall(db, seller_id=seller_id, market_id=order.market_id)
    if photo_ref:
        # Before any money moves: a refused photo means nothing was paid.
        await photos.check_receipt(db, order=order, photo_ref=photo_ref)
    account_number, bank_code = stall.account_number, stall.bank_code
    item_by_id = {it.id: it for it in order.items}
    for entry in items:
        if entry["item_id"] not in item_by_id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"Item {entry['item_id']} is not on this order",
            )
        it = item_by_id[entry["item_id"]]
        if it.availability == "dropped":
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"'{it.description}' was left out - don't buy it",
            )
        if it.availability == "unavailable":
            # Paying means it was found after all: it's no longer waiting on the customer.
            it.availability = "pending"
            it.unavailable_at = None
            it.unavailable_note = None
    amount = sum((entry["price"] for entry in items), start=Decimal("0.00"))
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Amount must be positive")

    # --- Whose account is this? Checked again here (it was checked when the stall
    # was registered), so money never goes to a number the bank can't put a name to. ---
    account_name = await lookup_account_name(account_number, bank_code)

    # --- Safety cap: no single transfer above the ceiling ---
    max_transfer = await platform.get(db, "max_transfer_naira")
    if amount > Decimal(max_transfer):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Transfer exceeds the per-transfer cap of N{max_transfer}",
        )

    # --- Authorization: spent + this must fit under the order's cap ---
    auth = await get_or_create_authorization(db, order)
    if auth.spent + amount > auth.cap:
        overage = (auth.spent + amount) - auth.cap
        await notif_service.send(
            db,
            user_id=order.customer_id,
            order_id=order.id,
            kind="overage_approval",
            message=(
                f"Your agent needs to spend N{amount} at a stall, which is over "
                f"your approved limit. Approve an increase of N{overage} to continue?"
            ),
        )
        # flush() alone is NOT enough here: get_db rolls back the session on
        # ANY exception leaving the request, including this deliberate 402 -
        # and rollback undoes flushed-but-uncommitted work right along with
        # it. Only a real commit survives past the raise below.
        await db.commit()
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            "Amount exceeds the order's approved spending cap - customer must "
            "approve the increase first",
        )

    # --- Safety cap: daily outbound ceiling ---
    if await _daily_outbound(db) + amount > Decimal(await platform.get(db, "max_daily_transfers_naira")):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Daily transfer ceiling reached",
        )

    # --- Float pool must actually have the money ---
    pool = await float_service.get_pool_balance(db, order.market_id)
    emtl = fees.emtl_for_transfer(amount, fees.PricingConfig.from_snapshot(order.pricing))
    if pool < amount + emtl:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED, "Float pool has insufficient funds"
        )

    await _register_account_use(db, account_number, bank_code, account_name)

    reference = f"vt_{order.id.hex[:8]}_{uuid.uuid4().hex[:10]}"
    transfer = VendorTransfer(
        order_id=order.id,
        seller_id=seller_id,
        account_number=account_number,
        bank_code=bank_code,
        account_name=account_name,
        amount=amount,
        emtl=emtl,
        reference=reference,
        status=TransactionStatus.PENDING,
        photo_ref=photo_ref,
    )
    db.add(transfer)
    await db.flush()

    # --- Execute on the rail ---
    try:
        result = await transfers.send_transfer(
            account_number=account_number, bank_code=bank_code,
            amount_naira=amount, reference=reference,
        )
    except Exception:
        transfer.status = TransactionStatus.FAILED
        # A flush() alone is not enough here: get_db rolls back the session on
        # ANY exception leaving the request, including the deliberate 502
        # below - and rollback undoes flushed-but-uncommitted work right along
        # with it (same gotcha as the spending-cap 402 above). Only a commit
        # makes the FAILED row - and the admin visibility/retry it enables -
        # survive past this raise.
        await db.commit()
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Transfer failed - money did not leave. You can retry.",
        )

    transfer.status = TransactionStatus.SUCCESS
    rail_fee = result.get("fee")
    if rail_fee is not None:
        transfer.fee = Decimal(str(rail_fee)) / 100  # kobo -> naira

    # --- Debit the pool: goods, fee, and stamp duty as separate lines ---
    await float_service.record_movement(
        db, direction=LedgerDirection.DEBIT, amount=amount, order_id=order.id,
        market_id=order.market_id, note=f"Vendor payment {reference}",
    )
    if transfer.fee > 0:
        await float_service.record_movement(
            db, direction=LedgerDirection.DEBIT, amount=transfer.fee,
            order_id=order.id, market_id=order.market_id, note=f"Transfer fee {reference}",
        )
    if emtl > 0:
        await float_service.record_movement(
            db, direction=LedgerDirection.DEBIT, amount=emtl,
            order_id=order.id, market_id=order.market_id, note=f"EMTL stamp duty {reference}",
        )

    # --- Update the authorization and the covered items ---
    auth.spent = auth.spent + amount
    # Each item's confirmed price is exactly what the agent typed for IT -
    # never an even split of the transfer total (see the docstring above).
    for entry in items:
        it = item_by_id[entry["item_id"]]
        it.confirmed_price = entry["price"]
        it.confirmed_at = datetime.now(timezone.utc)
        it.vendor_transfer_id = transfer.id
    # Track the order's running pass-through totals.
    order.emtl_total = order.emtl_total + emtl
    order.transfer_fees_total = order.transfer_fees_total + transfer.fee
    await db.flush()
    if photo_ref:
        # Where the photo was taken: recorded and flagged to admins if need be, never undoing the payment.
        await photos.record(db, transfer=transfer, order=order, agent_id=agent_id, loc=photo_location)
    return transfer
