"""Voice and video calls between an order's customer and its agent.

The sound and picture go through LiveKit: the room is the order id, so both people always land in the same room. Tokens are
made here, locally (an HMAC-signed JWT via LiveKit's server SDK), with no network call to LiveKit.

The `calls` table is how the two phones agree on what's happening: the caller starts a call (it rings: an instant push,
and the other phone also checks for incoming calls while the app is open), the other person answers or declines, and
either can hang up. A call nobody answers within RING_FOR counts as missed, and the person who missed it gets a
"Missed call" notification.
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from livekit import api as lk_api
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.calls.models import Call
from app.core.config import settings
from app.notifications import service as notifications

TOKEN_TTL = timedelta(hours=2)
RING_FOR = timedelta(seconds=45)
LIVE = ("ringing", "active")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(t: datetime | None) -> datetime | None:
    return t.replace(tzinfo=timezone.utc) if t is not None and t.tzinfo is None else t


def configured() -> bool:
    return bool(settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret)


def create_room_token(*, order_id: uuid.UUID, user: User) -> dict:
    if not configured():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "LiveKit isn't configured - set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET.",
        )
    room = str(order_id)
    token = (
        lk_api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(str(user.id))
        # The name the other side sees: never the phone number (the customer and agent don't get each other's numbers).
        .with_name(user.full_name or "Qyka")
        .with_grants(lk_api.VideoGrants(room_join=True, room=room, can_publish=True, can_subscribe=True))
        .with_ttl(TOKEN_TTL)
        .to_jwt()
    )
    return {"token": token, "url": settings.livekit_url, "room": room}


async def _miss(db: AsyncSession, call: Call, caller: User | None = None) -> None:
    call.status = "missed"
    call.ended_at = _now()
    if caller is None:
        caller = await db.get(User, call.caller_id)
    who = (caller.full_name or "").split(" ")[0] if caller and caller.full_name else "your agent"
    what = "Missed video call" if call.video else "Missed call"
    await notifications.send(db, user_id=call.callee_id, kind="call_missed", message=f"{what} from {who}.", order_id=call.order_id)


async def settle(db: AsyncSession, call: Call) -> Call:
    """A ringing call past RING_FOR is missed (checked whenever a call is read, so nothing has to sweep for it)."""
    if call.status == "ringing" and _now() - _aware(call.created_at) > RING_FOR:
        await _miss(db, call)
        await db.flush()
    return call


async def live_call_on(db: AsyncSession, order_id: uuid.UUID) -> Call | None:
    rows = (await db.execute(
        select(Call).where(Call.order_id == order_id, Call.status.in_(LIVE)).order_by(Call.created_at.desc())
    )).scalars().all()
    for c in rows:
        await settle(db, c)
    return next((c for c in rows if c.status in LIVE), None)


async def start(db: AsyncSession, *, order, user: User, video: bool = False) -> tuple[Call, bool]:
    """Ring the other person on the order. If a call is already ringing or live on this order, it's that call:
    returned with joined=True when it was the other person ringing you, so the app answers it instead."""
    if not configured():
        create_room_token(order_id=order.id, user=user)  # raises the 503
    other = order.agent_id if user.id == order.customer_id else order.customer_id
    if other is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no one to call on this order yet.")
    existing = await live_call_on(db, order.id)
    if existing is not None:
        if existing.callee_id == user.id and existing.status == "ringing":
            existing.status, existing.answered_at = "active", _now()
            await db.flush()
            return existing, True
        return existing, False
    call = Call(order_id=order.id, caller_id=user.id, callee_id=other, status="ringing", video=video, created_at=_now())
    db.add(call)
    await db.flush()
    return call, False


async def get_for(db: AsyncSession, call_id: uuid.UUID, user: User) -> Call:
    call = await db.get(Call, call_id)
    if call is None or user.id not in (call.caller_id, call.callee_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Call not found")
    return await settle(db, call)


async def answer(db: AsyncSession, call: Call, user: User) -> Call:
    if user.id != call.callee_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person being called can answer")
    if call.status != "ringing":
        raise HTTPException(status.HTTP_409_CONFLICT, "This call has already ended.")
    call.status, call.answered_at = "active", _now()
    await db.flush()
    return call


async def hang_up(db: AsyncSession, call: Call, user: User) -> Call:
    """Either person ends it: before it's answered, the caller giving up is a missed call and the callee turning it
    down is declined; after, it's simply ended."""
    if call.status == "ringing":
        if user.id == call.callee_id:
            call.status, call.ended_at = "declined", _now()
        else:
            await _miss(db, call, user)
    elif call.status == "active":
        call.status, call.ended_at = "ended", _now()
    await db.flush()
    return call


async def incoming(db: AsyncSession, user: User) -> Call | None:
    """The call ringing for this person right now, if any."""
    rows = (await db.execute(
        select(Call).where(Call.callee_id == user.id, Call.status == "ringing").order_by(Call.created_at.desc()).limit(3)
    )).scalars().all()
    for c in rows:
        await settle(db, c)
    return next((c for c in rows if c.status == "ringing"), None)


async def describe(db: AsyncSession, call: Call, viewer: User) -> dict:
    """The call as the app needs it: its state, and who's on the other end (name and photo, never the number)."""
    other_id = call.callee_id if viewer.id == call.caller_id else call.caller_id
    other = await db.get(User, other_id)
    return {
        "id": str(call.id),
        "order_id": str(call.order_id),
        "status": call.status,
        "video": call.video,
        "outgoing": viewer.id == call.caller_id,
        "created_at": _aware(call.created_at).isoformat() if call.created_at else None,
        "answered_at": _aware(call.answered_at).isoformat() if call.answered_at else None,
        "other": {
            "id": str(other_id),
            "full_name": other.full_name if other else None,
            "avatar_url": other.avatar_url if other else None,
        },
    }
