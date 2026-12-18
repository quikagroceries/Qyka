import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Enum, Float, Integer, String, Text, UniqueConstraint, false, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.enums import AdminLevel, GrantStatus, UserRole, UserStatus
from app.notifications.policy import PREFERENCE_FIELDS


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # Primary ID is EITHER phone or email — at least one is always set (enforced
    # in auth/service.py::get_or_create_user, not a DB constraint). A phone
    # signup can later gain an email (and vice versa) by linking Google, so
    # both being set on one row is normal, not a sign of two accounts merging.
    phone: Mapped[str | None] = mapped_column(String(20), unique=True, index=True, nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    # Only ever set for admins — every other role signs in via phone/email OTP
    # or Google. bcrypt hash, never the raw password (see core/security.py's
    # hash_password/verify_password).
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # True while an admin is still on the temporary password another admin
    # set for them - every admin-gated endpoint refuses them until they pick
    # their own (see core/security.py::require_role).
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    full_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Profile photo: an https URL to an already-uploaded image (the browser
    # uploads straight to Cloudinary, same as chat photos - no bytes ever touch
    # this server). Validated in the profile-update schema; cosmetic only.
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    google_id: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    # Saved address, offered as a default when a new order asks for one.
    # Purely a convenience prefill — never used by any money/eligibility logic.
    default_delivery_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    default_delivery_landmark: Mapped[str | None] = mapped_column(Text, nullable=True)
    default_delivery_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    default_delivery_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Which app opens for this person - NOT what they're allowed to do. A
    # person's permissions are their RoleGrant rows (core/roles.py); nothing
    # may authorize anything from this column. It's the same enum the old
    # `role` column used (renamed in the migration), so for an agent
    # "active_role == agent" also means "on duty".
    active_role: Mapped[UserRole] = mapped_column(
        "role", Enum(UserRole), default=UserRole.CUSTOMER
    )
    status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus), default=UserStatus.ACTIVE
    )
    # Only meaningful for role ADMIN. NULL on an admin is treated as SUPPORT
    # (least privilege) - every way of creating an admin sets it explicitly.
    admin_level: Mapped[AdminLevel | None] = mapped_column(Enum(AdminLevel), nullable=True)
    # Admin two-factor sign-in (an authenticator app; see app/admin/two_factor.py). The secret is
    # encrypted at rest; it is pending (set, not yet enabled) until the first code from the app is right.
    totp_secret_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # JSON list of sha256 hashes of the unused one-time recovery codes.
    totp_recovery: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The last 30-second step a code was accepted for: the same code can't be used twice.
    totp_last_step: Mapped[int | None] = mapped_column(Integer, nullable=True)
    totp_failures: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    totp_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Verification
    is_phone_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_email_verified: Mapped[bool] = mapped_column(Boolean, default=False)

    # Risk model — load-bearing from day one.
    # basket_cap is the max order total (in kobo) this user may place.
    basket_cap_kobo: Mapped[int] = mapped_column(Integer, default=500_000)
    non_payment_count: Mapped[int] = mapped_column(Integer, default=0)
    # Non-payers must pay 100% up front (instead of the usual 30%) on their next order.
    # Set when a payment window lapses; cleared after they successfully prepay
    # and complete an order.
    must_prepay: Mapped[bool] = mapped_column(Boolean, default=False)

    # Notification preferences (Settings toggles), one per category - see
    # notifications/policy.py for which kinds fall under which. All on by
    # default. Critical kinds (payment_due, out_for_delivery) ignore these.
    notify_order_updates: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_agent_messages: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_payment_reminders: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_offers: Mapped[bool] = mapped_column(Boolean, default=True)
    # Order updates on WhatsApp (notifications/whatsapp.py). Meta requires the person's say-so, so this starts
    # None ("not asked yet"); the app asks once, and Settings can change it.
    whatsapp_updates: Mapped[bool | None] = mapped_column(Boolean, nullable=True, default=None)
    # When Meta last said this number can't get WhatsApp messages (not on WhatsApp): updates then go by SMS
    # until they turn WhatsApp updates on again.
    whatsapp_unreachable_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def notification_preferences(self) -> dict[str, bool]:
        """The toggles grouped by category, as the API (UserOut) shows them."""
        return {**{cat: getattr(self, field) for cat, field in PREFERENCE_FIELDS.items()}, "whatsapp": self.whatsapp_updates}

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class RoleGrant(Base):
    """One role one person is allowed to act in: customer, agent, rider,
    shopkeeper or admin. This table - not users.active_role, not the sign-in
    token - is what every permission check reads (core/roles.py,
    core/security.py::require_role).

    There is no "pending" grant: a person who has applied but isn't approved
    yet simply has no grant, and the application row is the pending state.
    """

    __tablename__ = "role_grants"
    __table_args__ = (UniqueConstraint("user_id", "role", name="uq_role_grants_user_role"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    role: Mapped[UserRole] = mapped_column(Enum(UserRole))
    status: Mapped[GrantStatus] = mapped_column(
        Enum(GrantStatus), default=GrantStatus.ACTIVE, server_default="ACTIVE"
    )
    # The application that produced it (null for customers, admins, and
    # staff set up directly by an admin).
    application_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    # The admin who granted it; null for self-registration (customer) and
    # for grants backfilled from the old single-role column.
    granted_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    suspended_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    suspension_reason: Mapped[str | None] = mapped_column(Text, nullable=True)


class AuthSession(Base):
    """One sign-in on one device. The short-lived access token proves WHO you
    are; this row is what lets you stay signed in (via the refresh token) and
    what lets you - or an admin - end it. Revoking it kills the access token
    within one request, because every request looks the session up.

    The refresh token itself is never stored, only its SHA-256. It is rotated
    on every use: `refresh_hash` is the current one and `previous_hash` the one
    it replaced, so a stolen-and-replayed old token is recognised (and the
    whole session ended) rather than silently accepted.
    """

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    refresh_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    previous_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_used_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # When the refresh token was last swapped (to tell a harmless double-send
    # from a replay of a stolen token).
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Slides forward with use; absolute_expires_at never moves.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    absolute_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_reason: Mapped[str | None] = mapped_column(String(30), nullable=True)
    # "iPhone 13 · Qyka 1.2.0" - shown in "signed-in devices". No IP address.
    device_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    client: Mapped[str] = mapped_column(String(10), default="mobile")
    # Refresh attempts in the current hour (a stuck app mustn't hammer us).
    refresh_window_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    refresh_count: Mapped[int] = mapped_column(Integer, default=0)

    def is_live(self, user_id: uuid.UUID) -> bool:
        """Whether this session may still back an access token for `user_id`:
        theirs, not revoked, and inside both the sliding and absolute expiry."""
        if self.user_id != user_id or self.revoked_at is not None:
            return False
        now = datetime.now(timezone.utc)
        aware = lambda ts: ts if ts.tzinfo is not None else ts.replace(tzinfo=timezone.utc)  # noqa: E731 (SQLite is naive)
        return aware(self.expires_at) > now and aware(self.absolute_expires_at) > now


class OtpCode(Base):
    __tablename__ = "otp_codes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # Normalized phone (+234...) or lowercased email — whichever the caller
    # signed in with (see auth/service.py::normalize_identifier).
    identifier: Mapped[str] = mapped_column(String(255), index=True)
    # Where this code was (nominally) sent: "sms" | "voice" | "email" (older rows may say "whatsapp").
    # Real dispatch per channel isn't wired up yet outside email's dev
    # fallback — see service.create_otp — but the record still matters for
    # support/debugging.
    channel: Mapped[str] = mapped_column(String(10), default="sms")
    code: Mapped[str] = mapped_column(String(6))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed: Mapped[bool] = mapped_column(Boolean, default=False)
    # Wrong-guess counter for THIS code. Once it hits the limit the code is
    # invalidated (consumed) even though it was never guessed correctly —
    # this is the brute-force lock: a fresh code must be requested.
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
