"""Staying signed in: sessions and refresh tokens.

Signing in (OTP or Google) starts a session and returns two tokens:

* an ACCESS token (a short JWT, 15 minutes) sent on every request. It carries
  who you are and which session it belongs to, nothing else.
* a REFRESH token (random, opaque, only its hash is stored) that swaps itself
  for a fresh pair when the access token runs out, and is rotated every time.

Because every request checks that its session is still alive, ending a
session (sign out, sign out everywhere, a suspension, a stolen token being
replayed) takes effect immediately, not when the token would have expired.
"""

import hashlib
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import AuthSession, User
from app.core.config import settings
from app.core.security import create_access_token

logger = logging.getLogger(__name__)

# A second use of the same refresh token within this many seconds is an app
# sending the request twice (two screens refreshing at once), not a theft.
RACE_SECONDS = 30
REFRESHES_PER_HOUR = 30


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(ts: datetime) -> datetime:
    """SQLite hands back naive datetimes even for timezone-aware columns."""
    return ts if ts.tzinfo is not None else ts.replace(tzinfo=timezone.utc)


def _hash(refresh_token: str) -> str:
    return hashlib.sha256(refresh_token.encode()).hexdigest()


def _unauthorized(detail: str = "Please sign in again") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


async def start(
    db: AsyncSession, *, user: User, client: str = "mobile", device_label: str | None = None
) -> tuple[AuthSession, str]:
    """Begin a session. Returns it and the plain refresh token (shown once)."""
    refresh = secrets.token_urlsafe(32)
    now = _now()
    session = AuthSession(
        id=uuid.uuid4(),
        user_id=user.id,
        refresh_hash=_hash(refresh),
        created_at=now,
        last_used_at=now,
        expires_at=now + timedelta(days=settings.refresh_token_slide_days),
        absolute_expires_at=now + timedelta(days=settings.refresh_token_max_days),
        device_label=(device_label or "").strip()[:120] or None,
        client=client if client in ("mobile", "web") else "mobile",
        refresh_count=0,
    )
    db.add(session)
    await db.flush()
    return session, refresh


def tokens_for(user: User, session: AuthSession, refresh: str) -> dict:
    return {
        "access_token": create_access_token(user, session_id=session.id),
        "refresh_token": refresh,
        "expires_in": settings.access_token_expire_minutes * 60,
        "session_id": str(session.id),
    }


async def issue(
    db: AsyncSession, *, user: User, client: str = "mobile", device_label: str | None = None
) -> dict:
    """Start a session and build the token response in one go."""
    session, refresh = await start(db, user=user, client=client, device_label=device_label)
    return tokens_for(user, session, refresh)


async def rotate(db: AsyncSession, refresh_token: str) -> tuple[User, AuthSession, str]:
    """Swap a refresh token for a new one. Raises 401 for anything wrong,
    revoking the whole session if an already-used token is replayed."""
    h = _hash(refresh_token or "")
    session = (await db.execute(select(AuthSession).where(AuthSession.refresh_hash == h))).scalar_one_or_none()

    if session is None:
        replayed = (await db.execute(select(AuthSession).where(AuthSession.previous_hash == h))).scalar_one_or_none()
        if replayed is None:
            raise _unauthorized()
        just_rotated = replayed.rotated_at is not None and (_now() - _aware(replayed.rotated_at)).total_seconds() < RACE_SECONDS
        if just_rotated:
            # The app (or two screens of it) sent the same request twice. The
            # newer token is already out there; don't punish, don't re-issue.
            raise _unauthorized("Session refresh already in progress")
        if replayed.revoked_at is None:
            # An old token coming back after it was replaced: someone has a
            # copy that isn't the app's. End the session; both must sign in again.
            replayed.revoked_at = _now()
            replayed.revoked_reason = "reuse_detected"
            await db.flush()
            logger.warning("refresh token reuse detected: session %s user %s", replayed.id, replayed.user_id)
            await db.commit()   # the request is about to fail; keep the revocation
        raise _unauthorized()

    if not session.is_live(session.user_id):
        raise _unauthorized()

    now = _now()
    window = session.refresh_window_started_at
    if window is None or (now - _aware(window)) > timedelta(hours=1):
        session.refresh_window_started_at = now
        session.refresh_count = 0
    if session.refresh_count >= REFRESHES_PER_HOUR:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many refreshes. Please wait a moment.")
    session.refresh_count += 1

    user = (await db.execute(select(User).where(User.id == session.user_id))).scalar_one_or_none()
    if user is None:
        raise _unauthorized()
    if user.status.value == "suspended":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended")

    new_refresh = secrets.token_urlsafe(32)
    session.previous_hash = session.refresh_hash
    session.refresh_hash = _hash(new_refresh)
    session.rotated_at = now
    session.last_used_at = now
    session.expires_at = min(now + timedelta(days=settings.refresh_token_slide_days), _aware(session.absolute_expires_at))
    await db.flush()
    return user, session, new_refresh


async def revoke(db: AsyncSession, session: AuthSession | None, reason: str) -> None:
    if session is not None and session.revoked_at is None:
        session.revoked_at = _now()
        session.revoked_reason = reason
        await db.flush()


async def revoke_all(db: AsyncSession, user_id: uuid.UUID, reason: str) -> int:
    result = await db.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=_now(), revoked_reason=reason)
    )
    if result.rowcount:
        # One direct UPDATE for every device, which the activity watcher can't see: log it here.
        from app.activity.recorder import log as activity_log
        activity_log(db, "auth.sign_out", f"Signed out on every device ({reason})", actor_id=user_id)
    await db.flush()
    return result.rowcount or 0


async def get(db: AsyncSession, session_id: uuid.UUID) -> AuthSession | None:
    return (await db.execute(select(AuthSession).where(AuthSession.id == session_id))).scalar_one_or_none()


async def active_for(db: AsyncSession, user_id: uuid.UUID) -> list[AuthSession]:
    rows = (await db.execute(
        select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .order_by(AuthSession.last_used_at.desc())
    )).scalars().all()
    return [s for s in rows if s.is_live(user_id)]


async def prune(db: AsyncSession, *, older_than_days: int = 30) -> int:
    """Delete sessions that ended (expired or revoked) long ago."""
    from sqlalchemy import delete, or_

    cutoff = _now() - timedelta(days=older_than_days)
    result = await db.execute(
        delete(AuthSession).where(or_(AuthSession.revoked_at < cutoff, AuthSession.absolute_expires_at < cutoff))
    )
    return result.rowcount or 0
