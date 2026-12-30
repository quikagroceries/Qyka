import uuid

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.activity.models import ActivityEvent
from app.auth.models import User
from app.calls import service
from app.core.database import get_db
from app.core.security import get_current_user
from app.notifications import push
from app.orders.service import load_order_for_participant

router = APIRouter()


class StartCallIn(BaseModel):
    video: bool = False


def _log(db: AsyncSession, order, user: User, kind: str, summary: str) -> None:
    # Calls are recorded in the activity log too, so support can see that a call happened (never what was said).
    db.add(ActivityEvent(
        kind=kind, summary=summary, actor_id=user.id,
        actor_role=user.active_role.value if user.active_role else None,
        order_id=order.id, market_id=getattr(order, "market_id", None), customer_id=getattr(order, "customer_id", None),
        agent_id=getattr(order, "agent_id", None), rider_id=getattr(order, "rider_id", None),
    ))


@router.post("/{order_id}/token")
async def get_call_token(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """A LiveKit token for this order's room, for the order's customer or assigned agent only (same gating as chat).
    Kept for older app versions; new ones use /start and /answer, which also ring the other phone."""
    order = await load_order_for_participant(db, order_id, user.id)
    token = service.create_room_token(order_id=order_id, user=user)
    _log(db, order, user, "call.started", "Started a call")
    return token


@router.post("/{order_id}/start")
async def start_call(
    order_id: uuid.UUID,
    background: BackgroundTasks,
    body: StartCallIn | None = None,  # older app versions send nothing: a voice call
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Ring the other person on this order, and get the token to join the call. If they were already ringing you,
    this answers their call instead (both tapped call at once)."""
    order = await load_order_for_participant(db, order_id, user.id)
    video = body.video if body else False
    call, joined = await service.start(db, order=order, user=user, video=video)
    if call.caller_id == user.id and call.status == "ringing" and not joined:
        _log(db, order, user, "call.started", "Started a video call" if call.video else "Started a call")
        first = (user.full_name or "").split(" ")[0] or "Qyka"
        tokens = await push.tokens_for(db, call.callee_id)
        background.add_task(
            push.send_now, tokens,
            title=f"{first} is video calling" if call.video else f"{first} is calling", body="Tap to answer the call on Qyka.",
            data={"kind": "call", "call_id": str(call.id), "order_id": str(order.id)}, channel="calls_ring", category="call",
        )
    return {"call": await service.describe(db, call, user), **service.create_room_token(order_id=order.id, user=user)}


@router.get("/incoming")
async def incoming_call(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """The call ringing for you right now, or null. The app checks this while it's open, as well as on the push."""
    call = await service.incoming(db, user)
    return {"call": await service.describe(db, call, user) if call else None}


@router.get("/{call_id}")
async def get_call(call_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Where a call is up to: the caller checks this to know when it's been answered, declined or ended."""
    call = await service.get_for(db, call_id, user)
    return {"call": await service.describe(db, call, user)}


@router.post("/{call_id}/answer")
async def answer_call(call_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    call = await service.get_for(db, call_id, user)
    await service.answer(db, call, user)
    return {"call": await service.describe(db, call, user), **service.create_room_token(order_id=call.order_id, user=user)}


@router.post("/{call_id}/end")
async def end_call(call_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Hang up, decline, or give up ringing: whichever fits where the call is."""
    call = await service.get_for(db, call_id, user)
    await service.hang_up(db, call, user)
    return {"call": await service.describe(db, call, user)}
