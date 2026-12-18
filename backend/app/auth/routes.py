import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_applications.models import AgentApplication

from app.auth import otp_delivery, service, sessions
from app.auth.models import User
from app.auth.schemas import (
    GoogleAuthIn,
    GoogleAuthOut,
    LinkEmailIn,
    NotificationPreferences,
    NotificationPreferencesIn,
    RefreshIn,
    RegisterCustomerIn,
    RequestOtpIn,
    RequestOtpOut,
    SessionOut,
    SetActiveRoleIn,
    TokenOut,
    UpdateProfileIn,
    UserOut,
    VerifyOtpIn,
)
from app.core.config import settings
from app.platform_settings import service as platform
from app.core.database import get_db
from app.core import roles
from app.core.enums import ApplicationKind, ApplicationStatus, UserRole, UserStatus
from app.core.security import create_access_token, decode_token, get_current_user, get_current_user_optional
from app.notifications.policy import PREFERENCE_FIELDS

router = APIRouter()

REFRESH_COOKIE = "qyka_refresh"
CLIENT_HEADER = "X-Qyka-Client"


def _client_kind(request: Request) -> str:
    return "web" if request.headers.get(CLIENT_HEADER, "").lower() == "web" else "mobile"


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE, token,
        max_age=settings.refresh_token_max_days * 86400,
        httponly=True,
        secure=settings.environment != "development",
        samesite="lax",
        path="/auth",
    )


async def _sign_in(
    db: AsyncSession, user: User, request: Request, response: Response, device_label: str | None
) -> dict:
    """Start a session and build the token response. For the web (when cookie
    mode is on) the refresh token goes into an httpOnly cookie and out of the body."""
    client = _client_kind(request)
    tokens = await sessions.issue(db, user=user, client=client, device_label=device_label)
    if client == "web" and settings.web_refresh_cookie:
        _set_refresh_cookie(response, tokens.pop("refresh_token"))
    return tokens


async def _hub_gate(db: AsyncSession, identifier: str, id_type: str, app: str | None, purpose: str | None) -> None:
    """The Qyka Hub app's door. Signing in there only works for someone who
    runs a hub (working or paused) or has applied to run one, so a stranger
    who installs the app is told how to apply - no code is sent and no
    account is made. Applying ("apply") is open to anyone with a phone: that
    is how a new applicant proves their number and gets an account. Every
    other app (no `app`) is unaffected."""
    if app != "hub":
        return
    if purpose == "apply":
        if id_type != "phone":
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "Apply with your phone number - it's how our team reaches you"
            )
        return
    field = User.phone if id_type == "phone" else User.email
    user = (await db.execute(select(User).where(field == identifier))).scalar_one_or_none()
    if user is not None:
        if UserRole.SHOPKEEPER in await roles.held_roles(db, user.id):
            return
        applied = (await db.execute(
            select(AgentApplication.id).where(
                AgentApplication.user_id == user.id,
                AgentApplication.kind == ApplicationKind.SHOPKEEPER,
                AgentApplication.status != ApplicationStatus.WITHDRAWN,
            ).limit(1)
        )).first()
        if applied is not None:
            return
    raise HTTPException(
        status.HTTP_403_FORBIDDEN,
        "This number isn't set up as a Qyka hub. Tap \"Apply to run a hub\" to get started."
        if id_type == "phone"
        else "This email isn't linked to a Qyka hub. Sign in with your phone number, or apply to run a hub.",
    )


# Admins sign in with email+password only (POST /admin/login) - every
# passwordless route here refuses an admin account outright.
def _admin_use_admin_login() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Admin accounts sign in at the admin login page",
    )


@router.post("/request-otp", response_model=RequestOtpOut)
async def request_otp(
    body: RequestOtpIn, db: AsyncSession = Depends(get_db)
) -> RequestOtpOut:
    identifier, id_type = service.normalize_identifier(body.identifier)
    # An email identifier can only ever be delivered by email; a phone
    # identifier honors the caller's chosen channel (default sms).
    channel = "email" if id_type == "email" else (body.channel or "sms")
    if id_type == "email" and channel != "email":
        channel = "email"
    await _hub_gate(db, identifier, id_type, body.app, body.purpose)
    code = await service.create_otp(db, identifier, channel)
    expire_minutes = await service.otp_lifetime_minutes(db, channel)

    # Phone codes go out over the chosen channel; email codes through Resend.
    # With no provider configured (dev/tests) nothing is sent and the code
    # comes back as dev_otp instead.
    try:
        if id_type == "phone":
            await otp_delivery.deliver_otp(identifier, code, channel, expire_minutes)
        else:
            await otp_delivery.deliver_email_otp(identifier, code, expire_minutes)
    except otp_delivery.OtpDeliveryError:
        # Raising rolls the just-created code back (get_db), so a failed
        # send leaves nothing behind.
        if settings.environment == "production":
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY,
                "We couldn't send that code by SMS. Try getting it by phone call instead."
                if id_type == "phone"
                else "We couldn't email that code. Check the address or try again in a moment.",
            )

    # Expose the code only outside production so the flow is testable.
    dev_otp = code if settings.environment != "production" else None
    return RequestOtpOut(
        detail="OTP sent",
        channel=channel,
        dev_otp=dev_otp,
        expires_in_seconds=expire_minutes * 60,
        fallback_after_seconds=await platform.get(db, "otp_fallback_after_seconds"),
        fallback_channels=["sms", "voice"] if id_type == "phone" else [],
    )


@router.post("/verify-otp", response_model=TokenOut)
async def verify_otp(
    body: VerifyOtpIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)
) -> TokenOut:
    identifier, id_type = service.normalize_identifier(body.identifier)
    ok = await service.verify_otp(db, identifier, body.code)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired OTP",
        )
    # Checked again here: the Hub app must never create an account on sign-in.
    await _hub_gate(db, identifier, id_type, body.app, body.purpose)
    # role selection is a dev/test convenience only — never let it through on a
    # deployed server (production or staging), or anyone could self-assign a role. ADMIN is excluded even
    # in dev: admins are strictly email+password via POST /admin/login (see
    # admin.service.authenticate_admin/bootstrap_admin), never phone/OTP.
    requested_role = (
        body.role
        if not settings.is_deployed and body.role is not UserRole.ADMIN
        else None
    )
    user = await service.get_or_create_user(
        db, identifier, id_type, body.full_name, role=requested_role
    )
    if user.status is UserStatus.LOCKED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is locked",
        )
    if user.status is UserStatus.SUSPENDED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended",
        )
    # Blocking ADMIN as a *requested* role above isn't enough - an account
    # that already is an admin would otherwise get an admin token here with
    # no password at all.
    if await roles.has_active(db, user, UserRole.ADMIN):
        raise _admin_use_admin_login()
    return TokenOut(**await _sign_in(db, user, request, response, body.device_label))


@router.post("/google", response_model=GoogleAuthOut)
async def google_auth(
    body: GoogleAuthIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)
) -> GoogleAuthOut:
    """Google already verified the identity, so this always completes in one
    step — link an existing account or create one outright (see
    service.login_or_create_with_google) — never a separate phone/OTP step."""
    claims = await service.verify_google_id_token(body.credential)
    user = await service.login_or_create_with_google(db, claims)
    # A Google account on an admin's email would otherwise skip the password.
    if await roles.has_active(db, user, UserRole.ADMIN):
        raise _admin_use_admin_login()
    return GoogleAuthOut(**await _sign_in(db, user, request, response, body.device_label))


def _web_cookie_guard(request: Request) -> None:
    """A cookie is sent by the browser on any request to us, including ones a
    hostile page triggers. Refreshing or signing out by cookie therefore needs
    a custom header that only our own site's script (allowed by CORS) can add."""
    if _client_kind(request) != "web":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")


@router.post("/refresh", response_model=TokenOut)
async def refresh(
    request: Request,
    response: Response,
    body: RefreshIn | None = None,
    db: AsyncSession = Depends(get_db),
) -> TokenOut:
    """Trade a refresh token for a new access token (and a new refresh token:
    each is single-use). Any problem is a plain 401 and the app signs the
    person out; a refresh token that is replayed ends the whole session."""
    token = body.refresh_token if body and body.refresh_token else None
    from_cookie = False
    if token is None:
        token = request.cookies.get(REFRESH_COOKIE)
        from_cookie = token is not None
    if from_cookie:
        _web_cookie_guard(request)
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again")
    user, session, new_refresh = await sessions.rotate(db, token)
    out = sessions.tokens_for(user, session, new_refresh)
    if from_cookie:
        _set_refresh_cookie(response, out.pop("refresh_token"))
    return TokenOut(**out)


def _session_id_of(request: Request) -> uuid.UUID | None:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    try:
        return uuid.UUID(decode_token(auth[7:]).get("sid", ""))
    except Exception:  # noqa: BLE001 - an unreadable token just means "no session"
        return None


@router.post("/logout", status_code=204)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
) -> None:
    """End this sign-in. Always succeeds (signing out twice is fine), and also
    clears the web cookie."""
    if user is not None:
        sid = _session_id_of(request)
        if sid is not None:
            session = await sessions.get(db, sid)
            if session is not None and session.user_id == user.id:
                await sessions.revoke(db, session, "logout")
    response.delete_cookie(REFRESH_COOKIE, path="/auth")


@router.post("/logout-all", status_code=204)
async def logout_all(
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """Sign out everywhere, this device included."""
    await sessions.revoke_all(db, user.id, "logout_all")
    response.delete_cookie(REFRESH_COOKIE, path="/auth")


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[SessionOut]:
    """Where this account is signed in right now."""
    current = _session_id_of(request)
    return [
        SessionOut(
            id=str(s.id), device_label=s.device_label, client=s.client,
            created_at=s.created_at, last_used_at=s.last_used_at, current=s.id == current,
        )
        for s in await sessions.active_for(db, user.id)
    ]


@router.delete("/sessions/{session_id}", status_code=204)
async def end_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    """Sign out one device. Someone else's session is a plain 404."""
    session = await sessions.get(db, session_id)
    if session is None or session.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    await sessions.revoke(db, session, "logout")


@router.get("/me", response_model=UserOut)
async def me(
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
) -> UserOut:
    return await service.user_out(db, current_user)


@router.put("/me/active-role", response_model=UserOut)
async def set_active_role(
    body: SetActiveRoleIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """Switch which app is open (customer view, agent view...). Needs an
    active grant for that role; for an agent this is the on-duty switch."""
    user = await roles.set_active_role(db, user=current_user, role=body.role)
    return await service.user_out(db, user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    body: UpdateProfileIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    user = await service.update_profile(
        db,
        current_user,
        full_name=body.full_name,
        default_delivery_address=body.default_delivery_address,
        avatar_url=body.avatar_url,
        clear_avatar="avatar_url" in body.model_fields_set and body.avatar_url is None,
    )
    if body.default_delivery_address is not None:
        # A new address replaces its pin and landmark too (a typed address has none).
        user.default_delivery_landmark = (body.default_delivery_landmark or "").strip() or None
        user.default_delivery_latitude = body.default_delivery_latitude
        user.default_delivery_longitude = body.default_delivery_longitude
        await db.flush()
    return await service.user_out(db, user)


@router.get("/me/notification-preferences", response_model=NotificationPreferences)
async def get_notification_preferences(current_user: User = Depends(get_current_user)) -> NotificationPreferences:
    return NotificationPreferences(**current_user.notification_preferences)


@router.patch("/me/notification-preferences", response_model=NotificationPreferences)
async def update_notification_preferences(
    body: NotificationPreferencesIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> NotificationPreferences:
    """Settings' notification toggles. Critical kinds (payment due, out for
    delivery) still send whatever these say - see notifications/policy.py."""
    changes = body.model_dump(exclude_none=True)
    if "whatsapp" in changes:
        current_user.whatsapp_updates = changes.pop("whatsapp")
        # Turning it on again means "try WhatsApp again" (they may have installed it since).
        if current_user.whatsapp_updates:
            current_user.whatsapp_unreachable_at = None
    for cat, value in changes.items():
        setattr(current_user, PREFERENCE_FIELDS[cat], value)
    await db.flush()
    return await get_notification_preferences(current_user)


@router.post("/me/register-customer", response_model=UserOut)
async def register_customer(
    body: RegisterCustomerIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """An agent-only account (approved from the public For Agents page)
    registering as a customer on the same number - unlocks the shopping
    side and the agent/customer switch. Everyone else already has one."""
    if await roles.has_active(db, current_user, UserRole.CUSTOMER):
        raise HTTPException(status.HTTP_409_CONFLICT, "You're already registered as a customer")
    if body.full_name and body.full_name.strip():
        current_user.full_name = body.full_name.strip()
    if body.default_delivery_address and body.default_delivery_address.strip():
        current_user.default_delivery_address = body.default_delivery_address.strip()
    # make_active=False: an agent registering as a customer stays in whichever
    # app they're in; they switch to the customer view themselves.
    await roles.grant(db, user=current_user, role=UserRole.CUSTOMER, make_active=False)
    return await service.user_out(db, current_user)


@router.post("/link-email", response_model=UserOut)
async def link_email(
    body: LinkEmailIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """Attach a verified email to the signed-in account. The frontend must
    call POST /auth/request-otp with identifier=email first to get a code
    sent, then this verifies it the same way sign-in/sign-up does."""
    email, id_type = service.normalize_identifier(body.email)
    if id_type != "email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That doesn't look like a valid email")
    user = await service.link_email(db, current_user, email, body.code)
    return await service.user_out(db, user)
