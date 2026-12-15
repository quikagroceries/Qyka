"""Admin-only account management: turning an approved agent application into
an actual agent account, and the one-time admin bootstrap that solves the
chicken-and-egg problem of needing an admin to create the first admin.
"""

import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import two_factor
from app.auth.models import RoleGrant, User
from app.core.config import settings
from app.platform_settings import service as platform
from app.core.enums import AdminLevel, GrantStatus, OrderStatus, RiderStatus, TransactionStatus, UserRole, UserStatus
from app.core.security import hash_password, verify_password
from app.float.models import FloatLedger
from app.hubs.models import Hub
from app.jit import service as jit_service
from app.jit.models import SpendingAuthorization, VendorTransfer
from app.markets.models import Agent, Market
from app.auth import sessions as auth_sessions
from app.core import roles
from app.orders import service as orders_service
from app.wallet import service as wallet_service
from app.wallet.models import Wallet, WalletLedger
from app.orders.models import Order
from app.riders.models import Rider


async def bootstrap_admin(db: AsyncSession, email: str | None, password: str | None) -> None:
    if not email or not password:
        return
    email = email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            email=email,
            password_hash=hash_password(password),
            active_role=UserRole.ADMIN,
            admin_level=AdminLevel.SUPER,
            status=UserStatus.ACTIVE,
            is_email_verified=True,
            basket_cap_kobo=await platform.default_basket_cap_kobo(db),
        )
        db.add(user)
        await db.flush()
        await roles.grant(db, user=user, role=UserRole.ADMIN)
    else:
        # The owner's own account may already exist as a plain customer
        # (they signed up with this email once): admins stand alone, so every
        # other role is ended before the admin grant is made.
        for other in await roles.held_roles(db, user.id) - {UserRole.ADMIN}:
            await roles.revoke(db, user=user, role=other)
        await roles.grant(db, user=user, role=UserRole.ADMIN)
        user.admin_level = AdminLevel.SUPER
        user.password_hash = hash_password(password)
        user.must_change_password = False
    await db.commit()


def admin_accounts():
    """Every account holding an active admin grant."""
    return (
        select(User)
        .join(RoleGrant, RoleGrant.user_id == User.id)
        .where(RoleGrant.role == UserRole.ADMIN, RoleGrant.status == GrantStatus.ACTIVE)
    )


def _is_bootstrap_admin(user: User) -> bool:
    email = (settings.bootstrap_admin_email or "").strip().lower()
    return bool(email) and user.email == email


def _admin_out(user: User) -> dict:
    return {
        "id": str(user.id),
        "email": user.email,
        "phone": user.phone,
        "full_name": user.full_name,
        "status": user.status.value,
        "must_change_password": user.must_change_password,
        # Can sign in at POST /admin/login at all (legacy phone-only admins can't).
        "has_password": user.password_hash is not None,
        "is_bootstrap": _is_bootstrap_admin(user),
        "level": (user.admin_level or AdminLevel.SUPPORT).value,
        "two_factor": user.totp_enabled_at is not None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


async def list_admins(db: AsyncSession) -> list[dict]:
    result = await db.execute(
        admin_accounts().order_by(User.created_at)
    )
    return [_admin_out(u) for u in result.scalars().all()]


async def create_admin(
    db: AsyncSession, *, email: str, full_name: str | None, temporary_password: str,
    level: AdminLevel = AdminLevel.SUPPORT, convert_existing: bool = False,
) -> dict:
    """A brand-new admin account on a temporary password they must replace
    at first sign-in. An email that already has a Qyka account is refused
    unless `convert_existing` asks to turn that account into the admin (see
    convert_to_admin) - it never happens quietly."""
    email = email.strip().lower()
    if "@" not in email:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a valid email")
    result = await db.execute(select(User).where(User.email == email))
    existing = result.scalar_one_or_none()
    if existing is not None:
        if await roles.has_active(db, existing, UserRole.ADMIN):
            raise HTTPException(status.HTTP_409_CONFLICT, "That email is already an admin")
        if not convert_existing:
            # The admin page spots "non-admin account" and offers to convert it.
            raise HTTPException(status.HTTP_409_CONFLICT, "That email already belongs to a non-admin account")
        return await convert_to_admin(
            db, user=existing, full_name=full_name, temporary_password=temporary_password, level=level,
        )
    user = User(
        email=email,
        full_name=(full_name or "").strip() or None,
        password_hash=hash_password(temporary_password),
        must_change_password=True,
        active_role=UserRole.ADMIN,
        admin_level=level,
        status=UserStatus.ACTIVE,
        is_email_verified=True,
        basket_cap_kobo=await platform.default_basket_cap_kobo(db),
    )
    db.add(user)
    await db.flush()
    await roles.grant(db, user=user, role=UserRole.ADMIN)
    await db.refresh(user)
    return _admin_out(user)


# Orders that are finished one way or another (a DRAFT was never sent): anything else is still in progress.
_DONE = (OrderStatus.DRAFT, OrderStatus.DELIVERED, OrderStatus.CLOSED, OrderStatus.CANCELLED, OrderStatus.CANCELLED_UNPAID)


async def convert_to_admin(
    db: AsyncSession, *, user: User, full_name: str | None, temporary_password: str, level: AdminLevel,
) -> dict:
    """Turn someone's existing Qyka account (a customer) into an admin.

    Admins stand alone, so this is a hand-over, not an extra role:
    * refused while they still work as an agent, rider or shopkeeper (end that
      role first), have an order in progress, or have money in their wallet -
      nothing is left half-way or stranded;
    * every Qyka app sign-in ends now and their phones stop getting pushes, so
      no phone session ever carries admin powers;
    * the customer role ends (past orders stay on record, against the account);
    * they sign in to the admin dashboard with the temporary password, must
      replace it, and set up two-factor sign-in.
    """
    from app.auth import sessions
    from app.notifications.models import PushToken
    from app.wallet import service as wallet_service

    held = await roles.held_roles(db, user.id)
    staff = held & roles.STAFF_ROLES
    if staff:
        role = sorted(staff, key=lambda r: r.value)[0]
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"That account works as {roles.label(role)}. End that role first (Users, then the person, then End role), then try again.",
        )
    in_progress = (await db.execute(
        select(Order.id).where(Order.customer_id == user.id, Order.status.notin_(_DONE)).limit(1)
    )).first()
    if in_progress is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "That account has an order still in progress. Try again once it's delivered or cancelled.",
        )
    balance = await wallet_service.get_balance(db, user.id)
    if balance and balance > 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"That account has ₦{balance:,.2f} in its wallet. Refund or clear it first, then try again.",
        )

    for other in held - {UserRole.ADMIN}:
        await roles.revoke(db, user=user, role=other)
    await sessions.revoke_all(db, user.id, reason="made an admin")
    await db.execute(delete(PushToken).where(PushToken.user_id == user.id))
    user.password_hash = hash_password(temporary_password)
    user.must_change_password = True
    user.admin_level = level
    user.active_role = UserRole.ADMIN
    user.is_email_verified = True
    if (full_name or "").strip():
        user.full_name = full_name.strip()
    two_factor.reset(user)
    await db.flush()
    await roles.grant(db, user=user, role=UserRole.ADMIN)
    await db.refresh(user)
    return _admin_out(user)


async def _super_count(db: AsyncSession) -> int:
    admins = (await db.execute(admin_accounts())).scalars().all()
    return sum(1 for a in admins if a.admin_level is AdminLevel.SUPER)


async def set_admin_level(
    db: AsyncSession, *, user_id: uuid.UUID, level: AdminLevel, actor: User
) -> dict:
    """Move an admin between super, owner and support (a super admin's call).
    You can't change your own level (nobody should be able to quietly demote
    themselves out of accountability, or promote themselves), and the last
    super admin can't go."""
    user = await _get_user(db, user_id)
    if not await roles.has_active(db, user, UserRole.ADMIN):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Admin not found")
    if user.id == actor.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't change your own level")
    if _is_bootstrap_admin(user) and level is not AdminLevel.SUPER:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The account from BOOTSTRAP_ADMIN_EMAIL is always a super admin"
        )
    if user.admin_level is AdminLevel.SUPER and level is not AdminLevel.SUPER and await _super_count(db) <= 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There must always be at least one super admin")
    user.admin_level = level
    await db.flush()
    return _admin_out(user)


async def reset_admin_two_factor(db: AsyncSession, *, user_id: uuid.UUID, actor: User) -> dict:
    user = await _get_user(db, user_id)
    if not await roles.has_active(db, user, UserRole.ADMIN):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Admin not found")
    if user.id == actor.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use one of your recovery codes to sign in instead")
    two_factor.reset(user)
    await db.flush()
    return _admin_out(user)


async def remove_admin(db: AsyncSession, *, user_id: uuid.UUID, actor: User) -> None:
    """Revoke admin access: back to a plain customer with no password, so
    POST /admin/login stops working for them immediately."""
    user = await _get_user(db, user_id)
    if not await roles.has_active(db, user, UserRole.ADMIN):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Admin not found")
    if user.id == actor.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't remove your own admin access")
    if _is_bootstrap_admin(user):
        # bootstrap_admin would just recreate it on the next restart.
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This is the owner account from the server's BOOTSTRAP_ADMIN_EMAIL - change it there instead",
        )
    if user.admin_level is AdminLevel.SUPER and await _super_count(db) <= 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There must always be at least one super admin")
    await roles.revoke(db, user=user, role=UserRole.ADMIN)
    await roles.grant(db, user=user, role=UserRole.CUSTOMER)
    user.admin_level = None
    user.password_hash = None
    user.must_change_password = False
    two_factor.reset(user)
    await db.flush()


async def change_admin_password(
    db: AsyncSession, *, user: User, current_password: str, new_password: str
) -> None:
    if not await roles.has_active(db, user, UserRole.ADMIN) or not user.password_hash:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
    if not verify_password(current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    if new_password == current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pick a password different from the current one")
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    await db.flush()


async def authenticate_admin(db: AsyncSession, *, email: str, password: str) -> User:
    """Email+password login, admins only — the standard credential check,
    never the phone/OTP flow the rest of the app uses."""
    email = email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    invalid = HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if user is None or not user.password_hash or not await roles.has_active(db, user, UserRole.ADMIN):
        raise invalid
    if not verify_password(password, user.password_hash):
        raise invalid
    if user.status is UserStatus.LOCKED:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is locked")
    if user.status is UserStatus.SUSPENDED:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended")
    return user


async def _get_user(db: AsyncSession, user_id: uuid.UUID) -> User:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    return user


async def promote_to_agent(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    market_id: uuid.UUID,
    by: User | None = None,
    application_id: uuid.UUID | None = None,
) -> User:
    user = await _get_user(db, user_id)

    market_result = await db.execute(select(Market).where(Market.id == market_id))
    if market_result.scalar_one_or_none() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")

    # The grant decides what they may do (and refuses someone who is already a
    # rider or runs a hub); the Agent row is just the working profile.
    await roles.grant(db, user=user, role=UserRole.AGENT, by=by, application_id=application_id)

    agent_result = await db.execute(select(Agent).where(Agent.user_id == user_id))
    agent = agent_result.scalar_one_or_none()
    if agent is None:
        db.add(Agent(user_id=user_id, assigned_market_id=market_id))
    else:
        agent.assigned_market_id = market_id
        agent.is_available = True
        agent.on_duty = True  # their agent app is open now (grant made it active)

    await db.flush()
    return user


# Normalizes a DB-loaded timestamp for comparison - SQLite (tests) hands back
# naive datetimes even for timezone-aware columns; Postgres doesn't. Same
# pattern as agent.service.get_summary's _paid_at helper.
def _aware(ts: datetime) -> datetime:
    return ts if ts.tzinfo is not None else ts.replace(tzinfo=timezone.utc)


async def list_agents(db: AsyncSession) -> list[dict]:
    """Every agent, with their market/availability and lifetime earnings -
    the roster behind the Agents admin screen."""
    result = await db.execute(select(Agent, User).join(User, User.id == Agent.user_id))
    rows = result.all()

    # Earnings are what's actually been released: orders delivered and
    # confirmed (the agent is paid out on confirmation).
    paid_result = await db.execute(
        select(Order).where(
            Order.status.in_((OrderStatus.DELIVERED, OrderStatus.CLOSED)),
            Order.delivered_at.is_not(None),
        )
    )
    by_agent: dict[uuid.UUID, list[Order]] = defaultdict(list)
    for order in paid_result.scalars().all():
        if order.agent_id is not None:
            by_agent[order.agent_id].append(order)

    return [
        {
            "id": str(agent.id),
            "user_id": str(user.id),
            "phone": user.phone,
            "full_name": user.full_name,
            "assigned_market_id": str(agent.assigned_market_id) if agent.assigned_market_id else None,
            "is_available": agent.is_available,
            "on_duty": agent.on_duty,
            "account_status": user.status.value,
            "verified": agent.verified_at is not None,
            "verified_at": agent.verified_at.isoformat() if agent.verified_at else None,
            "verification_note": agent.verification_note,
            "completed_orders": len(by_agent.get(user.id, [])),
            "earnings_total": str(
                sum((o.agent_share for o in by_agent.get(user.id, [])), start=Decimal("0.00"))
            ),
        }
        for agent, user in rows
    ]


def _rider_out(rider: Rider) -> dict:
    return {
        "id": str(rider.id),
        "full_name": rider.full_name,
        "phone": rider.phone,
        "area": rider.area,
        "vehicle": rider.vehicle,
        "market_id": str(rider.market_id) if rider.market_id else None,
        "status": rider.status.value,
        # False for riders approved before riders could sign in: they're on
        # the roster but can't open the rider app until given a login.
        "has_login": rider.user_id is not None,
        "user_id": str(rider.user_id) if rider.user_id else None,
        "created_at": rider.created_at.isoformat() if rider.created_at else None,
    }


async def link_rider_account(db: AsyncSession, *, rider_id: uuid.UUID) -> dict:
    """Give a rider approved before rider logins existed a login: find (or
    create) the account for their phone, make it a RIDER and link it. The
    same one-staff-role-per-account rule as approving an application."""
    rider = (await db.execute(select(Rider).where(Rider.id == rider_id))).scalar_one_or_none()
    if rider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rider not found")
    if rider.user_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This rider already has a login")

    user = (await db.execute(select(User).where(User.phone == rider.phone))).scalar_one_or_none()
    if user is None:
        user = User(
            phone=rider.phone,
            full_name=rider.full_name,
            active_role=UserRole.RIDER,
            status=UserStatus.ACTIVE,
            basket_cap_kobo=await platform.default_basket_cap_kobo(db),
        )
        db.add(user)
        await db.flush()
        await roles.grant(db, user=user, role=UserRole.RIDER)  # rider-only: no customer side
    else:
        await roles.grant(db, user=user, role=UserRole.RIDER)  # refuses an admin / other staff role
        if not user.full_name:
            user.full_name = rider.full_name
    taken = (await db.execute(select(Rider).where(Rider.user_id == user.id))).scalar_one_or_none()
    if taken is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That account is already linked to another rider")
    rider.user_id = user.id
    await db.flush()
    return _rider_out(rider)


async def list_riders(db: AsyncSession) -> list[dict]:
    """The approved-rider roster behind the Riders admin screen."""
    result = await db.execute(select(Rider).order_by(Rider.created_at.desc()))
    return [_rider_out(r) for r in result.scalars().all()]


async def set_rider_status(db: AsyncSession, *, rider_id: uuid.UUID, status_: RiderStatus) -> dict:
    result = await db.execute(select(Rider).where(Rider.id == rider_id))
    rider = result.scalar_one_or_none()
    if rider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rider not found")
    rider.status = status_
    await db.flush()
    return _rider_out(rider)


async def set_rider_market(db: AsyncSession, *, rider_id: uuid.UUID, market_id: uuid.UUID | None) -> dict:
    """Which market a rider covers. A rider only hears about, and can only claim, ready orders in their market
    (riders.service.list_pool, hubs.service._notify_riders); None means every market. Jobs they already hold
    are not touched."""
    rider = (await db.execute(select(Rider).where(Rider.id == rider_id))).scalar_one_or_none()
    if rider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rider not found")
    if market_id is not None:
        exists = (await db.execute(select(Market.id).where(Market.id == market_id))).scalar_one_or_none()
        if exists is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")
    rider.market_id = market_id
    await db.flush()
    return _rider_out(rider)


async def clear_user_flag(db: AsyncSession, *, user_id: uuid.UUID) -> User:
    """Admin pardon: resets must_prepay, the non-payment count, and any
    FLAGGED/LOCKED status back to normal in one action.

    must_prepay normally clears itself the moment the customer completes a
    prepaid order (see payments.service) - this is the manual override for
    an admin judgment call, not a replacement for that automatic path.
    """
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    user.must_prepay = False
    user.non_payment_count = 0
    if user.status in (UserStatus.FLAGGED, UserStatus.LOCKED):
        user.status = UserStatus.ACTIVE
    await db.flush()
    return user


async def get_analytics(db: AsyncSession, *, days: int = 30) -> dict:
    """Everything here is computed straight from data the app already
    records (paid_at, company_share, agent_share, status, float ledger
    amounts) - deliberately nothing that isn't actually tracked, rather than
    approximate a metric with no real backing data.
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)

    # One query, all filtering/bucketing in Python - SQLite (tests) can't be
    # trusted to compare a naive stored datetime against an aware `since`
    # correctly (same reasoning as agent.service.get_summary, which filters
    # today/week in Python for the same reason), and at pilot scale this is
    # cheap either way.
    # Completed = delivered and confirmed, counted on the day it was delivered:
    # that's when the money is settled and the agent, rider and hub are paid.
    # Revenue is what Qyka keeps after those payouts (metrics/service.py defines
    # every figure once; this screen and the investor overview agree).
    from app.metrics.service import revenue_of

    all_paid_result = await db.execute(
        select(Order).where(
            Order.status.in_((OrderStatus.DELIVERED, OrderStatus.CLOSED)),
            Order.delivered_at.is_not(None),
        )
    )
    all_paid_orders = list(all_paid_result.scalars().all())

    volume: dict[str, int] = defaultdict(int)
    revenue: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for o in all_paid_orders:
        delivered_at = _aware(o.delivered_at)
        if delivered_at < since:
            continue
        day = delivered_at.date().isoformat()
        volume[day] += 1
        revenue[day] += revenue_of(o)
    volume_by_day = [{"date": d, "orders": c} for d, c in sorted(volume.items())]
    revenue_by_day = [{"date": d, "revenue": str(revenue[d])} for d in sorted(revenue)]

    # Agent + market activity are all-time, not windowed - lifetime totals,
    # same as the Agents screen's earnings_total.

    agents_result = await db.execute(select(Agent, User).join(User, User.id == Agent.user_id))
    by_agent: dict[uuid.UUID, list[Order]] = defaultdict(list)
    for o in all_paid_orders:
        if o.agent_id is not None:
            by_agent[o.agent_id].append(o)
    agent_activity = [
        {
            "agent_id": str(user.id),
            "phone": user.phone,
            "full_name": user.full_name,
            "completed_orders": len(by_agent.get(user.id, [])),
            "earnings": str(
                sum((o.agent_share for o in by_agent.get(user.id, [])), start=Decimal("0.00"))
            ),
        }
        for agent, user in agents_result.all()
    ]

    market_orders: dict[uuid.UUID, int] = defaultdict(int)
    for o in all_paid_orders:
        market_orders[o.market_id] += 1
    ledger_result = await db.execute(
        select(FloatLedger.market_id, FloatLedger.amount).where(FloatLedger.market_id.is_not(None))
    )
    market_turnover: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for market_id, amount in ledger_result.all():
        market_turnover[market_id] += amount
    market_activity = [
        {
            "market_id": str(mid),
            "orders": market_orders.get(mid, 0),
            "float_turnover": str(market_turnover.get(mid, Decimal("0.00"))),
        }
        for mid in set(market_orders) | set(market_turnover)
    ]

    # Completion/cancellation/non-payment rates - terminal statuses only, so
    # an order still in flight (hasn't reached an outcome yet) doesn't dilute
    # a rate that's meant to describe resolved orders.
    terminal_statuses = [
        OrderStatus.DELIVERED, OrderStatus.CLOSED, OrderStatus.CANCELLED,
        OrderStatus.CANCELLED_UNPAID, OrderStatus.DISPUTED,
    ]
    status_result = await db.execute(
        select(Order.status).where(Order.status.in_(terminal_statuses))
    )
    statuses = [s for (s,) in status_result.all()]
    rates = {
        "total_terminal": len(statuses),
        "completed": sum(1 for s in statuses if s in (OrderStatus.DELIVERED, OrderStatus.CLOSED)),
        "cancelled": sum(1 for s in statuses if s is OrderStatus.CANCELLED),
        "cancelled_unpaid": sum(1 for s in statuses if s is OrderStatus.CANCELLED_UNPAID),
        "disputed": sum(1 for s in statuses if s is OrderStatus.DISPUTED),
    }

    return {
        "volume_by_day": volume_by_day,
        "revenue_by_day": revenue_by_day,
        "agent_activity": agent_activity,
        "market_activity": market_activity,
        "rates": rates,
    }


# --- User detail, suspend/reactivate (soft delete) ---------------------------

async def get_user_detail(db: AsyncSession, *, user_id: uuid.UUID) -> dict:
    """Everything an admin needs to handle a support case for one user without
    touching the database: profile, wallet, recent transactions, recent orders."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")

    wallet_result = await db.execute(select(Wallet).where(Wallet.user_id == user_id))
    wallet = wallet_result.scalar_one_or_none()
    ledger: list[WalletLedger] = []
    if wallet is not None:
        ledger = (
            (
                await db.execute(
                    select(WalletLedger)
                    .where(WalletLedger.wallet_id == wallet.id)
                    .order_by(WalletLedger.seq.desc())
                    .limit(20)
                )
            )
            .scalars()
            .all()
        )

    orders_result = await db.execute(
        select(Order)
        .where((Order.customer_id == user_id) | (Order.agent_id == user_id))
        .order_by(Order.created_at.desc())
        .limit(20)
    )
    orders = orders_result.scalars().all()

    grants = [g for g in await roles.grants_for(db, user.id) if g.status is not GrantStatus.REVOKED]
    return {
        "id": str(user.id),
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        # What this account IS (the job they hold), not which app they have open.
        "role": roles.primary_role({g.role for g in grants}, user.active_role).value,
        "active_role": user.active_role.value,
        "roles": [{"role": g.role.value, "status": g.status.value} for g in grants],
        "status": user.status.value,
        "is_email_verified": user.is_email_verified,
        "is_phone_verified": user.is_phone_verified,
        "non_payment_count": user.non_payment_count,
        "must_prepay": user.must_prepay,
        "basket_cap_kobo": user.basket_cap_kobo,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "wallet_balance": str(wallet.balance) if wallet else "0.00",
        "wallet_ledger": [
            {
                "id": str(l.id),
                "direction": l.direction.value,
                "amount": str(l.amount),
                "balance_after": str(l.balance_after),
                "note": l.note,
                "order_id": str(l.order_id) if l.order_id else None,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in ledger
        ],
        "orders": [
            {
                "id": str(o.id),
                "status": o.status.value,
                "grand_total": str(o.grand_total),
                "as_customer": o.customer_id == user_id,
                "as_agent": o.agent_id == user_id,
                "created_at": o.created_at.isoformat() if o.created_at else None,
            }
            for o in orders
        ],
    }


async def suspend_user(db: AsyncSession, *, user_id: uuid.UUID, admin_id: uuid.UUID) -> User:
    """Soft delete: sign-in and every API call are refused immediately (see
    core/security.py::get_current_user), but the account and every order/
    wallet/payment record it's linked to stay intact. Reversible any time."""
    if user_id == admin_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't suspend your own account")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if await roles.has_active(db, user, UserRole.ADMIN):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Remove the admin instead of suspending them")
    user.status = UserStatus.SUSPENDED
    # Every device they're signed in on stops working now (get_current_user
    # also refuses a suspended user, but ending the sessions means a refresh
    # can't bring them back either).
    await auth_sessions.revoke_all(db, user.id, "suspended")
    await db.flush()
    return user


async def reactivate_user(db: AsyncSession, *, user_id: uuid.UUID) -> User:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.status is UserStatus.SUSPENDED:
        user.status = UserStatus.ACTIVE
    await db.flush()
    return user


# --- Wallet adjustments (manual credit/refund) --------------------------------

async def adjust_wallet(
    db: AsyncSession, *, user_id: uuid.UUID, direction: str, amount: Decimal, note: str
) -> Wallet:
    """Support tool: credit or debit a customer's wallet directly, with a
    mandatory note, instead of doing it with a database edit. Every call
    writes its own WalletLedger row (see wallet/service.py) so it's always
    visible in that customer's history, not a silent balance change."""
    if amount <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Amount must be positive")
    if not note or not note.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A note is required for a manual wallet adjustment")
    tagged_note = f"Admin adjustment: {note.strip()}"
    if direction == "credit":
        return await wallet_service.credit(db, user_id, amount, note=tagged_note)
    if direction == "debit":
        return await wallet_service.debit(db, user_id, amount, note=tagged_note)
    raise HTTPException(status.HTTP_400_BAD_REQUEST, "direction must be 'credit' or 'debit'")


# --- Vendor transfer visibility (JIT payouts) ---------------------------------

async def list_vendor_transfers(
    db: AsyncSession, *, only_failed: bool = False, limit: int = 100
) -> dict:
    """Every vendor payout attempt, newest first - so a failed one (money that
    never left, per jit/service.py::pay_vendor) is something an admin can see
    and act on directly, instead of it only ever showing up in a database query."""
    q = select(VendorTransfer).order_by(VendorTransfer.created_at.desc()).limit(limit)
    if only_failed:
        q = q.where(VendorTransfer.status == TransactionStatus.FAILED)
    rows = (await db.execute(q)).scalars().all()
    return {
        "transfers": [
            {
                "id": str(t.id),
                "order_id": str(t.order_id),
                "account_number": t.account_number,
                "bank_code": t.bank_code,
                "amount": str(t.amount),
                "fee": str(t.fee),
                "emtl": str(t.emtl),
                "reference": t.reference,
                "status": t.status.value,
                "photo_ref": t.photo_ref,
                "created_at": t.created_at.isoformat() if t.created_at else None,
            }
            for t in rows
        ]
    }


async def acknowledge_vendor_transfer(
    db: AsyncSession, *, transfer_id: uuid.UUID, note: str
) -> VendorTransfer:
    """Records that an admin has looked into a failed payout and how it was
    resolved (e.g. "agent re-sent it manually, ref vt_..."), without moving
    any money itself.

    A failed transfer can't be safely re-sent from here: the rail call in
    pay_vendor is only ever retried by the agent re-submitting the same items,
    because nothing records which order items a transfer was for until AFTER
    it succeeds - re-sending blind from the admin side risks paying the same
    items twice. This is the honest, safe action available today; a proper
    "resend this transfer" tool needs the item list preserved on failure too.
    """
    result = await db.execute(select(VendorTransfer).where(VendorTransfer.id == transfer_id))
    transfer = result.scalar_one_or_none()
    if transfer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transfer not found")
    if transfer.status is not TransactionStatus.FAILED:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only a failed transfer can be acknowledged")
    if not note or not note.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A note is required")
    transfer.photo_ref = f"[admin-acknowledged: {note.strip()}] {transfer.photo_ref or ''}".strip()
    await db.flush()
    return transfer


# --- Spending cap ---------------------------------------------------------

async def admin_raise_cap(db: AsyncSession, *, order_id: uuid.UUID, extra: Decimal) -> SpendingAuthorization:
    """Admin-side mirror of jit/routes.py::raise_cap - normally only the
    customer can approve a higher spending ceiling for their own order; this
    is the support override for when they've approved it by phone/chat instead."""
    if extra <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "extra must be positive")
    return await jit_service.raise_authorization(db, order_id, extra)


# --- Order cancel + refund --------------------------------------------------

async def admin_cancel_order(
    db: AsyncSession, *, order_id: uuid.UUID, refund_amount: Decimal, note: str
) -> Order:
    """Cancel an order from any non-terminal, pre-delivery state and refund a
    specific, admin-entered amount to the customer's wallet.

    The refund amount is never computed automatically: how much was actually
    collected can come from a wallet payment, a Paystack checkout, or a
    deposit, and getting that wrong is real money. The admin sees the order's
    deposit/payment fields (get_user_detail / the order detail endpoint) and
    enters the right figure, same as any manual refund a support agent makes
    elsewhere.
    """
    if not note or not note.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A note is required to cancel an order")
    if refund_amount < 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "refund_amount can't be negative")
    return await orders_service.admin_cancel_order(
        db, order_id=order_id, refund_amount=refund_amount, note=note.strip()
    )


# --- Hubs ------------------------------------------------------------------

_AT_HUB = (
    OrderStatus.DROPPED_AT_HUB,
    OrderStatus.RECEIVED_BY_HUB,
    OrderStatus.READY_FOR_PICKUP,
)


async def list_hubs(db: AsyncSession) -> list[dict]:
    """Every hub with its market, its shopkeeper and how many orders are
    sitting in it right now - the roster behind the Hubs admin screen."""
    rows = (await db.execute(
        select(Hub, Market, User)
        .join(Market, Market.id == Hub.market_id, isouter=True)
        .join(User, User.id == Hub.user_id, isouter=True)
        .order_by(Hub.created_at.desc())
    )).all()
    counts: dict[uuid.UUID, int] = defaultdict(int)
    at_hub = (await db.execute(
        select(Order.hub_id).where(Order.hub_id.is_not(None), Order.status.in_(_AT_HUB))
    )).scalars().all()
    for hub_id in at_hub:
        counts[hub_id] += 1
    return [
        {
            "id": str(hub.id),
            "name": hub.name,
            "is_active": hub.is_active,
            "market_id": str(hub.market_id),
            "market_name": market.name if market else None,
            "shopkeeper_name": user.full_name if user else None,
            "shopkeeper_phone": user.phone if user else None,
            "orders_at_hub": counts.get(hub.id, 0),
            # The shopkeeper's setup checklist in Qyka Hub: a hub takes no drop-offs until it's done.
            "setup_completed_at": hub.setup_completed_at.isoformat() if hub.setup_completed_at else None,
            "invite_sent_at": hub.invite_sent_at.isoformat() if hub.invite_sent_at else None,
            "is_live": hub.is_active and hub.setup_completed_at is not None,
            "created_at": hub.created_at.isoformat() if hub.created_at else None,
        }
        for hub, market, user in rows
    ]


async def update_hub(
    db: AsyncSession, *, hub_id: uuid.UUID, name: str | None, is_active: bool | None
) -> Hub:
    """Rename a hub (its name is what an agent picks from when a market has
    several) or switch it off/on. Switching off only stops NEW drop-offs
    going there - orders already at the hub carry on through it."""
    hub = (await db.execute(select(Hub).where(Hub.id == hub_id))).scalar_one_or_none()
    if hub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Hub not found")
    if name is not None:
        name = name.strip()
        if not name:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A hub needs a name")
        hub.name = name
    if is_active is not None:
        hub.is_active = is_active
    await db.flush()
    return hub


async def release_rider(db: AsyncSession, *, order_id: uuid.UUID) -> Order:
    """Put an order a rider claimed but never collected back in the pool.

    Only before the goods have left the hub: once they're out for delivery
    they're physically with the rider, and the fix is a call, then (if they're
    truly lost) the existing cancel-and-refund.
    """
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if order.status is not OrderStatus.READY_FOR_PICKUP or order.rider_id is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Only an order a rider has claimed but not collected can be released"
        )
    order.rider_id = None
    order.rider_claimed_at = None
    order.pickup_code = None
    await db.flush()
    return order
