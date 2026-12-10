"""The owners' daily waitlist email: who joined since the last one.

Runs as the hourly job "waitlist_digest" (jobs/registry.py) but sends at most
once a day, from 08:00 Lagos time. Each sign-up is marked `reported_at` once it
has gone out, so a worker restart or a second run never sends it twice, and a
day the email couldn't be sent rolls into the next day's. Quiet days send nothing.
"""

from collections import Counter
from datetime import datetime, timedelta, timezone
from html import escape

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.core.enums import AdminLevel, UserStatus
from app.notifications.delivery import send_composed_email
from app.waitlist.models import AppWaitlist

LAGOS = timezone(timedelta(hours=1))  # West Africa Time, no daylight saving
SEND_FROM_HOUR = 8
MAX_ROWS = 200  # more than this in a day: the email lists the first 200 and points at the admin page

_ROLE = {"customer": "Shopper", "agent": "Agent", "rider": "Rider"}
_APP = {"qyka": "Qyka", "hub": "Qyka Hub"}


def _today_send_time(now: datetime) -> datetime:
    local = now.astimezone(LAGOS)
    return local.replace(hour=SEND_FROM_HOUR, minute=0, second=0, microsecond=0)


def _compose(rows: list[AppWaitlist], total: int) -> tuple[str, str, str]:
    n = len(rows)
    subject = f"Qyka waitlist: {n} new sign-up{'s' if n != 1 else ''}"
    roles = Counter(_ROLE.get(r.role or "", "Didn't say") for r in rows)
    cities = Counter((r.city or "Didn't say").strip().title() for r in rows)
    summary = [
        f"{n} new since the last email. {total} waiting in total.",
        "By role: " + ", ".join(f"{k} {v}" for k, v in roles.most_common()),
        "By city: " + ", ".join(f"{k} {v}" for k, v in cities.most_common(8)),
    ]
    shown = rows[:MAX_ROWS]

    def line(r: AppWaitlist) -> list[str]:
        return [r.name or "-", r.contact, r.city or "-", _ROLE.get(r.role or "", "-"), _APP.get(r.app, r.app)]

    text = "\n".join(summary) + "\n\n" + "\n".join(" | ".join(line(r)) for r in shown)
    if n > MAX_ROWS:
        text += f"\n...and {n - MAX_ROWS} more."
    text += "\n\nEveryone is in Admin > Waitlist."

    cell = "padding:6px 8px;border-top:1px solid #EEE;font-size:13px;"
    head = "".join(f'<th style="{cell}text-align:left;color:#777;">{h}</th>' for h in ("Name", "Contact", "City", "Wants to", "App"))
    body = "".join(
        "<tr>" + "".join(f'<td style="{cell}">{escape(v)}</td>' for v in line(r)) + "</tr>" for r in shown
    )
    more = f"<p>…and {n - MAX_ROWS} more.</p>" if n > MAX_ROWS else ""
    html = (
        '<div style="font-family:Arial,Helvetica,sans-serif;color:#1A1A1A;max-width:640px;">'
        f"<h2 style=\"margin:0 0 12px;\">{escape(subject)}</h2>"
        + "".join(f"<p style=\"margin:4px 0;\">{escape(s)}</p>" for s in summary)
        + f'<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:16px;"><tr>{head}</tr>{body}</table>'
        + more
        + '<p style="margin-top:16px;color:#777;">Everyone is in Admin &gt; Waitlist.</p></div>'
    )
    return subject, text, html


async def send_daily_digest(db: AsyncSession, *, now: datetime | None = None) -> int:
    """Email every owner the sign-ups not yet reported. Returns how many went out (0 if none, or not today yet)."""
    now = now or datetime.now(timezone.utc)
    send_time = _today_send_time(now)
    if now < send_time:
        return 0
    last_sent = (await db.execute(select(func.max(AppWaitlist.reported_at)))).scalar_one_or_none()
    if last_sent is not None and last_sent.tzinfo is None:
        last_sent = last_sent.replace(tzinfo=timezone.utc)  # stored in UTC; some drivers drop the zone on max()
    if last_sent is not None and last_sent >= send_time:
        return 0  # already went out today

    rows = (await db.execute(
        select(AppWaitlist).where(AppWaitlist.reported_at.is_(None)).order_by(AppWaitlist.created_at)
    )).scalars().all()
    if not rows:
        return 0

    owners = (await db.execute(
        select(User.email).where(
            User.admin_level.in_([AdminLevel.OWNER, AdminLevel.SUPER]),
            User.status == UserStatus.ACTIVE,
            User.email.is_not(None),
        )
    )).scalars().all()
    if not owners:
        return 0

    total = (await db.execute(select(func.count()).select_from(AppWaitlist))).scalar_one()
    subject, text, html = _compose(list(rows), total)
    sent = False
    for email in owners:
        sent = await send_composed_email(email, "waitlist_digest", subject, text, html) or sent
    if not sent:
        return 0  # nothing reached anyone: keep them for the next run

    await db.execute(
        update(AppWaitlist).where(AppWaitlist.id.in_([r.id for r in rows])).values(reported_at=now)
    )
    return len(rows)
