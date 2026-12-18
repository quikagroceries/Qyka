"""A market's price guide: what everyday items usually cost there (see models.MarketPrice).

Anyone may read it, signed in or not, so people can plan a list and a budget before they order. Qyka staff keep it for
every market and a Hub shopkeeper for their own. Beside each line sits the latest price a Qyka agent actually paid for
something matching it in that market, so the guide can be checked against real purchases.
"""

import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.markets.models import Market
from app.orders.models import Order, OrderItem
from app.price_guide.models import MarketPrice

# How far back a real purchase still counts as "recently paid".
PAID_WINDOW = timedelta(days=60)
MAX_LINES = 300
CATEGORY_ORDER = ["produce", "grains", "provisions", "protein", "fish", "spices", "household"]


def _stem(word: str) -> str:
    """Plural-insensitive: "tomatoes" and "tomato" match, "onions" and "onion" do."""
    w = word.lower()
    if len(w) > 4 and w.endswith("oes"):
        return w[:-2]
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


def _key_words(item: str) -> list[str]:
    return [_stem(w) for w in re.findall(r"[a-zA-Z]{3,}", item)][:3]


async def _market(db: AsyncSession, market_id: uuid.UUID) -> Market:
    market = (await db.execute(select(Market).where(Market.id == market_id))).scalar_one_or_none()
    if market is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")
    return market


async def _recent_paid(db: AsyncSession, market_id: uuid.UUID) -> list[tuple[str, object, datetime | None]]:
    """What agents bought in this market lately, newest first."""
    rows = await db.execute(
        select(OrderItem.description, OrderItem.confirmed_price, OrderItem.confirmed_at)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.market_id == market_id,
            OrderItem.confirmed_price.is_not(None),
            OrderItem.confirmed_price > 0,
            OrderItem.confirmed_at >= datetime.now(timezone.utc) - PAID_WINDOW,
        )
        .order_by(OrderItem.confirmed_at.desc())
        .limit(500)
    )
    return list(rows.all())


def _match(item: str, paid: list[tuple]) -> dict | None:
    words = _key_words(item)
    if not words:
        return None
    for description, price, paid_at in paid:
        said = {_stem(w) for w in re.findall(r"[a-zA-Z]{3,}", description)}
        if all(w in said for w in words):
            return {"description": description, "price": price, "paid_at": paid_at}
    return None


def _out(p: MarketPrice, recent: dict | None = None) -> dict:
    return {
        "id": p.id, "item": p.item, "unit": p.unit, "category": p.category, "price_low": p.price_low,
        "price_high": p.price_high, "updated_at": p.updated_at, "updated_by_role": p.updated_by_role, "recent_paid": recent,
    }


async def counts(db: AsyncSession) -> dict[str, int]:
    """How many lines each market's guide has, for markets that have any: lets the apps list priced markets first."""
    rows = await db.execute(select(MarketPrice.market_id, func.count()).group_by(MarketPrice.market_id))
    return {str(market_id): n for market_id, n in rows.all()}


async def guide(db: AsyncSession, *, market_id: uuid.UUID, q: str | None = None, category: str | None = None) -> dict:
    market = await _market(db, market_id)
    query = select(MarketPrice).where(MarketPrice.market_id == market_id)
    if category:
        query = query.where(MarketPrice.category == category)
    lines = list((await db.execute(query)).scalars().all())
    if q and q.strip():
        words = [_stem(w) for w in q.split()]
        lines = [p for p in lines if all(w in f"{p.item} {p.unit or ''}".lower() for w in words)]
    lines.sort(key=lambda p: (CATEGORY_ORDER.index(p.category) if p.category in CATEGORY_ORDER else 99, p.item.lower()))
    paid = await _recent_paid(db, market_id) if lines else []
    return {"market_id": market.id, "market_name": market.name, "items": [_out(p, _match(p.item, paid)) for p in lines]}


async def add(db: AsyncSession, *, market_id: uuid.UUID, user: User, role: str, data: dict) -> dict:
    await _market(db, market_id)
    count = (await db.execute(select(func.count()).select_from(MarketPrice).where(MarketPrice.market_id == market_id))).scalar_one()
    if count >= MAX_LINES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"A market's guide can hold {MAX_LINES} items")
    same = (await db.execute(
        select(MarketPrice).where(
            MarketPrice.market_id == market_id,
            func.lower(MarketPrice.item) == data["item"].lower(),
            func.lower(func.coalesce(MarketPrice.unit, "")) == (data.get("unit") or "").lower(),
        )
    )).scalar_one_or_none()
    if same is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{data['item']} is already in this market's guide - change that one instead")
    p = MarketPrice(market_id=market_id, updated_by_id=user.id, updated_by_role=role, **data)
    db.add(p)
    await db.flush()
    await db.refresh(p)
    return _out(p)


async def _line(db: AsyncSession, price_id: uuid.UUID, market_id: uuid.UUID | None) -> MarketPrice:
    p = (await db.execute(select(MarketPrice).where(MarketPrice.id == price_id))).scalar_one_or_none()
    if p is None or (market_id is not None and p.market_id != market_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Price not found")
    return p


async def change(db: AsyncSession, *, price_id: uuid.UUID, user: User, role: str, data: dict, market_id: uuid.UUID | None = None) -> dict:
    p = await _line(db, price_id, market_id)
    for k, v in data.items():
        setattr(p, k, v)
    p.updated_by_id, p.updated_by_role = user.id, role
    p.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(p)
    return _out(p)


async def remove(db: AsyncSession, *, price_id: uuid.UUID, market_id: uuid.UUID | None = None) -> None:
    p = await _line(db, price_id, market_id)
    await db.delete(p)
    await db.flush()
