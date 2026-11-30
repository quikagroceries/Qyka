import uuid

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.chat import service
from app.chat.schemas import ConversationOut, MessageIn, MessageOut
from app.core.database import get_db
from app.core.etag import json_with_etag, not_modified
from app.core.security import get_current_user

router = APIRouter()
# Mounted at /chat (see main.py): the inbox is per-user, not per-order.
conversations_router = APIRouter()


@router.post("/{order_id}/messages", response_model=MessageOut, status_code=201)
async def post_message(
    order_id: uuid.UUID,
    body: MessageIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MessageOut:
    return await service.send_message(
        db, order_id=order_id, sender_id=user.id,
        text=body.text, image_url=body.image_url,
        photo=body.model_dump(include={"photo_taken_at", "photo_latitude", "photo_longitude", "photo_accuracy_m"}),
    )


@router.get("/{order_id}/messages", response_model=list[MessageOut])
async def get_messages(
    order_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """Polled every few seconds by an open chat. When nothing new has been
    sent, answers 304 from a one-line count query - no messages loaded or
    serialized (core/etag.py)."""
    version = await service.messages_version(db, order_id=order_id, user_id=user.id)
    unchanged = not_modified(request, version)
    if unchanged is not None:
        return unchanged
    messages = await service.list_messages(db, order_id=order_id, user_id=user.id)
    return json_with_etag(request, [MessageOut.model_validate(m) for m in messages], etag=version)


@router.post("/{order_id}/messages/read", status_code=204)
async def mark_chat_read(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """The caller has now seen this order's chat up to this moment."""
    await service.mark_read(db, order_id=order_id, user_id=user.id)


@conversations_router.get("/conversations", response_model=list[ConversationOut])
async def my_conversations(
    as_role: str | None = Query(default=None, pattern="^(customer|agent)$"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ConversationOut]:
    """The messages inbox for the logged-in customer or agent. `as_role` keeps
    the two apart for someone who is both (see service.list_conversations)."""
    return await service.list_conversations(db, user_id=user.id, as_role=as_role)
