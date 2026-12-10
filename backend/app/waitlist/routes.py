"""The app launch list: people who want to hear when Qyka / Qyka Hub is in
the App Store and Google Play. Public sign-up (no account), read by owners."""

import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.phone import normalize_phone
from app.waitlist.models import AppWaitlist

router = APIRouter()
admin_router = APIRouter(route_class=AuditedRoute)

_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
_PHONE = re.compile(r"^\+\d{10,15}$")


class WaitlistIn(BaseModel):
    contact: str = Field(..., min_length=5, max_length=254)
    app: Literal["qyka", "hub"] = "qyka"
    platform: Literal["android", "ios"] | None = None
    # Optional, so the short "Coming soon" slip (contact only) keeps working.
    name: str | None = Field(None, max_length=80)
    city: str | None = Field(None, max_length=60)
    role: Literal["customer", "agent", "rider"] | None = None

    @field_validator("name", "city")
    @classmethod
    def _blank_is_none(cls, v: str | None) -> str | None:
        v = " ".join(v.split()) if v else None
        return v or None


def _clean(raw: str) -> tuple[str, str]:
    raw = raw.strip()
    if "@" in raw:
        email = raw.lower()
        if not _EMAIL.match(email):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That doesn't look like an email address")
        return email, "email"
    try:
        phone = normalize_phone(raw)
    except HTTPException:
        phone = ""
    if not _PHONE.match(phone):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a phone number or an email address")
    return phone, "phone"


@router.post("", status_code=204)
async def join(body: WaitlistIn, db: AsyncSession = Depends(get_db)) -> None:
    """Add a contact to the launch list. Joining again (same contact, same app)
    is a quiet no-op, so the form never reveals who is already on it."""
    contact, kind = _clean(body.contact)
    existing = (await db.execute(
        select(AppWaitlist).where(AppWaitlist.contact == contact, AppWaitlist.app == body.app)
    )).scalar_one_or_none()
    details = {"platform": body.platform, "name": body.name, "city": body.city, "role": body.role}
    if existing is None:
        db.add(AppWaitlist(contact=contact, kind=kind, app=body.app, **details))
    else:
        # Only fill in what's missing: anyone can type any contact, so a second
        # sign-up must never overwrite what the first one said.
        for field, value in details.items():
            if value and not getattr(existing, field):
                setattr(existing, field, value)
    await db.flush()


_CITY_MIN = 3   # a city shows publicly only once this many people named it, so no one is singled out


@router.get("/stats")
async def stats(db: AsyncSession = Depends(get_db)) -> dict:
    """Public numbers for the website: how many people are waiting for the Qyka
    app, and the cities most of them are in. Counts only, never contacts."""
    total = (await db.execute(
        select(func.count()).select_from(AppWaitlist).where(AppWaitlist.app == "qyka")
    )).scalar_one()
    city_key = func.lower(func.trim(AppWaitlist.city))
    rows = (await db.execute(
        select(city_key, func.count())
        .where(AppWaitlist.app == "qyka", AppWaitlist.city.is_not(None))
        .group_by(city_key)
        .having(func.count() >= _CITY_MIN)
        .order_by(func.count().desc(), city_key)
        .limit(5)
    )).all()
    return {"total": total, "cities": [{"city": c.title(), "count": n} for c, n in rows]}


@admin_router.get("")
async def launch_list(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin(owner_only=True)),
) -> dict:
    """Everyone waiting for the apps, newest first, with counts - to tell them at launch."""
    rows = (await db.execute(select(AppWaitlist).order_by(AppWaitlist.created_at.desc()))).scalars().all()
    counts = dict((await db.execute(select(AppWaitlist.app, func.count()).group_by(AppWaitlist.app))).all())
    return {
        "counts": {"qyka": counts.get("qyka", 0), "hub": counts.get("hub", 0)},
        "entries": [
            {"contact": r.contact, "kind": r.kind, "app": r.app, "platform": r.platform,
             "name": r.name, "city": r.city, "role": r.role,
             "created_at": r.created_at.isoformat() if r.created_at else None}
            for r in rows
        ],
    }
