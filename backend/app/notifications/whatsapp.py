"""Order updates on WhatsApp, through Meta's WhatsApp Cloud API.

A business can only start a WhatsApp conversation with a template Meta has approved, so every update goes out as the
one utility template `settings.whatsapp_template` (text in docs/whatsapp-setup.md):

    Hi {{1}}, an update on your Qyka order #{{2}}: {{3}} Open the Qyka app for details.

Only customers' order updates (CUSTOMER_KINDS) are sent, and only to someone who said yes (User.whatsapp_updates):
Meta requires their opt-in. Meta answers "accepted" straight away and says later, through the webhook, whether the
message was delivered or failed. A failed critical update (payment due, out for delivery) is then sent by SMS instead,
and a number that isn't on WhatsApp is marked so later updates go straight to SMS.

Best-effort like the rest of notifications/delivery.py: nothing here raises.
"""

import hashlib
import hmac
import logging
import re
import uuid
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.config import settings
from app.notifications import delivery, policy
from app.notifications.models import WhatsAppMessage

logger = logging.getLogger(__name__)

# Tests swap this for httpx.MockTransport so no real request is ever made.
_transport: httpx.AsyncBaseTransport | None = None

# The customer's order updates that go on WhatsApp. Chat, calls and anything for agents, riders or hubs stay in the
# apps. ("agent_changed" also goes to the agent under the same kind, so it isn't here.)
CUSTOMER_KINDS = frozenset({
    "agent_found",
    "item_unavailable",
    "item_overage",
    "overage_approval",
    "payment_due",
    "out_for_delivery",
    "rider_delivered",
    "order_cancelled",
    "payment_refunded",
})

# Meta's error for "this number can't get WhatsApp messages" (not on WhatsApp, or an old app).
UNREACHABLE_ERRORS = frozenset({131026})


def configured() -> bool:
    return bool(settings.whatsapp_access_token and settings.whatsapp_phone_number_id)


def wants_whatsapp(user: User, kind: str) -> bool:
    return (
        kind in CUSTOMER_KINDS
        and bool(user.phone)
        and user.whatsapp_updates is True
        and user.whatsapp_unreachable_at is None
    )


def _param(text: str) -> str:
    """Meta refuses template values with line breaks, tabs or long runs of spaces."""
    return re.sub(r"\s+", " ", text).strip()[:1000]


def _first_name(user: User) -> str:
    name = (user.full_name or "").strip().split(" ")[0]
    return name or "there"


async def _post_template(phone: str, params: list[str]) -> str | None:
    """Send the template; Meta's message id if it was accepted, else None."""
    payload = {
        "messaging_product": "whatsapp",
        "to": "".join(ch for ch in phone if ch.isdigit()),
        "type": "template",
        "template": {
            "name": settings.whatsapp_template,
            "language": {"code": settings.whatsapp_template_language},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": _param(p)} for p in params]}],
        },
    }
    url = f"{settings.whatsapp_base_url.rstrip('/')}/{settings.whatsapp_api_version}/{settings.whatsapp_phone_number_id}/messages"
    headers = {"Authorization": f"Bearer {settings.whatsapp_access_token}"}
    try:
        async with httpx.AsyncClient(timeout=10.0, transport=_transport) as client:
            response = await client.post(url, json=payload, headers=headers)
    except httpx.HTTPError as exc:
        logger.warning("WhatsApp send failed: %s", exc)
        return None
    if response.status_code >= 400:
        logger.warning("WhatsApp rejected a message: %s %s", response.status_code, response.text[:300])
        return None
    try:
        return response.json()["messages"][0]["id"]
    except (ValueError, KeyError, IndexError, TypeError):
        logger.warning("WhatsApp answered without a message id: %s", response.text[:300])
        return None


async def send(db: AsyncSession, user: User, *, kind: str, message: str, order_id: uuid.UUID | None) -> bool:
    """Send this update on WhatsApp if the person wants it there. True when Meta accepted it (the SMS is then held
    back; the webhook sends it after all if delivery fails)."""
    if not wants_whatsapp(user, kind):
        return False
    if not configured():
        logger.info("WhatsApp not configured; skipping %s", kind)
        return False
    order_ref = str(order_id)[:8].upper() if order_id else "update"
    wamid = await _post_template(user.phone, [_first_name(user), order_ref, message])
    if wamid is None:
        return False
    db.add(WhatsAppMessage(wamid=wamid, user_id=user.id, order_id=order_id, kind=kind, message=message, phone=user.phone))
    await db.flush()
    return True


def signature_ok(raw: bytes, header: str) -> bool:
    """Meta signs each webhook call: "sha256=" + HMAC-SHA256 of the raw body with the app secret."""
    if not settings.whatsapp_app_secret or not header.startswith("sha256="):
        return False
    expected = hmac.new(settings.whatsapp_app_secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))


_ORDER = {"sent": 1, "delivered": 2, "read": 3, "failed": 4}


async def handle_webhook(db: AsyncSession, event: dict) -> int:
    """Apply Meta's status reports to the messages we sent. Returns how many were updated."""
    updated = 0
    for entry in event.get("entry") or []:
        for change in entry.get("changes") or []:
            for st in (change.get("value") or {}).get("statuses") or []:
                if await _apply_status(db, st):
                    updated += 1
    return updated


async def _apply_status(db: AsyncSession, st: dict) -> bool:
    msg = (await db.execute(select(WhatsAppMessage).where(WhatsAppMessage.wamid == st.get("id")))).scalar_one_or_none()
    new = st.get("status")
    if msg is None or new not in _ORDER:
        return False
    # Reports can arrive out of order; never step back (a late "sent" after "read"), and a failure is final.
    if msg.status == "failed" or _ORDER[new] < _ORDER.get(msg.status, 0):
        return False
    msg.status = new
    if new == "failed":
        errors = st.get("errors") or [{}]
        msg.error_code = errors[0].get("code")
        user = (await db.execute(select(User).where(User.id == msg.user_id))).scalar_one_or_none()
        if user is not None and msg.error_code in UNREACHABLE_ERRORS:
            user.whatsapp_unreachable_at = datetime.now(timezone.utc)
        # The SMS this update would have had, now that WhatsApp couldn't deliver it.
        if user is not None and user.phone and policy.is_critical(msg.kind) and not msg.sms_fallback:
            msg.sms_fallback = await delivery.send_sms(user.phone, msg.kind, msg.message)
    await db.flush()
    return True
