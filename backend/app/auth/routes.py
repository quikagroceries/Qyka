from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import otp_delivery, service
from app.auth.models import User
from app.auth.schemas import (
    GoogleAuthIn,
    GoogleAuthOut,
    LinkEmailIn,
    NotificationPreferences,
    NotificationPreferencesIn,
    RegisterCustomerIn,
    RequestOtpIn,
    RequestOtpOut,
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
from app.core.enums import UserRole, UserStatus
from app.core.security import create_access_token, get_current_user
from app.notifications.policy import PREFERENCE_FIELDS

router = APIRouter()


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
    code = await service.create_otp(db, identifier, channel)
    expire_minutes = await platform.get(db, "otp_expire_minutes")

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
                "We couldn't send that code. Try receiving it another way - WhatsApp or a call."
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
        fallback_channels=["sms", "whatsapp", "voice"] if id_type == "phone" else [],
    )


@router.post("/verify-otp", response_model=TokenOut)
async def verify_otp(
    body: VerifyOtpIn, db: AsyncSession = Depends(get_db)
) -> TokenOut:
    identifier, id_type = service.normalize_identifier(body.identifier)
    ok = await service.verify_otp(db, identifier, body.code)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired OTP",
        )
    # role selection is a dev/test convenience only — never let it through in
    # production, or anyone could self-assign a role. ADMIN is excluded even
    # in dev: admins are strictly email+password via POST /admin/login (see
    # admin.service.authenticate_admin/bootstrap_admin), never phone/OTP.
    requested_role = (
        body.role
        if settings.environment != "production" and body.role is not UserRole.ADMIN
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
    token = create_access_token(user)
    return TokenOut(access_token=token)


@router.post("/google", response_model=GoogleAuthOut)
async def google_auth(
    body: GoogleAuthIn, db: AsyncSession = Depends(get_db)
) -> GoogleAuthOut:
    """Google already verified the identity, so this always completes in one
    step — link an existing account or create one outright (see
    service.login_or_create_with_google) — never a separate phone/OTP step."""
    claims = await service.verify_google_id_token(body.credential)
    user = await service.login_or_create_with_google(db, claims)
    # A Google account on an admin's email would otherwise skip the password.
    if await roles.has_active(db, user, UserRole.ADMIN):
        raise _admin_use_admin_login()
    token = create_access_token(user)
    return GoogleAuthOut(access_token=token)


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
    for cat, value in body.model_dump(exclude_none=True).items():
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
