"""Who may act in which role - the one place that decides it.

The model, in short:

* A person is one account (a phone or an email proven by an OTP).
* Each role they're allowed to act in is a RoleGrant row. That table is the
  ONLY source of "may this person do agent things" - never users.active_role,
  never a claim in the sign-in token.
* users.active_role only says which app opens (and, for an agent, whether
  they're presenting as an agent right now: on duty).
* Policy: at most one STAFF role (agent, rider, shopkeeper) per account, plus
  an optional customer side. Reason: an order's custody chain runs agent ->
  hub shopkeeper -> rider, each hand-off checked by a code between two
  DIFFERENT people. One person holding two of those roles could hand goods to
  themselves and defeat it. Admins stand alone. The rule lives in `can_grant`
  so loosening it later is a one-line change.

Profile rows (Agent, Rider, Hub) still hold each role's operational data. A
role's profile is created by that role's own setup code (promote_to_agent,
approving a rider, creating a hub), which then calls `grant` - this module
only keeps the profile's on/off flags in step when a role is suspended,
reactivated or switched.
"""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import RoleGrant, User
from app.core.enums import GrantStatus, UserRole

STAFF_ROLES = frozenset({UserRole.AGENT, UserRole.RIDER, UserRole.SHOPKEEPER})

# Roles someone can hold at the same time as a customer side. Admin never mixes.
_LABEL = {
    UserRole.CUSTOMER: "a customer",
    UserRole.AGENT: "an agent",
    UserRole.RIDER: "a rider",
    UserRole.SHOPKEEPER: "a shopkeeper",
    UserRole.ADMIN: "an admin",
}


def label(role: UserRole) -> str:
    return _LABEL[role]


# --- Reading -----------------------------------------------------------------


async def grants_for(db: AsyncSession, user_id: uuid.UUID) -> list[RoleGrant]:
    result = await db.execute(select(RoleGrant).where(RoleGrant.user_id == user_id))
    return list(result.scalars().all())


async def active_roles(db: AsyncSession, user_id: uuid.UUID) -> set[UserRole]:
    """Roles this person may act in right now (suspended ones excluded)."""
    return {g.role for g in await grants_for(db, user_id) if g.status is GrantStatus.ACTIVE}


async def held_roles(db: AsyncSession, user_id: uuid.UUID) -> set[UserRole]:
    """Roles that are still theirs, suspended or not (revoked ones excluded)."""
    return {g.role for g in await grants_for(db, user_id) if g.status is not GrantStatus.REVOKED}


async def has_active(db: AsyncSession, user: User, role: UserRole) -> bool:
    return role in await active_roles(db, user.id)


def primary_role(held: set[UserRole], fallback: UserRole = UserRole.CUSTOMER) -> UserRole:
    """The one role that describes an account to an admin: the job they hold
    (an agent is an agent even while they have the customer app open), else
    customer. Not "which app is open" - that is users.active_role."""
    for role in (UserRole.ADMIN, UserRole.AGENT, UserRole.RIDER, UserRole.SHOPKEEPER, UserRole.CUSTOMER):
        if role in held:
            return role
    return fallback


async def staff_role(db: AsyncSession, user: User) -> UserRole | None:
    """The one staff role (agent, rider or shopkeeper) this person works in,
    if any. Policy allows at most one, so there is no ambiguity."""
    held = await active_roles(db, user.id) & STAFF_ROLES
    return next(iter(held), None)


async def get_grant(db: AsyncSession, user_id: uuid.UUID, role: UserRole) -> RoleGrant | None:
    result = await db.execute(
        select(RoleGrant).where(RoleGrant.user_id == user_id, RoleGrant.role == role)
    )
    return result.scalar_one_or_none()


# --- Policy ------------------------------------------------------------------


async def can_grant(db: AsyncSession, user: User, role: UserRole) -> None:
    """Raise 409 (with words fit to show) if `user` may not take `role`.

    Re-granting a role they already hold is fine (it's a no-op or a
    reactivation); this only rejects *mixing* roles the policy forbids.
    """
    held = await held_roles(db, user.id)
    held.discard(role)
    if UserRole.ADMIN in held:
        raise HTTPException(status.HTTP_409_CONFLICT, "That number belongs to an admin account")
    if role is UserRole.ADMIN:
        if held:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "That account already has other roles, so it can't be an admin"
            )
        return
    if role in STAFF_ROLES:
        other = held & STAFF_ROLES
        if other:
            # Deterministic wording even though `other` is a set of at most one.
            existing = sorted(other, key=lambda r: r.value)[0]
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"That number already belongs to {label(existing)} account",
            )


# --- Changing ----------------------------------------------------------------


async def grant(
    db: AsyncSession,
    *,
    user: User,
    role: UserRole,
    by: User | None = None,
    application_id: uuid.UUID | None = None,
    make_active: bool = True,
) -> RoleGrant:
    """Give `user` the role (or bring a suspended/revoked grant back to active).

    `make_active` also points active_role at it - what you want for a staff
    role (their app opens on it) and for a brand-new customer. Pass False to
    add a customer side to someone who is currently working in a staff role.
    """
    await can_grant(db, user, role)
    existing = await get_grant(db, user.id, role)
    if existing is None:
        existing = RoleGrant(
            user_id=user.id,
            role=role,
            status=GrantStatus.ACTIVE,
            application_id=application_id,
            granted_by=by.id if by is not None else None,
        )
        db.add(existing)
    else:
        existing.status = GrantStatus.ACTIVE
        existing.suspended_at = None
        existing.suspended_by = None
        existing.suspension_reason = None
        if application_id is not None:
            existing.application_id = application_id
        if by is not None:
            existing.granted_by = by.id
    if make_active:
        user.active_role = role
    await db.flush()
    return existing


async def revoke(db: AsyncSession, *, user: User, role: UserRole) -> None:
    """End a role for good (history kept). Callers pair this with whatever
    should happen next - usually `grant(customer)` so the person lands back
    on a plain customer account."""
    existing = await get_grant(db, user.id, role)
    if existing is not None:
        existing.status = GrantStatus.REVOKED
    if user.active_role is role:
        # Fall back to a role they can still use; the caller may override.
        remaining = await active_roles(db, user.id) - {role}
        user.active_role = UserRole.CUSTOMER if UserRole.CUSTOMER in remaining else (
            next(iter(remaining)) if remaining else UserRole.CUSTOMER
        )
    await db.flush()


async def _set_profile_enabled(db: AsyncSession, user: User, role: UserRole, enabled: bool) -> None:
    """Keep a role's profile row in step with its grant: a suspended agent
    must drop out of matching, a suspended rider/hub out of their rosters."""
    from app.core.enums import RiderStatus
    from app.hubs.models import Hub
    from app.markets.models import Agent
    from app.riders.models import Rider

    if role is UserRole.AGENT:
        agent = (await db.execute(select(Agent).where(Agent.user_id == user.id))).scalar_one_or_none()
        if agent is not None:
            if enabled:
                agent.is_available = True
                # Back to the agent view only if that's the app they were in.
                agent.on_duty = user.active_role is UserRole.AGENT
            else:
                agent.is_available = False
                agent.on_duty = False
    elif role is UserRole.RIDER:
        rider = (await db.execute(select(Rider).where(Rider.user_id == user.id))).scalar_one_or_none()
        if rider is not None:
            rider.status = RiderStatus.ACTIVE if enabled else RiderStatus.SUSPENDED
    elif role is UserRole.SHOPKEEPER:
        hub = (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none()
        if hub is not None:
            hub.is_active = enabled


async def suspend(
    db: AsyncSession, *, user: User, role: UserRole, by: User, reason: str
) -> RoleGrant:
    reason = (reason or "").strip()
    if len(reason) < 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say why (a short reason is required)")
    existing = await get_grant(db, user.id, role)
    if existing is None or existing.status is GrantStatus.REVOKED:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"They aren't {label(role)}")
    if role is UserRole.ADMIN:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Remove the admin instead of suspending them")
    existing.status = GrantStatus.SUSPENDED
    existing.suspended_at = datetime.now(timezone.utc)
    existing.suspended_by = by.id
    existing.suspension_reason = reason
    await _set_profile_enabled(db, user, role, False)
    if user.active_role is role:
        # Their app now shows the "paused" state; but if they also have a
        # customer side, open that instead so they can still shop.
        if UserRole.CUSTOMER in await active_roles(db, user.id):
            user.active_role = UserRole.CUSTOMER
    await db.flush()
    return existing


async def reactivate(db: AsyncSession, *, user: User, role: UserRole, by: User) -> RoleGrant:
    existing = await get_grant(db, user.id, role)
    if existing is None or existing.status is not GrantStatus.SUSPENDED:
        raise HTTPException(status.HTTP_409_CONFLICT, "That role isn't suspended")
    existing.status = GrantStatus.ACTIVE
    existing.suspended_at = None
    existing.suspended_by = None
    existing.suspension_reason = None
    if role in STAFF_ROLES:
        user.active_role = role
    await _set_profile_enabled(db, user, role, True)
    await db.flush()
    return existing


async def set_active_role(db: AsyncSession, *, user: User, role: UserRole) -> User:
    """Switch which app the person is in. Needs an active grant for `role`.

    For an agent this IS the duty switch: the agent view is on_duty, the
    customer view is off duty. Leaving the agent view is refused while they
    hold a live order (you can't clock out mid-shop), and refused if they
    never registered as a customer (they have no customer view to go to).
    """
    from app.core.enums import OrderStatus
    from app.markets.models import Agent
    from app.orders.models import Order

    if role is UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
    active = await active_roles(db, user.id)
    if role not in active:
        if role is UserRole.CUSTOMER:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Register as a customer in Settings to switch to customer mode",
            )
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"You aren't {label(role)} on Qyka")

    agent = None
    if UserRole.AGENT in active:
        agent = (await db.execute(select(Agent).where(Agent.user_id == user.id))).scalar_one_or_none()

    if user.active_role is UserRole.AGENT and role is not UserRole.AGENT:
        busy = (await db.execute(
            select(Order.id).where(
                Order.agent_id == user.id,
                Order.status.in_([OrderStatus.AGENT_ASSIGNED, OrderStatus.SHOPPING]),
            ).limit(1)
        )).scalar_one_or_none()
        if busy is not None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Finish or release your current order before switching to customer mode",
            )

    user.active_role = role
    if agent is not None:
        agent.on_duty = role is UserRole.AGENT
    await db.flush()
    return user
