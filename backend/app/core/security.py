"""JWT creation/verification and the current-user dependency.

Route handlers that need an authenticated user depend on `get_current_user`.
Role-gating (agent-only, admin-only endpoints) builds on top of this via
`require_role`.
"""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import AuthSession, RoleGrant, User
from app.core.config import settings
from app.core.enums import ApplicationKind, ApplicationStatus, GrantStatus, UserStatus
from app.core.database import get_db
from app.core.logging import user_id_var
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


def _kid(key: str) -> str:
    """A short fingerprint of a signing key, put in the token header so we
    know which key to verify with after a rotation (never the key itself)."""
    return hashlib.sha256(key.encode()).hexdigest()[:8]


def _verification_keys() -> list[str]:
    previous = [k.strip() for k in settings.jwt_previous_secrets.split(",") if k.strip()]
    return [settings.jwt_secret, *previous]


def decode_token(token: str) -> dict:
    """Verify an access token against the current signing key, or a previous
    one still allowed for verification. Raises JWTError if none fit."""
    try:
        kid = jwt.get_unverified_header(token).get("kid")
    except JWTError:
        raise
    keys = _verification_keys()
    ordered = [k for k in keys if _kid(k) == kid] + [k for k in keys if _kid(k) != kid]
    last: JWTError | None = None
    for key in ordered:
        try:
            return jwt.decode(token, key, algorithms=[settings.jwt_algorithm])
        except JWTError as exc:
            last = exc
    raise last or JWTError("no signing key")


def create_access_token(user: User, session_id: uuid.UUID | None = None) -> str:
    """A signed-in token proves WHO someone is, and which session it belongs
    to - nothing more. No role claim, so a role being granted, suspended or
    revoked takes effect on the very next request instead of when the token
    expires (permissions are read from role_grants on every call - see
    require_role). Because every request also checks its session, signing out
    or a suspension ends it immediately too.

    Admins have no session: they sign in with a password, get a one-hour
    token (`adm`) and sign in again after. Admins are exclusive (can_grant
    never mixes admin with another role), so active_role is reliably admin
    for them - and a wrong guess here could only change a lifetime, never
    grant access (admin endpoints still need an admin RoleGrant).
    """
    is_admin = user.active_role is UserRole.ADMIN
    minutes = settings.admin_token_expire_minutes if is_admin else settings.access_token_expire_minutes
    now = datetime.now(timezone.utc)
    # `jti` makes every token unique, even two minted in the same second.
    payload: dict = {
        "sub": str(user.id), "typ": "access", "jti": secrets.token_hex(8),
        "iat": now, "exp": now + timedelta(minutes=minutes),
    }
    if session_id is not None:
        payload["sid"] = str(session_id)
    elif is_admin:
        payload["adm"] = True
    return jwt.encode(
        payload, settings.jwt_secret, algorithm=settings.jwt_algorithm, headers={"kid": _kid(settings.jwt_secret)}
    )


async def _user_for_token(db: AsyncSession, token: str) -> User | None:
    """The user a bearer token belongs to, or None if the token is bad:
    unsigned/expired, not an access token, or its session has ended."""
    try:
        payload = decode_token(token)
        user_id = uuid.UUID(payload["sub"])
    except (JWTError, KeyError, ValueError):
        return None
    if payload.get("typ") != "access":
        return None
    sid = payload.get("sid")
    if sid is not None:
        try:
            session = (await db.execute(select(AuthSession).where(AuthSession.id == uuid.UUID(sid)))).scalar_one_or_none()
        except ValueError:
            return None
        if session is None or not session.is_live(user_id):
            return None
    elif not payload.get("adm"):
        return None  # a non-admin token with no session (e.g. from before sessions existed)
    return (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()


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
    user = await _user_for_token(db, creds.credentials)
    if user is None:
        raise cred_exc
    if user.status is UserStatus.SUSPENDED:
        # Unlike LOCKED (checked only at login), this must also cut off a
        # token issued before the suspension - an admin soft-delete has to
        # take effect immediately, not just block the next sign-in.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended")
    if (holder := user_id_var.get()) is not None:
        holder["id"] = str(user.id)  # so this request's log line says who it was (an id, never a name or number)
        # ...and the activity log (app/activity/recorder.py) which job they were acting in.
        holder["role"] = user.active_role.value if user.active_role else None
    return user


async def get_current_user_optional(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Like get_current_user, but returns None when no/invalid token (public routes)."""
    if creds is None:
        return None
    return await _user_for_token(db, creds.credentials)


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
