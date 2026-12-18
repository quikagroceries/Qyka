"""Push notifications: every in-app notification also goes to the person's
phones, through Expo's push service (which hands it to Firebase Cloud
Messaging on Android and Apple's service on iPhone - the Firebase and Apple
credentials live in the Expo project, set up with `eas credentials`).

Sent by the background worker (job "send_push"), not by the request that made
the notification, so a slow push service never slows the app down. Each
notification is dealt with once (`Notification.pushed_at`); ones older than
PUSH_WITHIN are skipped rather than sent late. A token Expo reports as no
longer registered (the app was uninstalled) is forgotten.
"""

import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.notifications.models import Notification, PushToken

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
PUSH_WITHIN = timedelta(minutes=30)
CHUNK = 100  # Expo's limit per request
TITLE = {"qyka": "Qyka", "hub": "Qyka Hub"}

# Tests swap this for httpx.MockTransport so no real request is ever made.
_transport: httpx.AsyncBaseTransport | None = None


async def register(db: AsyncSession, *, user_id, token: str, app: str, platform: str) -> None:
    """Remember this phone for this person. A token already known (the phone
    changed hands, or someone else signed in on it) moves to them."""
    row = (await db.execute(select(PushToken).where(PushToken.token == token))).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if row is None:
        db.add(PushToken(user_id=user_id, token=token, app=app, platform=platform, last_seen_at=now))
    else:
        row.user_id, row.app, row.platform, row.last_seen_at = user_id, app, platform, now
    await db.flush()


async def unregister(db: AsyncSession, *, token: str) -> None:
    await db.execute(delete(PushToken).where(PushToken.token == token))


async def tokens_for(db: AsyncSession, user_id) -> list[str]:
    return list((await db.execute(select(PushToken.token).where(PushToken.user_id == user_id))).scalars())


async def send_now(
    tokens: list[str], *, title: str, body: str, data: dict, channel: str = "default", category: str | None = None
) -> None:
    """Push straight away, for the few things that can't wait for the worker's next round (an incoming call rings
    for under a minute). Run it after the response (a background task), with tokens read in the request. Never raises."""
    if not tokens:
        return
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if settings.expo_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_access_token}"
    msgs = [{"to": t, "title": title, "body": body, "sound": "default", "channelId": channel, "priority": "high", "data": data} for t in tokens]
    if category:
        # The buttons the app set up under this name (an incoming call's Answer and Decline).
        for m in msgs:
            m["categoryId"] = category
    try:
        async with httpx.AsyncClient(timeout=10, transport=_transport) as client:
            r = await client.post(EXPO_PUSH_URL, json=msgs, headers=headers)
            if r.status_code >= 400:
                logger.warning("Expo push refused: %s %s", r.status_code, r.text[:200])
    except httpx.HTTPError as exc:
        logger.warning("Expo push failed: %s", exc)


async def send_pending(db: AsyncSession) -> int:
    """The worker job: push every notification not dealt with yet. Returns how many were sent to at least one phone."""
    now = datetime.now(timezone.utc)
    notes = (await db.execute(
        select(Notification).where(Notification.pushed_at.is_(None)).order_by(Notification.created_at).limit(settings.jobs_batch_size)
    )).scalars().all()
    if not notes:
        return 0
    tokens: dict = defaultdict(list)
    for t in (await db.execute(select(PushToken).where(PushToken.user_id.in_({n.user_id for n in notes})))).scalars():
        tokens[t.user_id].append(t)

    messages, sent = [], 0
    for n in notes:
        created = n.created_at if n.created_at and n.created_at.tzinfo else (n.created_at or now).replace(tzinfo=timezone.utc)
        n.pushed_at = now
        if now - created > PUSH_WITHIN or not tokens.get(n.user_id):
            continue
        sent += 1
        for t in tokens[n.user_id]:
            messages.append({
                "to": t.token,
                "title": TITLE.get(t.app, "Qyka"),
                "body": n.message,
                "sound": "default",
                "channelId": "default",
                "priority": "high",
                "data": {"notification_id": str(n.id), "kind": n.kind, "order_id": str(n.order_id) if n.order_id else None},
            })

    gone: set[str] = set()
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if settings.expo_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_access_token}"
    async with httpx.AsyncClient(timeout=15, transport=_transport) as client:
        for i in range(0, len(messages), CHUNK):
            chunk = messages[i:i + CHUNK]
            try:
                r = await client.post(EXPO_PUSH_URL, json=chunk, headers=headers)
                tickets = r.json().get("data", []) if r.status_code < 400 else []
                if r.status_code >= 400:
                    logger.warning("Expo push refused a batch: %s %s", r.status_code, r.text[:200])
            except (httpx.HTTPError, ValueError) as exc:
                # Not retried: a late "your order is here" is worse than none, and the in-app list still has it.
                logger.warning("Expo push failed: %s", exc)
                continue
            for msg, ticket in zip(chunk, tickets):
                if ticket.get("status") == "error" and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                    gone.add(msg["to"])
    if gone:
        await db.execute(delete(PushToken).where(PushToken.token.in_(gone)))
    await db.flush()
    return sent
