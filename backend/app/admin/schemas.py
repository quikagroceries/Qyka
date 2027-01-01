import uuid
from decimal import Decimal

from pydantic import BaseModel, Field

from app.core.enums import AdminLevel, OrderStatus, RiderStatus


class AdminLoginIn(BaseModel):
    email: str = Field(..., examples=["admin@qyka.com"])
    password: str = Field(..., min_length=1, examples=["hunter2"])


# Same floor for a temporary password and a chosen one.
_MIN_PASSWORD = 8


class AdminCreateIn(BaseModel):
    email: str = Field(..., examples=["ops@qyka.com"])
    full_name: str | None = Field(None, max_length=120)
    temporary_password: str = Field(..., min_length=_MIN_PASSWORD)
    # Support by default: owner (everything but managing admins) and super
    # (everything) have to be asked for.
    level: AdminLevel = AdminLevel.SUPPORT
    # The email already has a Qyka account (a customer): turn THAT account into
    # the admin, rather than refusing. See admin.service.convert_to_admin.
    convert_existing: bool = False


class ForceDeleteIn(BaseModel):
    # The account's own email or phone, typed back: makes sure it's the right person.
    confirm: str = Field(..., min_length=3, max_length=255)
    # Why, for the audit log.
    reason: str = Field(..., min_length=10, max_length=500)
    # Go ahead even though money is left in their wallet (the amount is recorded).
    write_off_wallet: bool = False


class AdminLevelIn(BaseModel):
    level: AdminLevel


class AdminLoginOut(BaseModel):
    """Either a finished sign-in (`access_token`), or the 2FA step still to do:
    `two_factor` "code" (enter the app's code) or "setup" (add Qyka to an
    authenticator app first, with `secret` / `otpauth_url`). Finish it at
    POST /admin/login/verify with `challenge`. `recovery_codes` come back once,
    when 2FA has just been set up."""

    access_token: str | None = None
    token_type: str = "bearer"
    two_factor: str | None = None
    challenge: str | None = None
    secret: str | None = None
    otpauth_url: str | None = None
    recovery_codes: list[str] | None = None


class AdminVerifyIn(BaseModel):
    challenge: str
    # The 6-digit code, or one of the recovery codes.
    code: str = Field(..., min_length=6, max_length=20)


class TwoFactorCodeIn(BaseModel):
    code: str = Field(..., min_length=6, max_length=20)


class TwoFactorDisableIn(BaseModel):
    password: str = Field(..., min_length=1)
    code: str = Field(..., min_length=6, max_length=20)


class AdminPasswordChangeIn(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=_MIN_PASSWORD)


class RiderStatusIn(BaseModel):
    status: RiderStatus


class RiderMarketIn(BaseModel):
    # None = not tied to a market: the rider is told about, and can claim, ready orders in every market.
    market_id: uuid.UUID | None


class WalletAdjustIn(BaseModel):
    direction: str = Field(..., pattern="^(credit|debit)$")
    amount: Decimal = Field(..., gt=0)
    note: str = Field(..., min_length=1, max_length=300)


class VendorTransferAckIn(BaseModel):
    note: str = Field(..., min_length=1, max_length=300)


class RaiseCapIn(BaseModel):
    extra: Decimal = Field(..., gt=0)


class AdminCancelOrderIn(BaseModel):
    refund_amount: Decimal = Field(..., ge=0)
    note: str = Field(..., min_length=1, max_length=300)


class DeliveryFeesIn(BaseModel):
    """What a rider and a hub earn per delivered order. Fixed amounts, in
    naira. The upper bound is a typo guard, not a business rule."""

    rider_fee: Decimal = Field(..., ge=0, le=100000, decimal_places=2)
    hub_fee: Decimal = Field(..., ge=0, le=100000, decimal_places=2)


class HubUpdateIn(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    is_active: bool | None = None


class SettingValueIn(BaseModel):
    # Decimals, whole numbers, yes/no and text all arrive here; the setting's
    # own type and bounds decide what's acceptable (platform_settings/registry).
    value: str | bool | int | float


class HubCreateIn(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., examples=["08012345678"])
    market_id: uuid.UUID
    hub_name: str | None = Field(default=None, max_length=120)


class ShopkeeperReplaceIn(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str


class ReassignAgentIn(BaseModel):
    agent_id: uuid.UUID
    note: str = Field(..., min_length=3, max_length=300)


class HubStageIn(BaseModel):
    stage: OrderStatus
    note: str = Field(..., min_length=3, max_length=300)


class CourierIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., max_length=30)
    cost: Decimal = Field(..., ge=0, le=100000, decimal_places=2)


class NoteIn(BaseModel):
    note: str = Field(..., min_length=3, max_length=300)


class VerifyAgentIn(BaseModel):
    # What was checked ("NIN slip, matched face"), kept with the verification.
    note: str | None = Field(default=None, max_length=300)


class AgentDutyIn(BaseModel):
    on_duty: bool


class MoveMarketIn(BaseModel):
    market_id: uuid.UUID


class UserEditIn(BaseModel):
    full_name: str | None = Field(default=None, max_length=120)
    phone: str | None = None
    email: str | None = Field(default=None, max_length=255)
    basket_cap_naira: int | None = None


class ContentIn(BaseModel):
    # e.g. "en.hero.title" - where the wording lives in the site's content.
    key: str = Field(..., min_length=3, max_length=300, pattern=r"^(en|pcm|faqs|help|landing)\.[A-Za-z0-9_.\-]+$")
    # Plain text. To go back to the original wording, reset instead of blanking.
    value: str = Field(..., min_length=1, max_length=2000)


class InvestorLinkIn(BaseModel):
    label: str = Field(..., min_length=2, max_length=120, examples=["Seed round - November"])
    # None = never expires. Short is safer: a link can always be replaced.
    expires_in_days: int | None = Field(default=30, ge=1, le=365)
    include_financials: bool = True
