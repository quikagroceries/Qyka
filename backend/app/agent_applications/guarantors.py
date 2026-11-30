"""Confirming guarantors by phone.

We don't ask guarantors to fill in anything. Our team rings each one, asks whether they know the applicant and
agree to stand for them, and records the outcome here. Approving a full registration needs BOTH guarantors confirmed
on the numbers currently on the form; an admin may go ahead without, but only with a written reason that is kept.
"""

import uuid

from fastapi import HTTPException, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_applications import forms
from app.agent_applications.guarantor_models import CONFIRMED, DECLINED, NO_ANSWER, OVERRIDE, GuarantorCall
from app.auth.models import User

OUTCOMES = (CONFIRMED, DECLINED, NO_ANSWER)


def _form_guarantors(form: forms.FormIn | None) -> list[dict]:
    """The two guarantors on the form, as (slot, name, normalised phone)."""
    out = []
    for i in (1, 2):
        g = form.guarantors[i - 1] if form is not None and len(form.guarantors) >= i else None
        out.append({"slot": i, "name": g.name if g else None, "phone": forms.ng_phone(g.phone) if g and g.phone else None,
                    "relationship": g.relationship if g else None})
    return out


async def _calls(db: AsyncSession, application_id: uuid.UUID) -> list[GuarantorCall]:
    return list((await db.execute(
        select(GuarantorCall).where(GuarantorCall.application_id == application_id).order_by(GuarantorCall.created_at.asc())
    )).scalars().all())


async def checks(db: AsyncSession, application_id: uuid.UUID, form: forms.FormIn | None, *, internal: bool = True) -> dict:
    """Where each guarantor stands. `internal=False` is what the applicant may see: statuses only, no notes or names."""
    calls = await _calls(db, application_id)
    admins = {}
    if internal:
        ids = {c.called_by for c in calls if c.called_by}
        if ids:
            admins = {u.id: (u.full_name or u.email or "Admin") for u in (await db.execute(select(User).where(User.id.in_(ids)))).scalars().all()}
    guarantors = []
    for g in _form_guarantors(form):
        mine = [c for c in calls if c.slot == g["slot"] and c.phone == g["phone"]]   # calls to the number that is there now
        latest = mine[-1] if mine else None
        standing = {CONFIRMED: "confirmed", DECLINED: "declined", NO_ANSWER: "unreachable"}.get(latest.outcome, "to_call") if latest else "to_call"
        item = {"slot": g["slot"], "status": standing, "attempts": len(mine)}
        if internal:
            item.update({
                "name": g["name"], "phone": g["phone"], "relationship": g["relationship"],
                "last_note": latest.note if latest else None,
                "last_called_at": latest.created_at if latest else None,
                "last_called_by": admins.get(latest.called_by) if latest else None,
                "calls": [{"outcome": c.outcome, "note": c.note, "at": c.created_at, "by": admins.get(c.called_by)} for c in mine],
            })
        guarantors.append(item)
    override = next((c for c in reversed(calls) if c.outcome == OVERRIDE), None)
    out = {"guarantors": guarantors, "all_confirmed": all(g["status"] == "confirmed" for g in guarantors)}
    if internal:
        out["override"] = {"reason": override.note, "at": override.created_at, "by": admins.get(override.called_by)} if override else None
    return out


async def record_call(
    db: AsyncSession, *, application_id: uuid.UUID, form: forms.FormIn | None, slot: int, outcome: str, note: str | None, admin: User,
) -> None:
    if slot not in (1, 2):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such guarantor")
    if outcome not in OUTCOMES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Outcome must be confirmed, declined or no_answer")
    note = (note or "").strip() or None
    if outcome == DECLINED and (note is None or len(note) < 3):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say what they told you (they declined or don't know the applicant)")
    phone = _form_guarantors(form)[slot - 1]["phone"]
    if phone is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This guarantor has no valid phone number on the form")
    db.add(GuarantorCall(application_id=application_id, slot=slot, phone=phone, outcome=outcome, note=note, called_by=admin.id))
    await db.flush()


async def require_confirmed(
    db: AsyncSession, *, application_id: uuid.UUID, form: forms.FormIn | None, override_reason: str | None, admin: User,
) -> bool:
    """The approval gate. Returns True when it went ahead on an override (so the caller can audit it)."""
    state = await checks(db, application_id, form)
    if state["all_confirmed"]:
        return False
    reason = " ".join((override_reason or "").split())
    if not reason:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={"message": "Both guarantors must be confirmed by phone before approving", "code": "guarantors_not_confirmed", "guarantors": jsonable_encoder(state["guarantors"])},
        )
    if len(reason) < 8:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Explain why you are approving without both guarantors confirmed")
    db.add(GuarantorCall(application_id=application_id, slot=0, phone=None, outcome=OVERRIDE, note=reason, called_by=admin.id))
    await db.flush()
    return True
