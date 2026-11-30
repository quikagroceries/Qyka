import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.database import get_db
from app.core.security import get_current_user
from app.notifications.models import Notification
from app.notifications import push
from app.notifications.schemas import NotificationOut, PushTokenIn, PushTokenOutIn

router = APIRouter()


@router.get("", response_model=list[NotificationOut])
async def my_notifications(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Notification]:
    result = await db.execute(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
    )
    return list(result.scalars().all())


@router.post("/push-token", status_code=204)
async def register_push_token(
    body: PushTokenIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """The app's Expo push token for this phone, sent after every sign-in (and on start)."""
    await push.register(db, user_id=user.id, token=body.token, app=body.app, platform=body.platform)


@router.post("/push-token/remove", status_code=204)
async def remove_push_token(body: PushTokenOutIn, db: AsyncSession = Depends(get_db)) -> None:
    """Sent on sign-out, so this phone stops getting that person's notifications. No sign-in needed: it races the
    sign-out itself, and only the phone knows its token (all anyone could do with it is stop pushes to that phone)."""
    await push.unregister(db, token=body.token)


@router.post("/read-all", status_code=204)
async def mark_all_read(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )


@router.post("/{notification_id}/read", response_model=NotificationOut)
async def mark_read(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Notification:
    result = await db.execute(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == user.id
        )
    )
    note = result.scalar_one_or_none()
    if note is None:
        raise HTTPException(404, "Notification not found")
    note.is_read = True
    await db.flush()
    return note
