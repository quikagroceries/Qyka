import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.database import get_db
from app.core.security import get_current_user
from app.tracking import service

router = APIRouter()


@router.get("/{order_id}/tracking")
async def order_tracking(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The customer's live map: where their rider is, the road route to their door and Google's live-traffic
    arrival time. Only for the order's own customer, and only while it's out for delivery (`live` is false
    otherwise). Ask again every `refresh_in_s` seconds."""
    return await service.get_tracking(db, user=user, order_id=order_id)
