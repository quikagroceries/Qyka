import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import service as admin_service
from app.agent_applications import forms, guarantors
from app.agent_applications.models import AgentApplication
from app.auth.models import User
from app.core import roles
from app.core.config import settings
from app.core.crypto import decrypt_json, encrypt_json
from app.kyc import service as kyc_service
from app.notifications import service as notif_service
from app.platform_settings import service as platform
from app.core.enums import (
    OPEN_APPLICATION_STATUSES, ApplicationKind, ApplicationStatus, GrantStatus, UserRole, UserStatus,
)
from app.core.phone import normalize_phone
from app.hubs.models import Hub
from app.markets.models import Market
from app.riders.models import Rider


async def _require_market(db: AsyncSession, market_id: uuid.UUID) -> None:
    market_result = await db.execute(select(Market).where(Market.id == market_id))
    if market_result.scalar_one_or_none() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")


async def _open_application(db: AsyncSession, user_id: uuid.UUID, kind: ApplicationKind) -> AgentApplication | None:
    return (await db.execute(
        select(AgentApplication).where(
            AgentApplication.user_id == user_id,
            AgentApplication.kind == kind,
            AgentApplication.status.in_(OPEN_APPLICATION_STATUSES),
        )
    )).scalars().first()


async def _check_cooldown(db: AsyncSession, user_id: uuid.UUID, kind: ApplicationKind) -> None:
    """After a rejection the person waits before applying again (owner setting)."""
    days = await platform.get(db, "application_reapply_cooldown_days")
    if not days:
        return
    last = (await db.execute(
        select(AgentApplication).where(
            AgentApplication.user_id == user_id,
            AgentApplication.kind == kind,
            AgentApplication.status == ApplicationStatus.REJECTED,
        ).order_by(AgentApplication.reviewed_at.desc())
    )).scalars().first()
    if last is None or last.reviewed_at is None:
        return
    reviewed = last.reviewed_at if last.reviewed_at.tzinfo else last.reviewed_at.replace(tzinfo=timezone.utc)
    again = reviewed + timedelta(days=int(days))
    if datetime.now(timezone.utc) < again:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"You can apply again on {again.strftime('%d %B %Y').lstrip('0')}"
        )


async def start(
    db: AsyncSession, *, user: User, kind: ApplicationKind, market_id: uuid.UUID | None
) -> tuple[AgentApplication, bool]:
    """Begin (or resume) an application as a DRAFT the app fills in and the
    server keeps. Idempotent: someone with an open application of this kind
    gets that one back (created=False), so a flaky sign-in can retry safely.
    Shopkeepers apply this way too, from the Qyka Hub app: a hub holds other
    people's goods, so the full form (ID, stall, two guarantors) is the only
    way in."""
    role = _ROLE_FOR_KIND[kind]
    existing = await _open_application(db, user.id, kind)
    if existing is not None:
        return existing, False
    if role in await roles.active_roles(db, user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, f"You're already {_ROLE_LABEL[kind]}")
    await roles.can_grant(db, user, role)   # refuses an admin, or someone in another staff role
    await _check_cooldown(db, user.id, kind)
    if market_id is not None:
        await _require_market(db, market_id)
    application = AgentApplication(
        kind=kind, user_id=user.id, full_name=user.full_name, phone=user.phone,
        market_id=market_id, status=ApplicationStatus.DRAFT,
    )
    db.add(application)
    await db.flush()
    return application, True


async def apply(
    db: AsyncSession, *, user: User, market_id: uuid.UUID, note: str | None
) -> AgentApplication:
    """The original one-step agent application from a signed-in customer's
    Settings (just a market and a note): goes straight to review, no form.
    Kept so the website keeps working; the app uses start() + the form."""
    held = await roles.held_roles(db, user.id)
    if UserRole.CUSTOMER not in await roles.active_roles(db, user.id) or held & (roles.STAFF_ROLES | {UserRole.ADMIN}):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Only customers can apply to become an agent"
        )
    await _require_market(db, market_id)

    if (await _open_application(db, user.id, ApplicationKind.AGENT)) is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "You already have a pending application"
        )
    await _check_cooldown(db, user.id, ApplicationKind.AGENT)

    application = AgentApplication(
        kind=ApplicationKind.AGENT,
        user_id=user.id,
        full_name=user.full_name,
        phone=user.phone,
        market_id=market_id,
        note=note,
        status=ApplicationStatus.PENDING,
        submitted_at=datetime.now(timezone.utc),
    )
    db.add(application)
    await db.flush()
    return application


async def get_owned(db: AsyncSession, *, user: User, application_id: uuid.UUID) -> AgentApplication:
    """The applicant's own application. Anyone else's is a plain 404."""
    app = (await db.execute(
        select(AgentApplication).where(AgentApplication.id == application_id)
    )).scalar_one_or_none()
    if app is None or app.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return app


def read_form(app: AgentApplication) -> forms.FormIn:
    data = decrypt_json(app.form_encrypted) if app.form_encrypted else {}
    return forms.FormIn.model_validate(data)


_EDITABLE = (ApplicationStatus.DRAFT, ApplicationStatus.CHANGES_REQUESTED)


async def save_form(
    db: AsyncSession, *, user: User, application_id: uuid.UUID, form: forms.FormIn
) -> AgentApplication:
    """Store the whole form (encrypted). The app sends everything every time,
    so this is idempotent. Half-finished is fine; sending in is stricter."""
    app = await get_owned(db, user=user, application_id=application_id)
    if app.status not in _EDITABLE:
        raise HTTPException(status.HTTP_409_CONFLICT, "This application is with our team now, so it can't be edited")
    # The applicant's number is the one they signed in with: it is filled in for them and can't be changed here.
    own = forms.ng_phone(user.phone)
    if own:
        if form.phone and forms.ng_phone(form.phone) != own:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"message": "Your phone number is the one you signed in with and can't be changed here",
                        "errors": {"phone": "This is the number you signed in with"}},
            )
        form.phone = own
    app.form_encrypted = encrypt_json(form.model_dump(mode="json"))
    for column, value in forms.summary_fields(app.kind, form).items():
        setattr(app, column, value)
    await db.flush()
    return app


def flags_left(app: AgentApplication) -> dict[str, str] | None:
    """The parts our team sent back that the applicant hasn't changed yet, with
    the reason for each (what the app still has to point them at)."""
    if not app.review_flags or app.status is not ApplicationStatus.CHANGES_REQUESTED:
        return None
    form = read_form(app)
    return {
        k: f.get("reason", "") for k, f in app.review_flags.items() if forms.fingerprint(form, k) == f.get("was")
    }


async def submit(db: AsyncSession, *, user: User, application_id: uuid.UUID) -> AgentApplication:
    app = await get_owned(db, user=user, application_id=application_id)
    if app.status not in _EDITABLE:
        raise HTTPException(status.HTTP_409_CONFLICT, "This application has already been sent in")
    form = read_form(app)
    uploads = await kyc_service.uploads_by_id(db, forms.upload_ids(form))
    errors = forms.validate_for_submit(
        app.kind, form, uploads=uploads, owner=user.id, own_phone=user.phone
    )
    # Whatever our team sent back has to actually be different now.
    for key, flag in (app.review_flags or {}).items():
        if key not in errors and forms.fingerprint(form, key) == flag.get("was"):
            errors[key] = f"Please change this: {flag.get('reason') or 'our team asked you to fix it'}"
    if errors:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"message": "A few details need fixing before you can send this in", "errors": errors},
        )
    for column, value in forms.summary_fields(app.kind, form).items():
        setattr(app, column, value)
    app.status = ApplicationStatus.PENDING
    app.submitted_at = datetime.now(timezone.utc)
    app.review_note = None
    app.review_flags = None
    await db.flush()
    return app


async def withdraw(db: AsyncSession, *, user: User, application_id: uuid.UUID) -> AgentApplication:
    app = await get_owned(db, user=user, application_id=application_id)
    if app.status not in OPEN_APPLICATION_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, "This application is already closed")
    app.status = ApplicationStatus.WITHDRAWN
    await db.flush()
    return app


async def admin_detail(db: AsyncSession, *, application_id: uuid.UUID) -> dict:
    """Everything an admin needs to review one application: the summary, the
    decrypted form, and a ten-minute viewing link for each private photo."""
    app = await _get_application(db, application_id)
    out: dict = {"application": app, "form": None, "documents": [], "guarantor_checks": None, "flaggable": []}
    if not app.form_encrypted:
        return out  # submitted before full forms existed: summary only
    out["flaggable"] = [{"key": k, "label": label} for k, label in forms.FLAGGABLE[app.kind]]
    form = read_form(app)
    out["form"] = form.model_dump(mode="json")
    out["guarantor_checks"] = await guarantors.checks(db, app.id, form)
    labelled: list[tuple[str, str | None]] = [
        ("address_proof", form.address_proof), ("id_document", form.id_document), ("selfie", form.selfie),
        ("guarantor_1_address_proof", form.guarantors[0].address_proof),
        ("guarantor_2_address_proof", form.guarantors[1].address_proof),
        ("licence_photo", form.vehicle.licence_photo), ("papers_photo", form.vehicle.papers_photo),
    ] + [(f"vehicle_photo:{angle}", ref) for angle, ref in form.vehicle.photos.items()]
    labelled += [(f"stall_photo:{angle}", ref) for angle, ref in form.stall.photos.items()]
    ids = []
    for _, ref in labelled:
        try:
            if ref:
                ids.append(uuid.UUID(ref))
        except ValueError:
            pass
    rows = await kyc_service.uploads_by_id(db, ids)
    for label, ref in labelled:
        try:
            row = rows.get(uuid.UUID(ref)) if ref else None
        except ValueError:
            row = None
        if row is not None and row.confirmed_at is not None:
            out["documents"].append({"id": str(row.id), "label": label, "purpose": row.purpose.value, "url": kyc_service.view_url(row)})
    return out


# The login role each kind of approved applicant ends up with.
_ROLE_FOR_KIND = {
    ApplicationKind.AGENT: UserRole.AGENT,
    ApplicationKind.RIDER: UserRole.RIDER,
    ApplicationKind.SHOPKEEPER: UserRole.SHOPKEEPER,
}
_ROLE_LABEL = {
    ApplicationKind.AGENT: "an agent",
    ApplicationKind.RIDER: "a rider",
    ApplicationKind.SHOPKEEPER: "a shopkeeper",
}

# E.164-ish after normalize_phone: "+" then 10-15 digits.
_PHONE_RE = re.compile(r"\+\d{10,15}")


def _clean(value: str | None) -> str | None:
    return (value or "").strip() or None


async def apply_public(
    db: AsyncSession,
    *,
    kind: ApplicationKind,
    full_name: str,
    phone: str,
    market_id: uuid.UUID | None,
    area: str | None,
    vehicle: str | None,
    note: str | None,
) -> AgentApplication:
    """Application from the public For Agents / For Riders pages - anyone,
    no account. Keyed on the (normalized) phone: that's who approval turns
    into an agent, and who the admin calls."""
    if kind is ApplicationKind.SHOPKEEPER:
        # A hub holds other people's goods: shopkeepers fill in the full form
        # (ID, stall photos, two guarantors) in the Qyka Hub app, never this
        # one-step website form.
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "To run a Qyka hub, apply in the Qyka Hub app",
        )
    phone = normalize_phone(phone)
    if not _PHONE_RE.fullmatch(phone):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a valid phone number")
    full_name = full_name.strip()
    area = _clean(area)
    if kind in (ApplicationKind.AGENT, ApplicationKind.SHOPKEEPER):
        if market_id is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "Pick the market you'd shop in"
                if kind is ApplicationKind.AGENT
                else "Pick the market your hub is in",
            )
        await _require_market(db, market_id)
    elif market_id is None and area is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Tell us the area you'd cover")
    elif market_id is not None:
        await _require_market(db, market_id)

    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is not None:
        held = await roles.held_roles(db, user.id)
        if UserRole.ADMIN in held:
            raise HTTPException(status.HTTP_409_CONFLICT, "This number can't be used to apply")
        if _ROLE_FOR_KIND[kind] in held:
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"This number is already {_ROLE_LABEL[kind]}"
            )
    if kind is ApplicationKind.RIDER:
        rider = (await db.execute(select(Rider).where(Rider.phone == phone))).scalar_one_or_none()
        if rider is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "This number is already a rider")

    pending = await db.execute(
        select(AgentApplication).where(
            AgentApplication.phone == phone,
            AgentApplication.kind == kind,
            AgentApplication.status == ApplicationStatus.PENDING,
        )
    )
    if pending.scalar_one_or_none() is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "There's already an application for this number - we'll be in touch",
        )

    application = AgentApplication(
        kind=kind,
        user_id=user.id if user is not None else None,
        full_name=full_name,
        phone=phone,
        market_id=market_id,
        area=area,
        vehicle=_clean(vehicle),
        note=_clean(note),
    )
    db.add(application)
    await db.flush()
    return application


async def list_my_applications(
    db: AsyncSession, *, user_id: uuid.UUID
) -> list[AgentApplication]:
    result = await db.execute(
        select(AgentApplication)
        .where(AgentApplication.user_id == user_id)
        .order_by(AgentApplication.created_at.desc())
    )
    return list(result.scalars().all())


async def list_applications(
    db: AsyncSession,
    *,
    status_filter: ApplicationStatus | None,
    kind: ApplicationKind | None = None,
) -> list[AgentApplication]:
    # Admins never see drafts (someone still typing); withdrawn ones only on request.
    stmt = select(AgentApplication).where(AgentApplication.status != ApplicationStatus.DRAFT)
    if status_filter is not None:
        stmt = stmt.where(AgentApplication.status == status_filter)
    else:
        stmt = stmt.where(AgentApplication.status != ApplicationStatus.WITHDRAWN)
    if kind is not None:
        stmt = stmt.where(AgentApplication.kind == kind)
    result = await db.execute(stmt.order_by(AgentApplication.created_at.desc()))
    return list(result.scalars().all())


async def _get_application(
    db: AsyncSession, application_id: uuid.UUID
) -> AgentApplication:
    result = await db.execute(
        select(AgentApplication).where(AgentApplication.id == application_id)
    )
    application = result.scalar_one_or_none()
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return application


async def _account_for(db: AsyncSession, application: AgentApplication) -> User:
    """The account an approved agent application promotes: the applicant's
    own if they applied signed in, else whoever owns that phone - created
    now if nobody does, so their first OTP sign-in lands straight in the
    agent app. An existing account keeps its customer side; a created one
    is agent-only."""
    if application.user_id is not None:
        user = (await db.execute(select(User).where(User.id == application.user_id))).scalar_one()
    else:
        user = (await db.execute(select(User).where(User.phone == application.phone))).scalar_one_or_none()
    if user is None:
        # Applied as an agent, never registered as a customer: no customer
        # grant until they register (POST /auth/me/register-customer). The
        # role grant itself is made by the caller (approve).
        user = User(
            phone=application.phone,
            full_name=application.full_name,
            active_role=UserRole.CUSTOMER,
            status=UserStatus.ACTIVE,
            basket_cap_kobo=await platform.default_basket_cap_kobo(db),
        )
        db.add(user)
        await db.flush()
    # One staff role per account (and admins stand alone): can_grant refuses
    # an admin, or someone already in another staff role.
    await roles.can_grant(db, user, _ROLE_FOR_KIND[application.kind])
    if not user.full_name and application.full_name:
        user.full_name = application.full_name
    application.user_id = user.id
    return user


async def approve(
    db: AsyncSession, *, application_id: uuid.UUID, admin: User, override_reason: str | None = None
) -> AgentApplication:
    application = await _get_application(db, application_id)
    if application.status is not ApplicationStatus.PENDING:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Application has already been reviewed"
        )
    # A full registration needs both guarantors confirmed by phone (older one-step and website applications have none).
    if application.form_encrypted:
        await guarantors.require_confirmed(
            db, application_id=application.id, form=read_form(application), override_reason=override_reason, admin=admin,
        )

    user = await _account_for(db, application)
    if application.kind is ApplicationKind.AGENT:
        await admin_service.promote_to_agent(
            db, user_id=user.id, market_id=application.market_id,
            by=admin, application_id=application.id,
        )
    elif application.kind is ApplicationKind.RIDER:
        existing = await db.execute(select(Rider).where(Rider.phone == application.phone))
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "This number is already a rider")
        await roles.grant(db, user=user, role=UserRole.RIDER, by=admin, application_id=application.id)
        db.add(Rider(
            user_id=user.id,
            full_name=application.full_name or application.phone,
            phone=application.phone,
            area=application.area,
            vehicle=application.vehicle,
            market_id=application.market_id,
            application_id=application.id,
        ))
    else:
        market = (await db.execute(
            select(Market).where(Market.id == application.market_id)
        )).scalar_one_or_none()
        if market is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found")
        if (await db.execute(select(Hub).where(Hub.user_id == user.id))).scalar_one_or_none() is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "That person already runs a hub")
        stall = read_form(application).stall.name if application.form_encrypted else None
        await roles.grant(db, user=user, role=UserRole.SHOPKEEPER, by=admin, application_id=application.id)
        # Not live yet: the shopkeeper finishes the setup checklist in Qyka Hub first (Hub.setup_completed_at).
        db.add(Hub(
            market_id=market.id,
            user_id=user.id,
            name=(stall or f"{market.name} Hub")[:120],
        ))
    application.status = ApplicationStatus.APPROVED
    application.reviewed_by = admin.id
    application.reviewed_at = datetime.now(timezone.utc)
    application.review_note = None
    await db.flush()
    await notif_service.send(
        db, user_id=user.id, kind="application_approved",
        message=(
            "You're approved! Open Qyka Hub to set up your hub - it starts taking orders once that's done."
            if application.kind is ApplicationKind.SHOPKEEPER
            else f"You're approved! Your {application.kind.value} account is ready - open Qyka to get started."
        ),
    )
    return application


def _app_name(application: AgentApplication) -> str:
    """Where the applicant follows their registration: hubs have their own app."""
    return "Qyka Hub" if application.kind is ApplicationKind.SHOPKEEPER else "Qyka"


def _need_reason(note: str | None, what: str) -> str:
    note = (note or "").strip()
    if len(note) < 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Say {what} (a short note is required)")
    return note


async def request_changes(
    db: AsyncSession,
    *,
    application_id: uuid.UUID,
    admin: User,
    note: str | None,
    fields: dict[str, str] | None = None,
) -> AgentApplication:
    """Send an application back: the applicant sees what to fix (the exact parts,
    each with a reason, and/or a note), edits, and sends it in again."""
    application = await _get_application(db, application_id)
    if application.status is not ApplicationStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only an application waiting for review can be sent back")
    if application.user_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This applicant has no account to edit from - reject it or approve it")

    flags: dict[str, dict] = {}
    if fields:
        if not application.form_encrypted:
            raise HTTPException(status.HTTP_409_CONFLICT, "This application has no form to point at - write a note instead")
        allowed = dict(forms.FLAGGABLE[application.kind])
        unknown = [k for k in fields if k not in allowed]
        if unknown:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Not a part of this form: {', '.join(unknown)}")
        form = read_form(application)
        for key, reason in fields.items():
            reason = (reason or "").strip()
            if len(reason) < 3:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_ENTITY, f"Say what's wrong with \"{allowed[key]}\""
                )
            flags[key] = {"reason": reason[:300], "was": forms.fingerprint(form, key)}

    note = (note or "").strip() or None
    if not flags:
        note = _need_reason(note, "what needs fixing")
    application.status = ApplicationStatus.CHANGES_REQUESTED
    application.review_note = note
    application.review_flags = flags or None
    application.reviewed_by = admin.id
    application.reviewed_at = datetime.now(timezone.utc)
    await db.flush()
    count = len(flags)
    what = f"{count} thing{'s' if count != 1 else ''}" if count else "a couple of things"
    await notif_service.send(
        db, user_id=application.user_id, kind="application_changes_requested",
        message=(
            f"We need you to fix {what} on your registration. Open Qyka Hub and we'll take you straight there."
            if application.kind is ApplicationKind.SHOPKEEPER
            else f"We need you to fix {what} on your registration. Open Qyka, go to Edit profile, and we'll take you straight there."
        ),
    )
    return application


async def reject(
    db: AsyncSession, *, application_id: uuid.UUID, admin: User, note: str | None = None
) -> AgentApplication:
    application = await _get_application(db, application_id)
    if application.status not in (ApplicationStatus.PENDING, ApplicationStatus.CHANGES_REQUESTED):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Application has already been reviewed"
        )
    # A reason is required for anyone who filled in the full form (they see
    # it); the older one-step applications can still be turned down bare.
    if application.form_encrypted or application.status is ApplicationStatus.CHANGES_REQUESTED or note:
        application.review_note = _need_reason(note, "why")
    application.status = ApplicationStatus.REJECTED
    application.reviewed_by = admin.id
    application.reviewed_at = datetime.now(timezone.utc)
    await db.flush()
    if application.user_id is not None:
        await notif_service.send(
            db, user_id=application.user_id, kind="application_rejected",
            message=f"We couldn't approve your registration this time. Open {_app_name(application)} to see why.",
        )
    return application


async def record_guarantor_call(
    db: AsyncSession, *, application_id: uuid.UUID, admin: User, slot: int, outcome: str, note: str | None
) -> dict:
    application = await _get_application(db, application_id)
    if not application.form_encrypted:
        raise HTTPException(status.HTTP_409_CONFLICT, "This application has no guarantors to call")
    if application.status is not ApplicationStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Calls are recorded while an application is awaiting review")
    form = read_form(application)
    await guarantors.record_call(db, application_id=application.id, form=form, slot=slot, outcome=outcome, note=note, admin=admin)
    return await guarantors.checks(db, application.id, form)


async def guarantor_status_for_owner(db: AsyncSession, *, user: User, application_id: uuid.UUID) -> dict:
    """What the applicant may see: whether each guarantor has been confirmed. No names, notes or who called."""
    application = await get_owned(db, user=user, application_id=application_id)
    if not application.form_encrypted:
        return {"guarantors": [], "all_confirmed": False}
    return await guarantors.checks(db, application.id, read_form(application), internal=False)
