"""Agent auto-assignment.

When an order is created, find an available agent covering its market and
assign them automatically. If none are free, the order stays unassigned and an
admin is alerted — the order never silently disappears. Manual assignment
remains available as an admin override.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import RoleGrant
from app.core.enums import GrantStatus, UserRole
from app.markets.models import Agent
from app.platform_settings import service as platform


async def find_available_agent(
    db: AsyncSession,
    market_id: uuid.UUID,
    *,
    exclude_ids: list[uuid.UUID] | None = None,
) -> Agent | None:
    """An agent assigned to this market, currently free, and on duty.

    on_duty excludes an agent who's switched into customer mode to shop for
    themselves (see markets.service.set_duty) - without this, an agent
    browsing as a customer could be auto-assigned their own order. is_available
    alone isn't enough: it only tracks "not mid-shopping", nothing about which
    mode they're in.

    exclude_ids (agent USER ids) is the propose/accept flow's "see another"
    mechanism (orders.service.see_another) - agents the customer has already
    turned down for THIS order, so re-proposing never repeats one.
    """
    stmt = (await _free_stmt(db, market_id)).order_by(Agent.id).limit(1)
    # (Deterministic tie-break: without an ORDER BY, Postgres may return any
    # matching row, so which agent gets picked would be unpredictable.)
    if exclude_ids:
        stmt = stmt.where(Agent.user_id.notin_(exclude_ids))
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def _free_stmt(db: AsyncSession, market_id: uuid.UUID):
    """Agents assigned to this market who could take an order right now."""
    stmt = select(Agent).where(
        Agent.assigned_market_id == market_id,
        Agent.is_available.is_(True),
        Agent.on_duty.is_(True),
        # The grant is the authority: a suspended (or ended) agent is never
        # handed an order, whatever their profile row still says.
        Agent.user_id.in_(
            select(RoleGrant.user_id).where(
                RoleGrant.role == UserRole.AGENT, RoleGrant.status == GrantStatus.ACTIVE
            )
        ),
    )
    # An owner can require every agent to be ID-verified before getting work.
    if await platform.get(db, "require_verified_agents"):
        stmt = stmt.where(Agent.verified_at.is_not(None))
    return stmt


async def free_agents(
    db: AsyncSession,
    market_id: uuid.UUID,
    *,
    only_ids: list[uuid.UUID] | None = None,
    limit: int = 20,
) -> list[Agent]:
    """Every agent free in this market right now (same rules as
    find_available_agent), optionally limited to only_ids - the customer's
    "pick from the agents you've seen" list."""
    stmt = await _free_stmt(db, market_id)
    if only_ids is not None:
        if not only_ids:
            return []
        stmt = stmt.where(Agent.user_id.in_(only_ids))
    return list((await db.execute(stmt.order_by(Agent.id).limit(limit))).scalars())


async def set_agent_availability(
    db: AsyncSession, agent_user_id: uuid.UUID, available: bool
) -> None:
    """Flip an agent's availability by their USER id.

    Busy when they start shopping, free again when they finish — so two orders
    can't land on one agent at once.
    """
    result = await db.execute(
        select(Agent).where(Agent.user_id == agent_user_id)
    )
    agent = result.scalar_one_or_none()
    if agent is not None:
        agent.is_available = available
        await db.flush()
