"""An agent asking to move to another market, and an admin deciding.

The rules (so agents can't drift toward busy markets and leave others uncovered):
  * one open request at a time;
  * not while an order is in progress (the move itself is refused then too);
  * a cooldown after any decision, so a decline isn't answered with an instant re-ask;
  * declining needs a written reason, which the agent is shown.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import ops
from app.auth.models import User
from app.core.enums import OrderStatus
from app.market_changes.models import APPROVED, CANCELLED, DECLINED, PENDING, MarketChangeRequest
from app.markets.models import Agent, Market
from app.notifications import service as notifications
from app.orders.models import Order

COOLDOWN_DAYS = 30


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime | None) -> datetime | None:
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def _agent(db: AsyncSession, user_id: uuid.UUID) -> Agent:
    agent = (await db.execute(select(Agent).where(Agent.user_id == user_id))).scalar_one_or_none()
    if agent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You aren't an agent")
    return agent


async def _market(db: AsyncSession, market_id: uuid.UUID | None) -> Market | None:
    if market_id is None:
        return None
    return (await db.execute(select(Market).where(Market.id == market_id))).scalar_one_or_none()


def _market_out(m: Market | None) -> dict | None:
    return {"id": str(m.id), "name": m.name} if m else None


async def _has_active_order(db: AsyncSession, user_id: uuid.UUID) -> bool:
    return (await db.execute(
        select(Order.id).where(Order.agent_id == user_id, Order.status.in_(ops._AGENT_ACTIVE)).limit(1)
    )).first() is not None


async def _open_request(db: AsyncSession, user_id: uuid.UUID) -> MarketChangeRequest | None:
    return (await db.execute(
        select(MarketChangeRequest).where(MarketChangeRequest.user_id == user_id, MarketChangeRequest.status == PENDING)
    )).scalar_one_or_none()


async def _last_decision(db: AsyncSession, user_id: uuid.UUID) -> MarketChangeRequest | None:
    return (await db.execute(
        select(MarketChangeRequest)
        .where(MarketChangeRequest.user_id == user_id, MarketChangeRequest.status.in_((APPROVED, DECLINED)))
        .order_by(MarketChangeRequest.decided_at.desc()).limit(1)
    )).scalar_one_or_none()


async def _blocked(db: AsyncSession, user_id: uuid.UUID) -> tuple[str | None, datetime | None]:
    """Why this agent can't ask right now (None if they can), and when the cooldown ends if that is the reason."""
    if await _open_request(db, user_id) is not None:
        return "You already have a request waiting for a decision.", None
    if await _has_active_order(db, user_id):
        return "Finish the order you're working on first, then you can ask.", None
    last = await _last_decision(db, user_id)
    if last is not None and last.decided_at is not None:
        until = _aware(last.decided_at) + timedelta(days=COOLDOWN_DAYS)
        if until > _now():
            return f"You can ask again on {until.strftime('%d %b %Y').lstrip('0')}.", until
    return None, None


async def _request_out(db: AsyncSession, r: MarketChangeRequest) -> dict:
    return {
        "id": str(r.id), "status": r.status, "reason": r.reason,
        "from_market": _market_out(await _market(db, r.from_market_id)),
        "to_market": _market_out(await _market(db, r.to_market_id)),
        "created_at": r.created_at, "decided_at": r.decided_at, "decision_note": r.decision_note,
    }


async def status_for(db: AsyncSession, user: User) -> dict:
    """Everything the agent's Profile needs: where they are, any open request, the last decision, and whether they can ask."""
    agent = await _agent(db, user.id)
    open_req = await _open_request(db, user.id)
    last = await _last_decision(db, user.id)
    reason, until = await _blocked(db, user.id)
    return {
        "current_market": _market_out(await _market(db, agent.assigned_market_id)),
        "open_request": await _request_out(db, open_req) if open_req else None,
        "last_decision": await _request_out(db, last) if last else None,
        "can_request": reason is None,
        "blocked_reason": reason,
        "can_request_after": until,
        "cooldown_days": COOLDOWN_DAYS,
    }


async def create(db: AsyncSession, user: User, *, market_id: uuid.UUID, reason: str) -> MarketChangeRequest:
    agent = await _agent(db, user.id)
    target = await _market(db, market_id)
    if target is None or not target.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That market isn't available")
    if agent.assigned_market_id == target.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already cover that market")
    why_not, _ = await _blocked(db, user.id)
    if why_not:
        raise HTTPException(status.HTTP_409_CONFLICT, why_not)
    req = MarketChangeRequest(
        user_id=user.id, from_market_id=agent.assigned_market_id, to_market_id=target.id, reason=reason, status=PENDING,
    )
    db.add(req)
    await db.flush()
    return req


async def cancel(db: AsyncSession, user: User, request_id: uuid.UUID) -> MarketChangeRequest:
    req = (await db.execute(select(MarketChangeRequest).where(MarketChangeRequest.id == request_id))).scalar_one_or_none()
    if req is None or req.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    if req.status != PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "That request has already been decided")
    req.status = CANCELLED   # withdrawing is not a decision: no cooldown
    await db.flush()
    return req


# --- the admin side ---------------------------------------------------------------------------------------------


async def _coverage(db: AsyncSession, market_id: uuid.UUID | None) -> dict:
    if market_id is None:
        return {"agents": 0, "available": 0}
    total, available = (await db.execute(
        select(func.count(Agent.id), func.coalesce(func.sum(case((Agent.on_duty & Agent.is_available, 1), else_=0)), 0))
        .where(Agent.assigned_market_id == market_id)
    )).one()
    return {"agents": int(total or 0), "available": int(available or 0)}


async def list_for_admin(db: AsyncSession, *, status_filter: str | None) -> list[dict]:
    stmt = select(MarketChangeRequest)
    if status_filter:
        stmt = stmt.where(MarketChangeRequest.status == status_filter)
    rows = (await db.execute(stmt.order_by(MarketChangeRequest.created_at.desc()))).scalars().all()
    out = []
    for r in rows:
        user = (await db.execute(select(User).where(User.id == r.user_id))).scalar_one_or_none()
        done = (await db.execute(
            select(func.count()).select_from(Order).where(Order.agent_id == r.user_id, Order.status.in_((OrderStatus.DELIVERED, OrderStatus.CLOSED)))
        )).scalar_one()
        item = await _request_out(db, r)
        item.update({
            "user_id": str(r.user_id),
            "agent_name": user.full_name if user else None,
            "agent_phone": user.phone if user else None,
            "agent_completed_orders": int(done or 0),
            "agent_has_active_order": await _has_active_order(db, r.user_id),
            "from_coverage": await _coverage(db, r.from_market_id),
            "to_coverage": await _coverage(db, r.to_market_id),
        })
        out.append(item)
    return out


async def _pending(db: AsyncSession, request_id: uuid.UUID) -> MarketChangeRequest:
    req = (await db.execute(select(MarketChangeRequest).where(MarketChangeRequest.id == request_id))).scalar_one_or_none()
    if req is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    if req.status != PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "That request has already been decided")
    return req


async def approve(db: AsyncSession, admin: User, request_id: uuid.UUID, note: str | None) -> MarketChangeRequest:
    req = await _pending(db, request_id)
    target = await _market(db, req.to_market_id)
    if target is None or not target.is_active:
        raise HTTPException(status.HTTP_409_CONFLICT, "That market is no longer available: decline this request instead")
    await ops.move_agent_market(db, user_id=req.user_id, market_id=req.to_market_id)   # refuses if they have an order in progress
    req.status, req.decided_by, req.decided_at = APPROVED, admin.id, _now()
    req.decision_note = (note or "").strip() or None
    await db.flush()
    await notifications.send(
        db, user_id=req.user_id, kind="market_change",
        message=f"Your request to move to {target.name} was approved. You now cover {target.name}.",
    )
    return req


async def decline(db: AsyncSession, admin: User, request_id: uuid.UUID, note: str | None) -> MarketChangeRequest:
    note = (note or "").strip()
    if len(note) < 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give the agent a reason; they will see it")
    req = await _pending(db, request_id)
    target = await _market(db, req.to_market_id)
    req.status, req.decided_by, req.decided_at, req.decision_note = DECLINED, admin.id, _now(), note
    await db.flush()
    await notifications.send(
        db, user_id=req.user_id, kind="market_change",
        message=f"Your request to move to {target.name if target else 'that market'} was declined: {note}",
    )
    return req
