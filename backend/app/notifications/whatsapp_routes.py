"""Meta's WhatsApp webhook: delivery reports for the order updates we send (notifications/whatsapp.py).

Set it up in the Meta app (docs/whatsapp-setup.md) with this URL, WHATSAPP_VERIFY_TOKEN as the verify token, and the
"messages" field subscribed.
"""

import hmac
import json

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.notifications import whatsapp

router = APIRouter()


@router.get("/whatsapp")
async def verify(
    mode: str = Query("", alias="hub.mode"),
    token: str = Query("", alias="hub.verify_token"),
    challenge: str = Query("", alias="hub.challenge"),
) -> Response:
    """Meta's one-time check when the webhook is set up: echo the challenge if the verify token is ours."""
    if mode == "subscribe" and settings.whatsapp_verify_token and hmac.compare_digest(token, settings.whatsapp_verify_token):
        return PlainTextResponse(challenge)
    return Response(status_code=status.HTTP_403_FORBIDDEN)


@router.post("/whatsapp")
async def receive(request: Request, db: AsyncSession = Depends(get_db)) -> Response:
    """Delivery reports. Only calls signed with our app secret are trusted."""
    raw = await request.body()
    if not whatsapp.signature_ok(raw, request.headers.get("x-hub-signature-256", "")):
        return Response(status_code=status.HTTP_401_UNAUTHORIZED)
    try:
        event = json.loads(raw or b"{}")
    except ValueError:
        return Response(status_code=status.HTTP_400_BAD_REQUEST)
    await whatsapp.handle_webhook(db, event)
    # Always 200 once verified, so Meta stops retrying.
    return Response(status_code=status.HTTP_200_OK)
