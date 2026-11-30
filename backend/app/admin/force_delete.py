"""Force-deleting an account: for the tough spots suspension can't fix - a
test or duplicate account, someone who must be removed, or a person asking
for their data to be erased.

Super admins only, with the account's own email or phone typed back as
confirmation and a reason (both go in the audit log). What happens depends on
whether anything else depends on the account:

* No history (no orders, ledger entries, payouts or ratings): ERASED - the user
  row and every personal record attached to it are deleted outright.
* History: ANONYMISED - the user row stays only so orders and money still add
  up, but everything that identifies the person is wiped (name, phone, email,
  photo, Google link, addresses, password and 2FA, ID uploads, applications,
  bank details, sessions, notifications, delivery addresses on their orders),
  every role ends and the account can never sign in. Their phone number and
  email are freed, so they could sign up again as a new person.

Still refused, because it would break things for other people: an order in
progress (as customer, agent or rider), a hub they run (hand it over first),
the bootstrap account, yourself, or the last super admin. Money left in their
wallet blocks it unless `write_off_wallet` says to go ahead (the amount is
recorded in the audit log).
"""

import uuid
from decimal import Decimal

import httpx
from fastapi import HTTPException, status
from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import two_factor
from app.agent_applications.guarantor_models import GuarantorCall
from app.agent_applications.models import AgentApplication
from app.auth.models import AuthSession, OtpCode, RoleGrant, User
from app.chat.models import ChatRead
from app.core import roles
from app.core.config import settings
from app.core.enums import AdminLevel, OrderStatus, RiderStatus, UserRole, UserStatus
from app.hubs.models import Hub
from app.kyc import service as kyc_service
from app.kyc.models import KycUpload
from app.locations.models import LocationSearch
from app.market_changes.models import MarketChangeRequest
from app.markets.models import Agent
from app.notifications.models import Notification, PushToken
from app.orders.models import Order
from app.payouts.models import Payout, PayoutAccount
from app.ratings.models import AgentRating
from app.riders.models import Rider
from app.waitlist.models import AppWaitlist
from app.wallet import service as wallet_service
from app.wallet.models import Wallet, WalletLedger

# Finished one way or another (a DRAFT was never sent): anything else is still in progress.
_DONE = (OrderStatus.DRAFT, OrderStatus.DELIVERED, OrderStatus.CLOSED, OrderStatus.CANCELLED, OrderStatus.CANCELLED_UNPAID)


def _is_bootstrap(user: User) -> bool:
    email = (settings.bootstrap_admin_email or "").strip().lower()
    return bool(email) and user.email == email


async def _exists(db: AsyncSession, stmt) -> bool:
    return (await db.execute(stmt.limit(1))).first() is not None


async def _remove_kyc_assets(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Delete the private ID photos from Cloudinary (best effort) and their rows. Returns how many
    assets couldn't be removed remotely (the rows go anyway: nothing in Qyka points at them after this)."""
    rows = (await db.execute(select(KycUpload).where(KycUpload.user_id == user_id))).scalars().all()
    left = 0
    if rows and kyc_service.signing_configured():
        async with httpx.AsyncClient(timeout=15, transport=kyc_service._transport) as client:
            for row in rows:
                if row.public_id.startswith("http"):
                    continue
                try:
                    res = await client.request(
                        "DELETE",
                        f"https://api.cloudinary.com/v1_1/{settings.kyc_cloud_name}/resources/image/authenticated",
                        params={"public_ids[]": row.public_id},
                        auth=(settings.cloudinary_api_key, settings.cloudinary_api_secret),
                    )
                    if res.status_code not in (200, 404):
                        left += 1
                except httpx.HTTPError:
                    left += 1
    await db.execute(delete(KycUpload).where(KycUpload.user_id == user_id))
    return left


async def force_delete(
    db: AsyncSession, *, user_id: uuid.UUID, actor: User, confirm: str, write_off_wallet: bool,
) -> dict:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")

    # The confirmation is the account's own email or phone, typed back: no deleting the wrong person by a slip.
    typed = confirm.strip().lower()
    if typed not in {(user.email or "").lower(), (user.phone or "").lower()} or not typed:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Type the account's email or phone number exactly, to confirm which account you mean",
        )
    if user.id == actor.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't delete your own account")
    if _is_bootstrap(user):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This is the account from the server's BOOTSTRAP_ADMIN_EMAIL - change it there instead",
        )
    held = await roles.held_roles(db, user.id)
    if UserRole.ADMIN in held and user.admin_level is AdminLevel.SUPER:
        from app.admin.service import admin_accounts
        supers = [a for a in (await db.execute(admin_accounts())).scalars() if a.admin_level is AdminLevel.SUPER]
        if len(supers) <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "There must always be at least one super admin")

    # Things that would break for someone else.
    mine = or_(Order.customer_id == user.id, Order.agent_id == user.id, Order.rider_id == user.id)
    if await _exists(db, select(Order.id).where(mine, Order.status.notin_(_DONE))):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This account has an order in progress. Cancel or reassign it first, then try again.",
        )
    if await _exists(db, select(Hub.id).where(Hub.user_id == user.id)):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This account runs a hub. Hand the hub to another shopkeeper first (Hubs, Change shopkeeper).",
        )
    balance = await wallet_service.get_balance(db, user.id) or Decimal("0")
    if balance > 0 and not write_off_wallet:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={
                "message": f"This account has ₦{balance:,.2f} in its wallet. Refund it first, or confirm writing it off.",
                "wallet_balance": str(balance),
            },
        )

    # History that other records depend on decides erase vs anonymise.
    wallet_ids = select(Wallet.id).where(Wallet.user_id == user.id)
    has_history = (
        await _exists(db, select(Order.id).where(or_(mine, Order.proposed_agent_id == user.id)))
        or await _exists(db, select(WalletLedger.id).where(WalletLedger.wallet_id.in_(wallet_ids)))
        or await _exists(db, select(Payout.id).where(Payout.user_id == user.id))
        or await _exists(db, select(AgentRating.id).where(or_(AgentRating.agent_id == user.id, AgentRating.customer_id == user.id)))
    )

    # Personal records that go either way.
    identifiers = [x for x in (user.phone, user.email) if x]
    app_ids = select(AgentApplication.id).where(or_(AgentApplication.user_id == user.id, AgentApplication.phone.in_(identifiers or [""])))
    await db.execute(delete(GuarantorCall).where(GuarantorCall.application_id.in_(app_ids)))
    await db.execute(delete(AgentApplication).where(AgentApplication.id.in_(app_ids)))
    assets_left = await _remove_kyc_assets(db, user.id)
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.execute(delete(PushToken).where(PushToken.user_id == user.id))
    await db.execute(delete(Notification).where(Notification.user_id == user.id))
    await db.execute(delete(LocationSearch).where(LocationSearch.user_id == user.id))
    await db.execute(delete(MarketChangeRequest).where(MarketChangeRequest.user_id == user.id))
    await db.execute(delete(PayoutAccount).where(PayoutAccount.user_id == user.id))
    await db.execute(delete(ChatRead).where(ChatRead.user_id == user.id))
    if identifiers:
        await db.execute(delete(OtpCode).where(OtpCode.identifier.in_(identifiers)))
        await db.execute(delete(AppWaitlist).where(AppWaitlist.contact.in_(identifiers)))

    if not has_history:
        await db.execute(delete(Agent).where(Agent.user_id == user.id))
        await db.execute(delete(Rider).where(Rider.user_id == user.id))
        await db.execute(delete(Wallet).where(Wallet.user_id == user.id))
        await db.execute(delete(RoleGrant).where(RoleGrant.user_id == user.id))
        await db.delete(user)
        await db.flush()
        return {"result": "erased", "wallet_written_off": str(balance) if balance > 0 else None, "id_photos_left_on_cloudinary": assets_left}

    # Anonymise: keep the row for the books, nothing that identifies the person.
    for role in held:
        await roles.revoke(db, user=user, role=role)
    short = str(user.id)[:8]
    await db.execute(
        update(Rider).where(Rider.user_id == user.id)
        .values(full_name="Deleted account", phone=f"deleted-{short}", area=None, status=RiderStatus.SUSPENDED)
    )
    await db.execute(
        update(Order).where(Order.customer_id == user.id)
        .values(delivery_address=None, delivery_landmark=None, dropoff_latitude=None, dropoff_longitude=None)
    )
    user.full_name = "Deleted account"
    user.phone = None
    user.email = None
    user.avatar_url = None
    user.google_id = None
    user.password_hash = None
    user.must_change_password = False
    user.admin_level = None
    user.default_delivery_address = None
    user.default_delivery_landmark = None
    user.default_delivery_latitude = None
    user.default_delivery_longitude = None
    user.is_phone_verified = False
    user.is_email_verified = False
    user.status = UserStatus.SUSPENDED
    two_factor.reset(user)
    await db.flush()
    return {"result": "anonymised", "wallet_written_off": str(balance) if balance > 0 else None, "id_photos_left_on_cloudinary": assets_left}
