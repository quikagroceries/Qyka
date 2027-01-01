import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.admin import service as admin_service
from app.orders import fee_settings, fees
from app.admin.routes import router as admin_router
from app.agent.routes import router as agent_router
from app.market_changes.routes import admin_router as market_changes_admin_router, router as market_changes_router
from app.agent_applications.routes import router as agent_applications_router
from app.auth.routes import router as auth_router
from app.payouts.routes import admin_router as payouts_admin_router, router as payouts_router
from app.waitlist.routes import admin_router as waitlist_admin_router, router as waitlist_router
from app.activity.routes import admin_router as activity_admin_router, router as activity_router
from app.calls.routes import router as calls_router
from app.content.routes import router as content_router
from app.chat.routes import conversations_router, router as chat_router
from app.core.config import settings
from app.core.database import AsyncSessionLocal, get_db
from app.core.health import check_ready
from app.core.logging import configure_logging, request_logging_middleware
from app.core.monitoring import init_sentry
from app.platform_settings import service as platform
from app.delivery.routes import router as delivery_router
from app.dev.routes import router as dev_router
from app.float.routes import router as float_router
from app.hubs.routes import router as hubs_router
from app.investors.routes import router as investors_router
from app.jobs.in_api import jobs_running
from app.jit.routes import router as jit_router
from app.locations.routes import router as locations_router
from app.markets.routes import router as markets_router
from app.notifications.routes import router as notifications_router
from app.orders.routes import router as orders_router
from app.payments.routes import router as payments_router
from app.kyc.routes import router as kyc_router
from app.ratings.routes import router as ratings_router
from app.riders.routes import router as riders_router
from app.tracking.routes import router as tracking_router
from app.stalls.routes import admin_router as stalls_admin_router, hub_router as stalls_hub_router
from app.stalls.price_routes import staff_router as stall_prices_router, vendor_router
from app.price_guide.routes import admin_router as price_guide_admin_router, hub_router as price_guide_hub_router, public_router as price_guide_router
from app.notifications.whatsapp_routes import router as whatsapp_webhook_router
from app.wallet.routes import router as wallet_router


configure_logging()
init_sentry("api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with AsyncSessionLocal() as session:
        await admin_service.bootstrap_admin(
            session, settings.bootstrap_admin_email, settings.bootstrap_admin_password
        )
    async with jobs_running():
        yield


API_DESCRIPTION = """
Backend for Qyka: customers send a market list, an **agent** shops it live at the
stalls, drops it at a market **hub** (shopkeeper), and a **rider** delivers it.

## Authentication
1. `POST /auth/request-otp` with a phone number or email.
2. `POST /auth/verify-otp` with the code. The response holds an `access_token`.
3. Click **Authorize** (top right) and paste the token. It is sent as
   `Authorization: Bearer <token>`.

Access depends on the account's role: customer, agent, rider, shopkeeper or admin.
Money amounts are decimal strings in naira (e.g. `"1000.00"`).
Errors come back as `{"detail": "..."}`.
"""

TAGS_METADATA = [
    {"name": "auth", "description": "Sign in with a one-time code; the current user's profile."},
    {"name": "markets", "description": "Markets, their opening hours and vendors (stalls)."},
    {"name": "agent-applications", "description": "Applying to become an agent or rider."},
    {"name": "float", "description": "Agent float (working money)."},
    {"name": "orders", "description": "Create and follow orders; shopping, items and approvals."},
    {"name": "chat", "description": "Per-order chat between customer and agent, and the inbox."},
    {"name": "jit", "description": "Just-in-time spending: pay vendors from the customer's authorisation."},
    {"name": "payments", "description": "Deposits, balances and wallet funding (Paystack)."},
    {"name": "wallet", "description": "Customer wallet balance and history."},
    {"name": "delivery", "description": "Hand-off: drop at hub, packing photos, delivery confirmation."},
    {"name": "locations", "description": "Location data."},
    {"name": "ratings", "description": "Rating an agent after delivery."},
    {"name": "notifications", "description": "In-app notifications."},
    {"name": "admin", "description": "Admin-only management and oversight."},
    {"name": "agent", "description": "Agent-facing endpoints."},
    {"name": "hubs", "description": "Shopkeeper hub: check in, mark ready, hand over to a rider."},
    {"name": "content", "description": "Public site content."},
    {"name": "investors", "description": "Investor view."},
    {"name": "riders", "description": "Rider jobs: claim, release, deliver with the customer's code, earnings."},
    {"name": "calls", "description": "Calls between participants."},
    {"name": "dev", "description": "Development-only helpers. Not available in production."},
]

app = FastAPI(
    title=settings.app_name,
    description=API_DESCRIPTION,
    version="1.0.0",
    openapi_tags=TAGS_METADATA,
    docs_url="/docs" if settings.docs_enabled else None,
    redoc_url="/redoc" if settings.docs_enabled else None,
    openapi_url="/openapi.json" if settings.docs_enabled else None,
    lifespan=lifespan,
)

from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Browsers hide custom response headers unless exposed: the web app reads
    # why a staff action was refused (paused, still being reviewed...).
    expose_headers=["X-Qyka-Reason"],
)


@app.middleware("http")
async def _request_logging(request, call_next):
    return await request_logging_middleware(request, call_next)


@app.get("/health")
async def health() -> dict[str, str]:
    """Liveness: the process is up. Cheap, touches nothing."""
    return {"status": "ok", "app": settings.app_name}


@app.get("/health/ready")
async def health_ready(db: AsyncSession = Depends(get_db)) -> JSONResponse:
    """Readiness (what Render's health check calls): the database answers and, on a
    deployed server, is migrated to the version this code expects. See core/health.py."""
    ready, reason, revision = await check_ready(db)
    if not ready:
        return JSONResponse(status_code=503, content={"status": "unavailable", "reason": reason})
    return JSONResponse(content={"status": "ok", "revision": revision, "git": os.environ.get("RENDER_GIT_COMMIT")})


@app.get("/pricing")
async def pricing(db: AsyncSession = Depends(get_db)) -> dict:
    """Public fee rules - what a new order would be priced by right now. The
    single source the website's pricing calculator and checkout estimates
    read from (set by an owner under Platform settings)."""
    cfg = await platform.pricing(db)
    summary = fees.pricing_summary(cfg)
    # What the people who do the work earn, so the website's earnings
    # estimators quote the real figures. Rider and hub pay are per market
    # (Admin > Delivery pay); this is the default that applies unless a market
    # has its own.
    default = await fee_settings.get_global(db)
    summary.update({
        "agent_base_pay": str(cfg.agent_base_share),
        "agent_included_minutes": cfg.included_minutes,
        "rider_pay": str(default.rider_fee if default else fees.DEFAULT_RIDER_FEE),
        "hub_pay": str(default.hub_fee if default else fees.DEFAULT_HUB_FEE),
    })
    return summary


@app.get("/status")
async def platform_status(db: AsyncSession = Depends(get_db)) -> dict:
    """Public: whether new orders are open, and what to tell customers if not."""
    paused = await platform.get(db, "orders_paused")
    return {
        "orders_paused": paused,
        "message": await platform.get(db, "orders_paused_message") if paused else None,
    }


# Registered in the order they'd actually be hit in a real run of the app:
# sign in -> set up markets/agents/float -> place an order -> shop, pay,
# deliver -> ongoing notifications and admin oversight -> dev-only helpers.
app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(markets_router, prefix="/markets", tags=["markets"])
app.include_router(
    agent_applications_router,
    prefix="/agent-applications",
    tags=["agent-applications"],
)
app.include_router(kyc_router, prefix="/kyc-uploads", tags=["agent-applications"])
app.include_router(float_router, prefix="/float", tags=["float"])
app.include_router(orders_router, prefix="/orders", tags=["orders"])
# Same "/orders" prefix as orders_router - messages hang off /orders/{id}/messages.
app.include_router(chat_router, prefix="/orders", tags=["chat"])
app.include_router(conversations_router, prefix="/chat", tags=["chat"])
app.include_router(jit_router, prefix="/jit", tags=["jit"])
app.include_router(payments_router, prefix="/payments", tags=["payments"])
app.include_router(wallet_router, prefix="/wallet", tags=["wallet"])
app.include_router(delivery_router, prefix="/delivery", tags=["delivery"])
app.include_router(locations_router, prefix="/locations", tags=["locations"])
# Same "/orders" prefix as chat_router - rating hangs off /orders/{id}/rating.
app.include_router(ratings_router, prefix="/orders", tags=["ratings"])
app.include_router(notifications_router, prefix="/notifications", tags=["notifications"])
app.include_router(admin_router, prefix="/admin", tags=["admin"])
app.include_router(agent_router, prefix="/agent", tags=["agent"])
app.include_router(market_changes_router, prefix="/agent/market-change", tags=["agent"])
app.include_router(market_changes_admin_router, prefix="/admin/market-changes", tags=["admin"])
app.include_router(hubs_router, prefix="/hubs", tags=["hubs"])
app.include_router(content_router, prefix="/content", tags=["content"])
app.include_router(investors_router, prefix="/investors", tags=["investors"])
app.include_router(riders_router, prefix="/riders", tags=["riders"])
app.include_router(tracking_router, prefix="/orders", tags=["tracking"])
app.include_router(stalls_hub_router, prefix="/hubs", tags=["stalls"])
app.include_router(stalls_admin_router, prefix="/admin/stalls", tags=["admin"])
app.include_router(vendor_router, prefix="/vendor", tags=["vendors"])
app.include_router(stall_prices_router, prefix="/stall-prices", tags=["vendors"])
app.include_router(price_guide_router, prefix="/price-guide", tags=["price guide"])
app.include_router(price_guide_admin_router, prefix="/admin/price-guide", tags=["admin"])
app.include_router(price_guide_hub_router, prefix="/hubs", tags=["price guide"])
app.include_router(whatsapp_webhook_router, prefix="/webhooks", tags=["whatsapp"])
app.include_router(calls_router, prefix="/calls", tags=["calls"])
app.include_router(payouts_router, prefix="/payouts", tags=["payouts"])
app.include_router(payouts_admin_router, prefix="/admin/payouts", tags=["admin"])
app.include_router(waitlist_router, prefix="/waitlist", tags=["waitlist"])
app.include_router(activity_router, prefix="/activity", tags=["activity"])
app.include_router(activity_admin_router, prefix="/admin", tags=["admin"])
app.include_router(waitlist_admin_router, prefix="/admin/waitlist", tags=["admin"])
app.include_router(dev_router, prefix="/dev", tags=["dev"])
