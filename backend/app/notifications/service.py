"""Notification service - the single entry point the rest of the app calls at
trigger points (payment due, out for delivery, item unavailable...).

Tiered delivery (rules in notifications/policy.py):
  - in-app: every notification the user wants becomes a row in their feed
    (the bell) - free, and covers them anywhere in the app while it's open.
  - WhatsApp: a customer's order updates, if they said yes to WhatsApp
    (notifications/whatsapp.py).
  - off-app: the critical kinds (payment_due, out_for_delivery) also go out
    by email and SMS (notifications/delivery.py), so they reach a user whose
    app is closed. The SMS is held back when the update went on WhatsApp; if
    WhatsApp then can't deliver it, the webhook sends the SMS after all.
A user's Settings toggles silence non-critical kinds entirely; critical kinds
ignore them - you can mute offers and chatter, never "your payment is due".
"""

import asyncio
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.notifications import delivery, policy, whatsapp
from app.notifications.models import Notification


async def send(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    kind: str,
    message: str,
    order_id: uuid.UUID | None = None,
) -> Notification | None:
    """Returns the in-app notification, or None when the user has turned this
    kind's category off (then nothing is sent on any channel)."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is not None and not policy.wants(user, kind):
        return None

    note = Notification(user_id=user_id, order_id=order_id, kind=kind, message=message)
    db.add(note)
    await db.flush()

    on_whatsapp = user is not None and await whatsapp.send(db, user, kind=kind, message=message, order_id=order_id)
    if user is not None and policy.is_critical(kind):
        await delivery.send_off_app(user, kind, message, sms=not on_whatsapp)

    return note


async def notify_admins(
    db: AsyncSession, *, kind: str, message: str, order_id: uuid.UUID | None = None, email: bool = False
) -> int:
    """The same notification to every active admin (in the app, and pushed to their phone). Returns how many.
    `email` also emails them: the admin website has no bell, so anything that can't wait needs it."""
    from app.auth.models import RoleGrant
    from app.core.enums import GrantStatus, UserRole

    admin_ids = (await db.execute(
        select(RoleGrant.user_id).where(RoleGrant.role == UserRole.ADMIN, RoleGrant.status == GrantStatus.ACTIVE)
    )).scalars().all()
    for admin_id in set(admin_ids):
        await send(db, user_id=admin_id, kind=kind, message=message, order_id=order_id)
    if email:
        addresses = (await db.execute(
            select(User.email).where(User.id.in_(set(admin_ids)), User.email.is_not(None))
        )).scalars().all()
        await asyncio.gather(*(delivery.send_email(a, kind, message) for a in addresses))
    return len(set(admin_ids))
