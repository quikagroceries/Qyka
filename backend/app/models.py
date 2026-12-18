"""Import all models here so Alembic autogenerate sees every table."""

from app.agent_applications.models import AgentApplication  # noqa: F401
from app.auth.models import AuthSession, OtpCode, RoleGrant, User  # noqa: F401
from app.kyc.models import KycUpload  # noqa: F401
from app.calls.models import Call  # noqa: F401
from app.chat.models import ChatRead, Message  # noqa: F401
from app.float.models import FloatLedger, PoolLock  # noqa: F401
from app.markets.models import Agent, Market  # noqa: F401
from app.orders.models import Order, OrderItem  # noqa: F401
from app.payments.models import Transaction  # noqa: F401
from app.wallet.models import Wallet, WalletLedger  # noqa: F401
from app.notifications.models import Notification, PushToken, WhatsAppMessage  # noqa: F401
from app.jit.models import (  # noqa: F401
    SpendingAuthorization, Seller, VendorAccount, VendorTransfer,
)
from app.ratings.models import AgentRating  # noqa: F401
from app.locations.models import LocationSearch  # noqa: F401
from app.riders.models import Rider  # noqa: F401
from app.hubs.models import Hub  # noqa: F401
from app.orders.fee_settings import FeeSetting  # noqa: F401
from app.admin.audit import AdminAuditLog  # noqa: F401
from app.platform_settings.models import PlatformSetting  # noqa: F401
from app.content.models import SiteContent  # noqa: F401
from app.investors.models import InvestorLink  # noqa: F401
from app.payouts.models import Payout, PayoutAccount  # noqa: F401
from app.jobs.models import JobRun  # noqa: F401
from app.market_changes.models import MarketChangeRequest  # noqa: F401
from app.agent_applications.guarantor_models import GuarantorCall  # noqa: F401
from app.waitlist.models import AppWaitlist  # noqa: F401
from app.activity.models import ActivityEvent, LocationPing  # noqa: F401
from app.price_guide.models import MarketPrice  # noqa: F401
import app.activity.recorder  # noqa: F401,E402  (registers the activity log's save hook)
