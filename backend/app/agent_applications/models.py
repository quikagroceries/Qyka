import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Enum, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.enums import ApplicationKind, ApplicationStatus


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AgentApplication(Base):
    """A request to become an agent (for a market) or a rider (for an area).

    Two ways in: a signed-in customer applying from Settings (user_id set),
    or anyone applying from the public For Agents / For Riders pages with
    just a name and phone - no account needed (user_id stays None until
    approval finds or creates the account for that phone).

    Nobody is promoted unilaterally by an admin — they apply, and an admin
    approves, asks for changes, or rejects. Approval turns into a role grant
    (core/roles.py) plus the role's profile row, in exactly one place per role.
    """

    __tablename__ = "agent_applications"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    kind: Mapped[ApplicationKind] = mapped_column(
        Enum(ApplicationKind), default=ApplicationKind.AGENT, server_default="AGENT", index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True, nullable=True)
    # Snapshot of who applied - always set, so the admin screen never has to
    # look up (or wait for) an account to show a name and number to call.
    full_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(20), index=True, nullable=True)
    # Required for agents (the market they'll shop); optional for riders.
    market_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    # Riders only: free-text area they'd cover and what they ride.
    area: Mapped[str | None] = mapped_column(String(200), nullable=True)
    vehicle: Mapped[str | None] = mapped_column(String(60), nullable=True)
    status: Mapped[ApplicationStatus] = mapped_column(
        Enum(ApplicationStatus), default=ApplicationStatus.PENDING, index=True
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # --- The full registration form (agents and riders) ----------------------
    # The whole form - NIN, address, guarantors, bank details - as one
    # Fernet-encrypted JSON blob (core/crypto.py), so a database dump alone
    # reveals nothing. Photos are referenced by kyc_uploads id, never by link.
    # NULL for applications made before full forms existed (those only have
    # the plaintext summary columns above) and for public-page applications.
    form_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    form_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # When the applicant sent it in (draft -> pending).
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set in Python (not by the database) so the value is already on the
    # object when the response is built - a database-side onupdate would
    # expire it and force a lazy load.
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), default=_utcnow, onupdate=_utcnow
    )
    # An admin's reason: what to fix (changes requested) or why not (rejected).
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The exact parts an admin sent back: {field key: {"reason": ..., "was": fingerprint}}.
    # "was" lets a resubmission prove each one was changed. Cleared when it's sent in again.
    review_flags: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    @property
    def flags(self) -> dict[str, str] | None:
        """Just the reasons, by field: what the applicant and the admin see."""
        if not self.review_flags:
            return None
        return {k: v.get("reason", "") for k, v in self.review_flags.items()}

    @property
    def has_form(self) -> bool:
        """Whether there is a full registration form to review (older one-step
        and public-page applications only have the summary columns)."""
        return self.form_encrypted is not None
