"""Two-factor sign-in for admins: a 6-digit code from an authenticator app
(Google Authenticator, Microsoft Authenticator, Authy...) after the password.

* TOTP (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), written out here
  rather than pulled in as a dependency - it is twenty lines. A code is
  accepted for the step before and after too (phone clocks drift), and never
  twice (`totp_last_step`).
* The secret is encrypted at rest with the same key as KYC data.
* Ten one-time recovery codes, stored only as hashes, for a lost phone.
* Five wrong codes lock 2FA for fifteen minutes (a 6-digit code is guessable
  without a limit). A super admin can reset someone's 2FA.
* Between the password and the code the admin holds a short-lived
  "challenge" token. It is signed like an access token but typed
  "admin_2fa", so it is useless anywhere else (security._user_for_token only
  accepts typ "access").
"""

import base64
import hashlib
import hmac
import json
import secrets
import struct
import time
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.config import settings
from app.core.crypto import decrypt_json, encrypt_json
from app.core.security import decode_token

ISSUER = "Qyka Admin"
STEP_SECONDS = 30
CHALLENGE_MINUTES = 10
MAX_FAILURES = 5
LOCK_MINUTES = 15
RECOVERY_CODES = 10


# --- TOTP -------------------------------------------------------------------------------


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()  # 32 chars, no padding


def _code_at(secret: str, step: int) -> str:
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{number:06d}"


def code_now(secret: str) -> str:
    """The current code (tests use it to play the authenticator app)."""
    return _code_at(secret, int(time.time() // STEP_SECONDS))


def _match(secret: str, code: str, last_step: int | None) -> int | None:
    """The step `code` is right for (now, or one step either side), unless that step was already used."""
    code = "".join(ch for ch in code if ch.isdigit())
    if len(code) != 6:
        return None
    now = int(time.time() // STEP_SECONDS)
    for step in (now - 1, now, now + 1):
        if (last_step is None or step > last_step) and hmac.compare_digest(_code_at(secret, step), code):
            return step
    return None


def otpauth_url(secret: str, email: str) -> str:
    """What the setup QR code holds: adding it to an authenticator app names the entry "Qyka Admin (email)"."""
    label = quote(f"{ISSUER}:{email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(ISSUER)}&digits=6&period={STEP_SECONDS}"


def seal(secret: str) -> str:
    return encrypt_json({"s": secret})


def secret_of(user: User) -> str | None:
    return decrypt_json(user.totp_secret_encrypted)["s"] if user.totp_secret_encrypted else None


# --- recovery codes -----------------------------------------------------------------------

_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # no 0/o, 1/l/i


def _hash(code: str) -> str:
    return hashlib.sha256(code.replace("-", "").replace(" ", "").lower().encode()).hexdigest()


def new_recovery_codes(user: User) -> list[str]:
    """Fresh codes (replacing any old ones). Shown once; only their hashes are kept."""
    codes = ["".join(secrets.choice(_ALPHABET) for _ in range(4)) + "-" + "".join(secrets.choice(_ALPHABET) for _ in range(4))
             for _ in range(RECOVERY_CODES)]
    user.totp_recovery = json.dumps([_hash(c) for c in codes])
    return codes


def recovery_codes_left(user: User) -> int:
    return len(json.loads(user.totp_recovery)) if user.totp_recovery else 0


def _use_recovery(user: User, code: str) -> bool:
    hashes = json.loads(user.totp_recovery) if user.totp_recovery else []
    h = _hash(code)
    if h not in hashes:
        return False
    hashes.remove(h)
    user.totp_recovery = json.dumps(hashes)
    return True


# --- checking a code ----------------------------------------------------------------------


def _locked(user: User) -> None:
    until = user.totp_locked_until
    if until is not None:
        until = until if until.tzinfo else until.replace(tzinfo=timezone.utc)
        if until > datetime.now(timezone.utc):
            minutes = max(1, int((until - datetime.now(timezone.utc)).total_seconds() // 60) + 1)
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"Too many wrong codes. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
            )


async def check(db: AsyncSession, user: User, code: str, *, allow_recovery: bool = True) -> None:
    """Accept a code from the app (or, if allowed, a recovery code) or refuse it.
    A refusal is counted and committed before raising, so the lock holds."""
    _locked(user)
    secret = secret_of(user)
    step = _match(secret, code, user.totp_last_step) if secret else None
    if step is not None:
        user.totp_last_step = step
    elif not (allow_recovery and user.totp_enabled_at and _use_recovery(user, code)):
        user.totp_failures = (user.totp_failures or 0) + 1
        if user.totp_failures >= MAX_FAILURES:
            user.totp_failures = 0
            user.totp_locked_until = datetime.now(timezone.utc) + timedelta(minutes=LOCK_MINUTES)
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code isn't right. Check the app and try again.")
    user.totp_failures = 0
    user.totp_locked_until = None


def enable(user: User) -> list[str]:
    """Switch 2FA on (the pending secret was just proved) and hand back the recovery codes."""
    user.totp_enabled_at = datetime.now(timezone.utc)
    return new_recovery_codes(user)


def reset(user: User) -> None:
    """Off, secret and recovery codes gone. Where 2FA is required they set it up again at next sign-in."""
    user.totp_secret_encrypted = None
    user.totp_enabled_at = None
    user.totp_recovery = None
    user.totp_last_step = None
    user.totp_failures = 0
    user.totp_locked_until = None


# --- the step between password and code ---------------------------------------------------


def challenge(user: User, mode: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user.id), "typ": "admin_2fa", "mode": mode, "iat": now,
               "exp": now + timedelta(minutes=CHALLENGE_MINUTES)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


async def from_challenge(db: AsyncSession, token: str) -> tuple[User, str]:
    expired = HTTPException(status.HTTP_401_UNAUTHORIZED, "Your sign-in timed out. Enter your password again.")
    try:
        payload = decode_token(token)
        user_id = uuid.UUID(payload["sub"])
    except (JWTError, KeyError, ValueError):
        raise expired
    if payload.get("typ") != "admin_2fa" or payload.get("mode") not in ("code", "setup"):
        raise expired
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise expired
    return user, payload["mode"]
