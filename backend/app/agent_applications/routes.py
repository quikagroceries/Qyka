import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_applications import forms, service
from app.agent_applications.schemas import (
    AgentApplicationOut,
    ApplicationDetailOut,
    ApproveIn,
    GuarantorCallIn,
    ApplyAgentIn,
    PublicApplyIn,
    PublicApplyOut,
    RequestChangesIn,
    ReviewNoteIn,
)
from app.admin import audit
from app.admin.guards import AuditedRoute, require_admin
from app.auth.models import User
from app.core.database import get_db
from app.core.enums import ApplicationKind, ApplicationStatus, UserRole
from app.core.security import get_current_user, require_role

router = APIRouter(route_class=AuditedRoute)


@router.post("", response_model=AgentApplicationOut, status_code=201)
async def apply(
    body: ApplyAgentIn,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AgentApplicationOut:
    """Start applying. With `kind` this opens a draft (201), or hands back the
    one already open (200) so retrying is safe. Without `kind` it is the
    website's one-step agent application."""
    if body.kind is None:
        if body.market_id is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pick the market you'd shop in")
        return await service.apply(db, user=user, market_id=body.market_id, note=body.note)
    application, created = await service.start(db, user=user, kind=body.kind, market_id=body.market_id)
    if not created:
        response.status_code = status.HTTP_200_OK
    return application


@router.post("/public", response_model=PublicApplyOut, status_code=201)
async def apply_public(
    body: PublicApplyIn, db: AsyncSession = Depends(get_db)
) -> PublicApplyOut:
    """Agent or rider application from the public marketing pages - no
    account or sign-in. Lands in the admin Agents / Riders pending lists."""
    await service.apply_public(
        db,
        kind=body.kind,
        full_name=body.full_name,
        phone=body.phone,
        market_id=body.market_id,
        area=body.area,
        vehicle=body.vehicle,
        note=body.note,
    )
    return PublicApplyOut(detail="Application received")


@router.get("/me", response_model=list[AgentApplicationOut])
async def my_applications(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[AgentApplicationOut]:
    return await service.list_my_applications(db, user_id=user.id)


@router.get("/{application_id}/form")
async def get_form(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The applicant's own saved form, to pick a draft back up."""
    app = await service.get_owned(db, user=user, application_id=application_id)
    return service.read_form(app).model_dump(mode="json")


@router.put("/{application_id}/form", response_model=AgentApplicationOut)
async def save_form(
    application_id: uuid.UUID,
    body: forms.FormIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AgentApplicationOut:
    """Autosave: the whole form, every time. Fine to be half-finished."""
    return await service.save_form(db, user=user, application_id=application_id, form=body)


@router.post("/{application_id}/submit", response_model=AgentApplicationOut)
async def submit(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AgentApplicationOut:
    """Send the form in for review. 422 lists every field that needs fixing."""
    return await service.submit(db, user=user, application_id=application_id)


@router.post("/{application_id}/withdraw", response_model=AgentApplicationOut)
async def withdraw(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AgentApplicationOut:
    return await service.withdraw(db, user=user, application_id=application_id)


@router.get("", response_model=list[AgentApplicationOut])
async def list_applications(
    status: ApplicationStatus | None = None,
    kind: ApplicationKind | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> list[AgentApplicationOut]:
    return await service.list_applications(db, status_filter=status, kind=kind)


@router.get("/{application_id}", response_model=ApplicationDetailOut)
async def application_detail(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("application.view")),
) -> dict:
    """Review one application: the form and its private documents. Each open
    is recorded in the audit log (these are people's IDs)."""
    return await service.admin_detail(db, application_id=application_id)


@router.post("/{application_id}/approve", response_model=AgentApplicationOut)
async def approve(
    application_id: uuid.UUID,
    request: Request,
    body: ApproveIn | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("application.approve")),
) -> AgentApplicationOut:
    """Approve. A full registration needs both guarantors confirmed by phone first; `override_reason` goes ahead
    without, and is recorded."""
    reason = body.override_reason if body else None
    result = await service.approve(db, application_id=application_id, admin=admin, override_reason=reason)
    if reason and reason.strip():
        audit.note(request, guarantor_override=" ".join(reason.split()))
    return result


@router.post("/{application_id}/guarantors/{slot}/calls")
async def record_guarantor_call(
    application_id: uuid.UUID,
    slot: int,
    body: GuarantorCallIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("application.guarantor_call")),
) -> dict:
    """Record the outcome of a phone call to one guarantor (confirmed, declined, or no answer)."""
    audit.note(request, slot=slot, outcome=body.outcome)
    return await service.record_guarantor_call(db, application_id=application_id, admin=admin, slot=slot, outcome=body.outcome, note=body.note)


@router.get("/{application_id}/guarantors")
async def my_guarantors(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The applicant's view: has each guarantor been confirmed yet."""
    return await service.guarantor_status_for_owner(db, user=user, application_id=application_id)


@router.post("/{application_id}/request-changes", response_model=AgentApplicationOut)
async def request_changes(
    application_id: uuid.UUID,
    body: RequestChangesIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("application.request_changes")),
) -> AgentApplicationOut:
    """Send it back: the exact parts to fix (each with a reason) and/or a note."""
    return await service.request_changes(
        db, application_id=application_id, admin=admin, note=body.note, fields=body.fields
    )


@router.post("/{application_id}/reject", response_model=AgentApplicationOut)
async def reject(
    application_id: uuid.UUID,
    body: ReviewNoteIn | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin("application.reject")),
) -> AgentApplicationOut:
    """Turn it down. A reason is required for anyone who filled in the full
    form (they're shown it); the older one-step applications may go without."""
    return await service.reject(
        db, application_id=application_id, admin=admin, note=body.note if body else None
    )
