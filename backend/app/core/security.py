"""JWT creation/verification and the current-user dependency.

Route handlers that need an authenticated user depend on `get_current_user`.
Role-gating (agent-only, admin-only endpoints) builds on top of this via
`require_role`.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import RoleGrant, User
from app.core.config import settings
from app.core.enums import ApplicationKind, ApplicationStatus, GrantStatus, UserStatus
from app.core.database import get_db
from app.core.enums import UserRole

# Login is a custom phone+OTP flow, not OAuth2 password grant, so the docs
# "Authorize" button just needs a plain bearer-token field.
# auto_error=False so a missing header surfaces as our own 401 below, not
# HTTPBearer's default 403 (which would break the "missing token" contract).
bearer_scheme = HTTPBearer(auto_error=False)

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return _pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _pwd_context.verify(password, password_hash)


def create_access_token(user: User) -> str:
    """A signed-in token proves WHO someone is, nothing more: no role claim,
    so a role being granted, suspended or revoked takes effect on the very
    next request instead of when the token expires (permissions are read from
    role_grants on every call - see require_role).

    The one thing it does look at is how long the token lasts. Admins are
    exclusive (can_grant never mixes admin with another role), so for them
    active_role is always admin - and a wrong guess here could only shorten
    or lengthen a lifetime, never grant access.
    """
    minutes = (
        settings.admin_token_expire_minutes
        if user.active_role is UserRole.ADMIN
        else settings.access_token_expire_minutes
    )
    expire = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    payload = {"sub": str(user.id), "exp": expire}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if creds is None:
        raise cred_exc
    try:
        payload = jwt.decode(
            creds.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
        )
        user_id = payload.get("sub")
        if user_id is None:
            raise cred_exc
    except JWTError:
        raise cred_exc

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if user is None:
        raise cred_exc
    if user.status is UserStatus.SUSPENDED:
        # Unlike LOCKED (checked only at login), this must also cut off a
        # token issued before the suspension - an admin soft-delete has to
        # take effect immediately, not just block the next sign-in.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended")
    return user


async def get_current_user_optional(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Like get_current_user, but returns None when no/invalid token (public routes)."""
    if creds is None:
        return None
    try:
        payload = jwt.decode(
            creds.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
        )
        user_id = payload.get("sub")
        if user_id is None:
            return None
    except JWTError:
        return None

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    return result.scalar_one_or_none()


async def get_customer_user(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> User:
    """get_current_user, for the customer-side entry points (placing an
    order, funding the wallet): refuses someone who has no active customer
    grant - an agent or rider who never registered as a customer."""
    result = await db.execute(
        select(RoleGrant.id).where(
            RoleGrant.user_id == user.id,
            RoleGrant.role == UserRole.CUSTOMER,
            RoleGrant.status == GrantStatus.ACTIVE,
        )
    )
    if result.first() is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Register as a customer to shop",
        )
    return user


# What a refused request tells the app, besides the words: a machine-readable
# reason in this header, so the app can show the right locked state.
REASON_HEADER = "X-Qyka-Reason"

_KIND_FOR_ROLE = {
    UserRole.AGENT: ApplicationKind.AGENT,
    UserRole.RIDER: ApplicationKind.RIDER,
    UserRole.SHOPKEEPER: ApplicationKind.SHOPKEEPER,
}


def _forbidden(detail: str, reason: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN, detail=detail, headers={REASON_HEADER: reason}
    )


async def _explain_refusal(
    db: AsyncSession, user: User, grants: list[RoleGrant], roles: tuple[UserRole, ...]
) -> HTTPException:
    """Why someone without an active grant was turned away: paused, still
    being reviewed, or simply not that kind of user."""
    from app.agent_applications.models import AgentApplication

    for g in grants:
        if g.role in roles and g.status is GrantStatus.SUSPENDED:
            word = g.role.value
            return _forbidden(f"Your {word} account is paused. Contact support.", "role_suspended")
    kinds = [_KIND_FOR_ROLE[r] for r in roles if r in _KIND_FOR_ROLE]
    if kinds:
        result = await db.execute(
            select(AgentApplication.status).where(
                AgentApplication.user_id == user.id,
                AgentApplication.kind.in_(kinds),
                AgentApplication.status.in_(
                    (ApplicationStatus.PENDING, ApplicationStatus.DRAFT, ApplicationStatus.CHANGES_REQUESTED)
                ),
            )
        )
        open_statuses = set(result.scalars().all())
        if ApplicationStatus.PENDING in open_statuses:
            return _forbidden("Your application is still being reviewed", "application_pending")
        if open_statuses:
            return _forbidden("Finish your registration to unlock this", "registration_incomplete")
    return _forbidden("Insufficient permissions", "forbidden")


def require_role(*roles: UserRole):
    """Dependency factory: gate an endpoint to people holding an ACTIVE grant
    for at least one of `roles`. The grant is read fresh from the database on
    every request, so suspending a role cuts it off immediately."""

    async def checker(
        user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> User:
        result = await db.execute(select(RoleGrant).where(RoleGrant.user_id == user.id))
        grants = list(result.scalars().all())
        active = {g.role for g in grants if g.status is GrantStatus.ACTIVE}
        if not active.intersection(roles):
            raise await _explain_refusal(db, user, grants, roles)
        # An admin on a temporary password can sign in, but can't use a
        # single admin endpoint until they set their own (POST
        # /admin/me/password, which depends on get_current_user instead).
        if user.must_change_password:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Password change required",
            )
        return user

    # Lets tests (and tooling) see which roles a route is guarded by.
    checker.roles = roles
    return checker
