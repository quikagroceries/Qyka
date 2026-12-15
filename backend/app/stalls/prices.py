"""Stall price lists, and searching a market for who sells what.

Vendors keep their own prices on the website (/vendor), signed in by an SMS code to the phone number on their stall:
that number is how a stall is theirs. Agents and the market's Hub can keep them too, for vendors who won't. Each
line is free text (no product catalogue: see orders.models.OrderItem.description), so search matches words.

Beside the vendor's prices sits what Qyka agents actually paid at the stall (from the payments, can't be edited):
that's what keeps a price list honest, and it's searchable too, so a stall agents keep buying from is found even
if its vendor never typed a price.
"""

import re
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.enums import TransactionStatus
from app.core.phone import normalize_phone
from app.hubs.models import Hub
from app.jit.models import Seller, StallPrice, StallStatus, VendorTransfer
from app.markets.models import Market
from app.orders.models import OrderItem

VENDOR, AGENT, HUB = "vendor", "agent", "hub"
# How far back agents' purchases count as "last bought here".
PAID_WINDOW = timedelta(days=90)
MAX_LINES = 200
MAX_RESULTS = 20


def _line(p: StallPrice) -> dict:
    return {"id": p.id, "item": p.item, "unit": p.unit, "price": p.price, "source": p.source, "updated_at": p.updated_at}


async def _lines(db: AsyncSession, stall_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[dict]]:
    out: dict[uuid.UUID, list[dict]] = {i: [] for i in stall_ids}
    if not stall_ids:
        return out
    rows = (await db.execute(
        select(StallPrice).where(StallPrice.seller_id.in_(stall_ids)).order_by(StallPrice.item)
    )).scalars().all()
    for p in rows:
        out[p.seller_id].append(_line(p))
    return out


async def _last_paid(db: AsyncSession, stall_ids: list[uuid.UUID], words: list[str] | None = None) -> dict[uuid.UUID, list[dict]]:
    """What agents actually paid at each stall lately (newest first, one per item description)."""
    out: dict[uuid.UUID, list[dict]] = {i: [] for i in stall_ids}
    if not stall_ids:
        return out
    q = (
        select(VendorTransfer.seller_id, OrderItem.description, OrderItem.confirmed_price, OrderItem.confirmed_at)
        .join(VendorTransfer, VendorTransfer.id == OrderItem.vendor_transfer_id)
        .where(
            VendorTransfer.seller_id.in_(stall_ids),
            VendorTransfer.status == TransactionStatus.SUCCESS,
            OrderItem.confirmed_price.is_not(None),
            OrderItem.confirmed_at >= datetime.now(timezone.utc) - PAID_WINDOW,
        )
        .order_by(OrderItem.confirmed_at.desc())
    )
    if words:
        q = q.where(or_(*(OrderItem.description.ilike(f"%{w}%") for w in words)))
    seen: set[tuple] = set()
    for seller_id, description, price, paid_at in (await db.execute(q)).all():
        key = (seller_id, description.strip().lower())
        if key in seen or len(out[seller_id]) >= 10:
            continue
        seen.add(key)
        out[seller_id].append({"description": description, "price": price, "paid_at": paid_at})
    return out


# --- Vendors: their own stalls, by the phone number on the stall ---------------------------------


async def my_stalls(db: AsyncSession, *, user: User) -> list[dict]:
    """The signed-in person's stalls: the ones registered with their (verified) phone number."""
    if not user.phone:
        return []
    stalls = (await db.execute(
        select(Seller).where(Seller.phone == normalize_phone(user.phone)).order_by(Seller.name)
    )).scalars().all()
    ids = [v.id for v in stalls]
    markets = {
        m.id: m.name for m in (await db.execute(select(Market).where(Market.id.in_({v.market_id for v in stalls})))).scalars().all()
    } if stalls else {}
    lines, paid = await _lines(db, ids), await _last_paid(db, ids)
    return [
        {"id": v.id, "name": v.name, "stall_description": v.stall_description, "market_name": markets.get(v.market_id),
         "status": v.status, "decision_note": v.decision_note, "prices": lines[v.id], "last_paid": paid[v.id]}
        for v in stalls
    ]


async def _stall_for(db: AsyncSession, *, user: User, stall_id: uuid.UUID, as_: str) -> Seller:
    """The stall, if this person may keep its prices: its vendor (by phone), an agent in its market, or its market's
    Hub shopkeeper."""
    stall = (await db.execute(select(Seller).where(Seller.id == stall_id))).scalar_one_or_none()
    if stall is not None and stall.status != StallStatus.REJECTED:
        if as_ == VENDOR and user.phone and stall.phone == normalize_phone(user.phone):
            return stall
        if as_ == HUB:
            hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
            if hub is not None and hub.market_id == stall.market_id:
                return stall
        if as_ == AGENT:
            from app.markets.models import Agent

            agent = (await db.execute(select(Agent).where(Agent.user_id == user.id))).scalar_one_or_none()
            if agent is not None and agent.assigned_market_id == stall.market_id:
                return stall
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Stall not found")


def _clean(item: str | None, unit: str | None) -> tuple[str | None, str | None]:
    item = re.sub(r"\s+", " ", item).strip() if item is not None else None
    unit = (re.sub(r"\s+", " ", unit).strip() or None) if unit is not None else None
    if item is not None and not item:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say what you sell")
    return item, unit


async def add_price(db: AsyncSession, *, user: User, stall_id: uuid.UUID, as_: str, item: str, unit: str | None, price: Decimal) -> dict:
    stall = await _stall_for(db, user=user, stall_id=stall_id, as_=as_)
    item, unit = _clean(item, unit)
    count = len((await db.execute(select(StallPrice.id).where(StallPrice.seller_id == stall.id))).all())
    if count >= MAX_LINES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"A price list can have up to {MAX_LINES} lines")
    line = StallPrice(seller_id=stall.id, item=item, unit=unit, price=price, source=as_, updated_by=user.id,
                      updated_at=datetime.now(timezone.utc))
    db.add(line)
    await db.flush()
    return _line(line)


async def update_price(
    db: AsyncSession, *, user: User, stall_id: uuid.UUID, price_id: uuid.UUID, as_: str,
    item: str | None, unit: str | None, price: Decimal | None, unit_sent: bool,
) -> dict:
    stall = await _stall_for(db, user=user, stall_id=stall_id, as_=as_)
    line = (await db.execute(
        select(StallPrice).where(StallPrice.id == price_id, StallPrice.seller_id == stall.id)
    )).scalar_one_or_none()
    if line is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That price isn't on this stall's list")
    item, unit = _clean(item, unit)
    if item is not None:
        line.item = item
    if unit_sent:
        line.unit = unit
    if price is not None:
        line.price = price
    line.source, line.updated_by, line.updated_at = as_, user.id, datetime.now(timezone.utc)
    await db.flush()
    return _line(line)


async def remove_price(db: AsyncSession, *, user: User, stall_id: uuid.UUID, price_id: uuid.UUID, as_: str) -> None:
    stall = await _stall_for(db, user=user, stall_id=stall_id, as_=as_)
    line = (await db.execute(
        select(StallPrice).where(StallPrice.id == price_id, StallPrice.seller_id == stall.id)
    )).scalar_one_or_none()
    if line is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That price isn't on this stall's list")
    await db.delete(line)
    await db.flush()


# --- Agents: search the market for who sells what ------------------------------------------------


def _ts(dt: datetime | None) -> float:
    """Seconds since 1970, whether or not the database kept the timezone (SQLite doesn't)."""
    if dt is None:
        return 0.0
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp()


def words_of(q: str) -> list[str]:
    """The words worth matching ("2 baskets of tomatoes" -> ["baskets", "tomatoes"]): 3+ letters, at most 6."""
    return [w for w in re.findall(r"[^\W\d_]{3,}", q.lower())][:6]


async def search(db: AsyncSession, *, market_id: uuid.UUID, q: str) -> list[dict]:
    """Confirmed stalls in the market that sell what's asked for: by their price list, or by what agents have bought
    there lately. Best matches first (more of the words, then the freshest price)."""
    words = words_of(q)
    if not words:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Type what you're looking for (e.g. tomatoes)")
    stalls = {
        v.id: v for v in (await db.execute(
            select(Seller).where(Seller.market_id == market_id, Seller.status == StallStatus.CONFIRMED)
        )).scalars().all()
    }
    if not stalls:
        return []
    ids = list(stalls)
    priced = (await db.execute(
        select(StallPrice).where(StallPrice.seller_id.in_(ids), or_(*(StallPrice.item.ilike(f"%{w}%") for w in words)))
    )).scalars().all()
    matches: dict[uuid.UUID, list[dict]] = {}
    for p in priced:
        matches.setdefault(p.seller_id, []).append(_line(p))
    paid = await _last_paid(db, ids, words)

    def score(text: str) -> int:
        t = text.lower()
        return sum(1 for w in words if w in t)

    results = []
    for sid in set(matches) | {s for s, rows in paid.items() if rows}:
        lines, bought = matches.get(sid, []), paid.get(sid, [])
        best = max([score(m["item"]) for m in lines] + [score(b["description"]) for b in bought] + [0])
        fresh = max([_ts(m["updated_at"]) for m in lines] + [_ts(b["paid_at"]) for b in bought], default=0)
        v = stalls[sid]
        results.append({
            "stall_id": sid, "name": v.name, "stall_description": v.stall_description,
            "matches": sorted(lines, key=lambda m: -score(m["item"])), "last_paid": bought,
            "_rank": (best, fresh),
        })
    results.sort(key=lambda r: r["_rank"], reverse=True)
    for r in results:
        r.pop("_rank")
    return results[:MAX_RESULTS]
