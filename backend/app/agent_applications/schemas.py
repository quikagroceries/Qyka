import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import ApplicationKind, ApplicationStatus


class ApplyAgentIn(BaseModel):
    """Start an application. With `kind` it opens a DRAFT the app then fills
    in (see /{id}/form). Without it (the website's original request) it is a
    one-step agent application that goes straight to review."""

    kind: ApplicationKind | None = None
    market_id: uuid.UUID | None = None
    note: str | None = Field(
        default=None, examples=["I already run a stall at this market"]
    )


class ReviewNoteIn(BaseModel):
    note: str | None = Field(default=None, max_length=1000)


class RequestChangesIn(BaseModel):
    """Send an application back. `fields` marks the exact parts to fix, each with
    its own reason ({"id_document": "The photo is blurry"}); `note` is anything else."""

    note: str | None = Field(default=None, max_length=1000)
    fields: dict[str, str] = Field(default_factory=dict, max_length=40)


class PublicApplyIn(BaseModel):
    """From the public For Agents / For Riders pages - no account needed."""

    kind: ApplicationKind
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., examples=["08012345678"])
    # Agents and shopkeepers: required (validated in service.apply_public).
    # Riders: optional.
    market_id: uuid.UUID | None = None
    area: str | None = Field(default=None, max_length=200)
    vehicle: str | None = Field(default=None, max_length=60)
    note: str | None = Field(default=None, max_length=1000)


class AgentApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: ApplicationKind
    user_id: uuid.UUID | None
    full_name: str | None
    phone: str | None
    market_id: uuid.UUID | None
    area: str | None
    vehicle: str | None
    status: ApplicationStatus
    note: str | None
    reviewed_by: uuid.UUID | None
    reviewed_at: datetime | None
    created_at: datetime
    submitted_at: datetime | None = None
    updated_at: datetime | None = None
    # What an admin asked for / why not. Shown to the applicant.
    review_note: str | None = None
    # The exact parts sent back to fix, with the reason for each (changes requested only).
    flags: dict[str, str] | None = None
    # True when there is a full form (and documents) to review before deciding.
    has_form: bool = False


class DocumentOut(BaseModel):
    id: uuid.UUID
    label: str
    purpose: str
    # A link that works for ten minutes. Never stored, never cached.
    url: str


class ApplicationDetailOut(BaseModel):
    """What an admin sees when reviewing: summary, the form, the documents."""

    application: AgentApplicationOut
    # None for applications made before full forms existed (summary only).
    form: dict | None = None
    documents: list[DocumentOut] = []
    # Where each guarantor stands after our phone calls (None without a full form).
    guarantor_checks: dict | None = None
    # What can be sent back to fix on this kind of form: [{key, label}], in form order.
    flaggable: list[dict] = []


class PublicApplyOut(BaseModel):
    """Deliberately minimal - the public caller gets no ids back."""

    detail: str


class ApproveIn(BaseModel):
    # Approving a full registration needs both guarantors confirmed by phone. An admin may go ahead without,
    # but only by writing why (it is kept on the application's record and in the audit log).
    override_reason: str | None = Field(default=None, max_length=500)


class GuarantorCallIn(BaseModel):
    outcome: str = Field(..., pattern="^(confirmed|declined|no_answer)$")
    note: str | None = Field(default=None, max_length=500)
