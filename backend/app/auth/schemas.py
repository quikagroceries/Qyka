import uuid
from datetime import datetime
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

from app.core.enums import AdminLevel, ApplicationKind, ApplicationStatus, GrantStatus, UserRole, UserStatus
from app.core.media import require_our_image_url

OtpChannel = Literal["sms", "voice", "email"]


HubApp = Literal["hub"]
HubPurpose = Literal["sign_in", "apply"]


class RequestOtpIn(BaseModel):
    # Either a phone number or an email — see auth/service.py::normalize_identifier
    # for how the two are told apart.
    identifier: str = Field(..., min_length=3, max_length=255, examples=["+2348012345678", "ada@example.com"])
    # Only meaningful when `identifier` is a phone — an email identifier is
    # always delivered by email regardless of what's sent here.
    channel: OtpChannel | None = Field(default=None, examples=["sms"])
    # Sent by the Qyka Hub app. "hub" + "sign_in" only reaches numbers that run
    # (or have applied to run) a hub; "hub" + "apply" is how a new applicant
    # verifies their phone. See routes._hub_gate.
    app: HubApp | None = None
    purpose: HubPurpose | None = None


class RequestOtpOut(BaseModel):
    detail: str
    # The channel the code was (nominally) sent on — lets the frontend
    # confirm "Code sent via SMS" without re-deriving the same defaulting
    # logic the backend already applied.
    channel: OtpChannel
    # Only populated outside production — real SMS dispatch isn't
    # wired up yet, and neither is a real email provider (see service.py),
    # so every channel today behaves like the pre-existing SMS dev fallback.
    dev_otp: str | None = None
    expires_in_seconds: int
    # When the UI should start offering another way to receive the code
    # (a voice call) if the first one hasn't arrived, and which
    # ways exist for this identifier. An email identifier has no fallback.
    fallback_after_seconds: int = 45
    fallback_channels: list[OtpChannel] = []


class VerifyOtpIn(BaseModel):
    identifier: str = Field(..., examples=["+2348012345678", "ada@example.com"])
    code: str = Field(..., min_length=6, max_length=6, examples=["123456"])
    full_name: str | None = Field(default=None, examples=["Ada Obi"])
    # Only honored outside production (see routes.verify_otp) — lets tests
    # spin up an agent/rider test account without hand-editing the DB. The
    # mobile app never sends it: new accounts are always customers.
    role: UserRole | None = Field(default=None, examples=["agent"])
    # "iPhone 13 · Qyka 1.2.0", shown in the signed-in devices list.
    device_label: str | None = Field(default=None, max_length=120)
    # Same meaning as on RequestOtpIn: the Hub app never creates an account on sign-in.
    app: HubApp | None = None
    purpose: HubPurpose | None = None


class SetActiveRoleIn(BaseModel):
    role: UserRole


class TokenOut(BaseModel):
    """A signed-in session. `access_token` is short-lived (see expires_in);
    `refresh_token` (POST /auth/refresh) keeps the person signed in. The web
    app may receive the refresh token as an httpOnly cookie instead, in which
    case it is absent here."""

    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None
    expires_in: int | None = None
    session_id: str | None = None


class RefreshIn(BaseModel):
    # Mobile sends it in the body; the web's cookie is read from the request.
    refresh_token: str | None = Field(default=None, max_length=200)


class SessionOut(BaseModel):
    id: str
    device_label: str | None
    client: str
    created_at: datetime
    last_used_at: datetime
    current: bool


class GoogleAuthIn(BaseModel):
    # The ID token credential from Google Identity Services (google.accounts.id).
    credential: str
    device_label: str | None = Field(default=None, max_length=120)


class GoogleAuthOut(BaseModel):
    # Google vouches for the email itself, so this always logs in or creates
    # an account outright — no separate phone/OTP bridge needed.
    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None
    expires_in: int | None = None
    session_id: str | None = None


class UpdateProfileIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120, examples=["Ada Obi"])
    default_delivery_address: str | None = Field(default=None, examples=["12 Allen Avenue, Ikeja"])
    # Sent together with the address when it was picked from the address search.
    default_delivery_landmark: str | None = Field(default=None, max_length=300)
    default_delivery_latitude: float | None = Field(default=None, ge=-90, le=90)
    default_delivery_longitude: float | None = Field(default=None, ge=-180, le=180)
    # Sending null (or "") REMOVES the photo; omitting the field leaves it
    # alone - the route tells the two apart via model_fields_set. Only images
    # hosted on our Cloudinary account are accepted, so a profile can't point
    # at an arbitrary URL (tracking pixels, javascript:, someone else's host).
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("avatar_url")
    @classmethod
    def _avatar_must_be_ours(cls, v):
        if v in (None, ""):
            return None
        return require_our_image_url(v, "Profile photos must be uploaded through Qyka")


class RegisterCustomerIn(BaseModel):
    """An agent-only account (no active customer grant) registering as a customer."""

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    default_delivery_address: str | None = Field(default=None, max_length=500, examples=["12 Allen Avenue, Ikeja"])


class LinkEmailIn(BaseModel):
    # The caller must have already requested a code for this exact email via
    # POST /auth/request-otp (identifier=email) before calling this.
    email: str = Field(..., examples=["ada@example.com"])
    code: str = Field(..., min_length=6, max_length=6, examples=["123456"])


class NotificationPreferences(BaseModel):
    """The Settings toggles. payment_due and out_for_delivery always send
    whatever these say (notifications/policy.py)."""

    order_updates: bool = True
    agent_messages: bool = True
    payment_reminders: bool = True
    offers: bool = True
    # Order updates on WhatsApp: None until the person has been asked (Meta needs their opt-in).
    whatsapp: bool | None = None


class NotificationPreferencesIn(BaseModel):
    # Only what's sent changes - same "omitted means unchanged" convention.
    order_updates: bool | None = None
    agent_messages: bool | None = None
    payment_reminders: bool | None = None
    offers: bool | None = None
    whatsapp: bool | None = None


class RoleOut(BaseModel):
    """One role the person holds, and whether it's usable right now."""

    role: UserRole
    status: GrantStatus


class ApplicationSummary(BaseModel):
    """Where an agent/rider application stands - enough for the app to show
    the right card. The form itself is never in here (see /agent-applications)."""

    id: uuid.UUID
    kind: ApplicationKind
    status: ApplicationStatus
    review_note: str | None = None
    # The exact parts to fix, with the reason for each (changes requested only).
    flags: dict[str, str] | None = None
    submitted_at: datetime | None = None
    reviewed_at: datetime | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: uuid.UUID
    phone: str | None
    email: str | None
    full_name: str | None
    avatar_url: str | None = None
    default_delivery_address: str | None
    default_delivery_landmark: str | None = None
    default_delivery_latitude: float | None = None
    default_delivery_longitude: float | None = None
    # Which app opens. Deprecated name for `active_role`, kept so the web app
    # keeps working; reads the same value.
    role: UserRole = Field(validation_alias=AliasChoices("role", "active_role"))
    active_role: UserRole
    # Every role the person holds (active or suspended) - what they may do.
    roles: list[RoleOut] = []
    # Open applications, plus the latest closed one per kind.
    applications: list[ApplicationSummary] = []
    status: UserStatus
    is_phone_verified: bool
    is_email_verified: bool
    basket_cap_kobo: int
    non_payment_count: int
    # Set when a payment window lapsed on a prior order; drives 100% up-front
    # deposits on this customer's next order (see orders.fees.required_deposit)
    # instead of the normal DEPOSIT_RATE-above-threshold rule. Exposed so the
    # frontend can explain that up front rather than showing a flat percentage
    # that's wrong for a flagged customer.
    must_prepay: bool
    # Admins only: still on a temporary password - the admin dashboard shows
    # nothing but the change-password form until this clears.
    must_change_password: bool = False
    # Admins only: "owner" or "support" (see core.enums.AdminLevel).
    admin_level: AdminLevel | None = None
    # Whether they hold an active customer role - the frontend hides the
    # shopping side and the mode switch until it's True. Deprecated: read
    # `roles` instead.
    has_customer_side: bool = True
    # Grouped from the per-toggle columns by User.notification_preferences.
    notification_preferences: NotificationPreferences = NotificationPreferences()

