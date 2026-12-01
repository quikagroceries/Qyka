import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.calls import service
from app.activity.models import ActivityEvent
from app.core.database import get_db
from app.core.security import get_current_user
from app.orders.service import load_order_for_participant

router = APIRouter()


@router.post("/{order_id}/token")
async def get_call_token(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """A LiveKit token scoped to this order's room, for the order's
    customer or assigned agent only - same gating as chat."""
    order = await load_order_for_participant(db, order_id, user.id)
    token = service.create_room_token(order_id=order_id, user=user)
    # Calls aren't saved as rows, so the activity log is told directly that one was started.
    db.add(ActivityEvent(
        kind="call.started", summary="Started a call", actor_id=user.id,
        actor_role=user.active_role.value if user.active_role else None,
        order_id=order_id, market_id=getattr(order, "market_id", None), customer_id=getattr(order, "customer_id", None),
        agent_id=getattr(order, "agent_id", None), rider_id=getattr(order, "rider_id", None),
    ))
    return token
