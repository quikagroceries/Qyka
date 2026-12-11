"""What a customer sees about an agent before choosing them.

Real figures only: average stars and how many ratings, orders completed,
how long they've been an agent, whether their ID was checked, and a few
recent written reviews. Never the agent's phone number - contact goes
through the order chat once the customer has accepted them.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import RoleGrant, User
from app.core.enums import OrderStatus, UserRole
from app.markets.models import Agent
from app.orders.models import Order
from app.ratings.models import AgentRating

REVIEWS_SHOWN = 3
_DONE = (OrderStatus.DELIVERED, OrderStatus.CLOSED)


async def profiles(db: AsyncSession, user_ids: list[uuid.UUID]) -> list[dict]:
    """One profile per agent user id, in the order given (unknown ids are skipped)."""
    if not user_ids:
        return []
    users = {u.id: u for u in (await db.execute(select(User).where(User.id.in_(user_ids)))).scalars()}
    agents = {a.user_id: a for a in (await db.execute(select(Agent).where(Agent.user_id.in_(user_ids)))).scalars()}
    ratings = {
        row.agent_id: (row.avg, row.n)
        for row in await db.execute(
            select(AgentRating.agent_id, func.avg(AgentRating.stars).label("avg"), func.count().label("n"))
            .where(AgentRating.agent_id.in_(user_ids))
            .group_by(AgentRating.agent_id)
        )
    }
    done = dict(
        (await db.execute(
            select(Order.agent_id, func.count())
            .where(Order.agent_id.in_(user_ids), Order.status.in_(_DONE))
            .group_by(Order.agent_id)
        )).all()
    )
    since = dict(
        (await db.execute(
            select(RoleGrant.user_id, func.min(RoleGrant.granted_at))
            .where(RoleGrant.user_id.in_(user_ids), RoleGrant.role == UserRole.AGENT)
            .group_by(RoleGrant.user_id)
        )).all()
    )

    out = []
    for uid in user_ids:
        user = users.get(uid)
        if user is None:
            continue
        reviews = (await db.execute(
            select(AgentRating)
            .where(AgentRating.agent_id == uid, AgentRating.comment.is_not(None), AgentRating.comment != "")
            .order_by(AgentRating.created_at.desc())
            .limit(REVIEWS_SHOWN)
        )).scalars().all()
        avg, n = ratings.get(uid, (None, 0))
        agent = agents.get(uid)
        out.append({
            "id": uid,
            "full_name": user.full_name,
            "avatar_url": user.avatar_url,
            "verified": bool(agent and agent.verified_at),
            "rating": round(float(avg), 1) if avg is not None else None,
            "rating_count": int(n),
            "orders_completed": int(done.get(uid, 0)),
            "agent_since": since.get(uid),
            "reviews": [{"stars": r.stars, "comment": r.comment, "created_at": r.created_at} for r in reviews],
        })
    return out


async def profile(db: AsyncSession, user_id: uuid.UUID) -> dict | None:
    found = await profiles(db, [user_id])
    return found[0] if found else None
