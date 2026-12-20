import os

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool, StaticPool

from app.core.database import Base, get_db
import app.models  # noqa: F401  (register all tables)
from app.main import app


@pytest.fixture(autouse=True)
def _no_otp_resend_cooldown(monkeypatch):
    """Most tests log in repeatedly as the same number within a second; the
    real resend cooldown (which the OTP-delivery tests set explicitly) would
    turn that into 429s. Also guarantees no test ever talks to a real SMS or
    email provider, whatever the developer's .env holds."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "otp_resend_cooldown_seconds", 0)
    monkeypatch.setattr(settings, "sms_api_key", "")
    # No live bank list in tests (a test that wants one sets a key and a mock transport).
    monkeypatch.setattr(settings, "paystack_secret_key", "")
    from app.payouts import banks as _banks
    _banks.reset_cache()
    monkeypatch.setattr(settings, "email_api_key", "")
    # Whatever the developer's .env says, tests see the real defaults.
    monkeypatch.setattr(settings, "access_token_expire_minutes", 15)
    monkeypatch.setattr(settings, "cloudinary_cloud_name", "y0vuqbu5")
    monkeypatch.setattr(settings, "cloudinary_kyc_cloud_name", "")
    monkeypatch.setattr(settings, "kyc_encryption_key", "")
    monkeypatch.setattr(settings, "cloudinary_api_key", "")
    monkeypatch.setattr(settings, "cloudinary_api_secret", "")
    monkeypatch.setattr(settings, "web_refresh_cookie", False)
    # Admin sign-in tests that aren't about 2FA use the password alone (tests/test_admin_two_factor.py turns it on).
    monkeypatch.setattr(settings, "admin_2fa_required", False)


@pytest.fixture(autouse=True)
def _market_clock_mid_morning(monkeypatch):
    """Orders are refused outside a market's opening hours (markets/hours.py),
    so pin the clock to 10:00 Lagos (09:00 UTC) today - otherwise the whole
    suite would fail whenever it happened to run at night. Tests of the hours
    rule itself re-pin it with set_clock_utc."""
    from datetime import datetime, timezone

    pinned = datetime.now(timezone.utc).replace(hour=9, minute=0, second=0, microsecond=0)
    monkeypatch.setattr("app.markets.hours.utc_now", lambda: pinned)


async def set_role(s, user, role, *, customer: bool = True):
    """Test shorthand for the old `user.role = X`: replace the user's grants
    with exactly the role (plus a customer side, like a normal sign-up,
    unless `customer=False`) and open that app.

    This bypasses core.roles policy on purpose - tests use it to put a
    throwaway account into whatever role the scenario needs (including
    "reuse the customer as an admin"). Tests OF the grant rules call
    core.roles directly instead.
    """
    from sqlalchemy import delete

    from app.auth.models import RoleGrant
    from app.core.enums import UserRole

    await s.execute(delete(RoleGrant).where(RoleGrant.user_id == user.id))
    user.active_role = role
    if customer:
        # Includes admin: many tests reuse one signed-in account as both the
        # admin and the customer placing orders. (Real admins stand alone -
        # core.roles.can_grant enforces that; this helper bypasses it.)
        s.add(RoleGrant(user_id=user.id, role=UserRole.CUSTOMER))
    if role is not UserRole.CUSTOMER:
        s.add(RoleGrant(user_id=user.id, role=role))
    await s.flush()


async def add_user(s, role, *, customer: bool = True, **fields):
    """Create a user directly (no sign-in) already holding `role` - the
    grant-based version of `User(role=...)`. See set_role."""
    from app.auth.models import User

    user = User(active_role=role, **fields)
    s.add(user)
    await s.flush()
    await set_role(s, user, role, customer=customer)
    return user


def set_clock_utc(monkeypatch, hour: int, minute: int = 0):
    """Pin the market-hours clock to HH:MM UTC today (Lagos is UTC+1)."""
    from datetime import datetime, timezone

    pinned = datetime.now(timezone.utc).replace(hour=hour, minute=minute, second=0, microsecond=0)
    monkeypatch.setattr("app.markets.hours.utc_now", lambda: pinned)


ON_POSTGRES = bool(os.environ.get("TEST_DATABASE_URL"))


@pytest.fixture(autouse=True)
def _no_real_google_key(monkeypatch):
    """Tests use the built-in stand-in for Google (places, roads), never the real service, even when the
    developer's .env has a real key. A test of the real path sets one itself."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "google_maps_api_key", "")


@pytest_asyncio.fixture
async def _engine():
    """SQLite in memory by default (fast). Set TEST_DATABASE_URL to a throwaway
    Postgres (postgresql+asyncpg://...) to run the same tests on the real thing:
    row locks, advisory locks and enum types behave differently there, and
    several tests (marked `postgres_only`) need real concurrency. The database
    is emptied and rebuilt for every test, so never point it at one you care about."""
    if ON_POSTGRES:
        engine = create_async_engine(os.environ["TEST_DATABASE_URL"], poolclass=NullPool)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
    else:
        engine = create_async_engine(
            "sqlite+aiosqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest_asyncio.fixture
async def db_session_factory(_engine):
    """Exposes a session factory so tests can seed/inspect the DB directly."""
    factory = async_sessionmaker(_engine, expire_on_commit=False)
    # Kept on the app for stall_for: pytest loads this file under a different module name from the one
    # tests import it by, so a global here wouldn't be the same one they see.
    app.state.test_sessions = factory
    app.state.test_receipts = {}  # receipt_photo's named photos, fresh for each test
    return factory


async def stall_for(order_id, account_number="9012345678", bank_code="999992") -> str:
    """A confirmed stall in the order's market that pays `account_number`, for tests whose subject is paying
    vendors, not registering stalls (agents can only pay a confirmed stall: jit.service.pay_vendor). The same
    account in the same market gives the same stall."""
    import uuid as _uuid

    from sqlalchemy import select

    from app.jit.models import Seller, StallStatus
    from app.orders.models import Order

    async with app.state.test_sessions() as s:
        market_id = (await s.execute(select(Order.market_id).where(Order.id == _uuid.UUID(str(order_id))))).scalar_one()
        stall = (await s.execute(select(Seller).where(
            Seller.market_id == market_id, Seller.account_number == account_number,
        ))).scalars().first()
        if stall is None:
            stall = Seller(
                market_id=market_id, name=f"Stall {account_number[-4:]}", account_number=account_number,
                bank_code=bank_code, account_name=f"TEST ACCOUNT {account_number[-4:]}",
                status=StallStatus.CONFIRMED,
            )
            s.add(stall)
            await s.commit()
        return str(stall.id)


@pytest_asyncio.fixture
async def client(_engine, db_session_factory):
    async def override_get_db():
        async with db_session_factory() as s:
            try:
                yield s
                await s.commit()
            except Exception:
                await s.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def seed_float():
    """Placeholder hook; float is seeded inline in tests that need it."""
    return None


async def pay_deposit(client, headers, order_id, *, short_by=None, db=None):
    """Every order pays its whole estimate up front before an agent can be
    accepted or shopping can start (orders.fees.required_deposit). Fund the
    customer's wallet with exactly that and pay it, the way a real customer
    would - for tests whose subject is something later in the flow.

    short_by (with db, the session factory) records the up-front payment that
    much lower, so the final bill comes in above what was paid - the same as an
    approved price rise or an added item. That's the only way an order still
    owes money after shopping, so tests of the balance path use it."""
    from decimal import Decimal

    r = await client.get(f"/orders/{order_id}", headers=headers)
    assert r.status_code == 200, r.text
    deposit = Decimal(r.json()["deposit_amount"])
    if deposit <= 0 or r.json().get("deposit_paid_at"):
        return
    if short_by:
        import uuid as _uuid
        from app.orders.models import Order
        async with db() as s:
            o = await s.get(Order, _uuid.UUID(str(order_id)))
            o.deposit_amount = deposit - Decimal(str(short_by))
            await s.commit()
            deposit = o.deposit_amount
    r = await client.post("/wallet/fund", headers=headers, json={"amount": str(deposit)})
    assert r.status_code == 200, r.text
    r = await client.post(f"/payments/orders/{order_id}/deposit/pay-from-wallet", headers=headers)
    assert r.status_code == 200, r.text


async def make_hub(client, db_session_factory, market_id, phone="+2348055500001"):
    """A shopkeeper account with a hub in `market_id`; returns (headers, hub_id)."""
    from sqlalchemy import select

    from app.auth.models import User
    from app.core.enums import UserRole
    from app.hubs.models import Hub

    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    token = r.json()["access_token"]
    async with db_session_factory() as s:
        user = (await s.execute(select(User).where(User.phone == phone))).scalar_one()
        await set_role(s, user, UserRole.SHOPKEEPER)
        # An established hub: set up and taking drop-offs.
        from datetime import datetime, timezone
        hub = Hub(market_id=market_id, user_id=user.id, name="Test Hub", setup_completed_at=datetime.now(timezone.utc))
        s.add(hub)
        await s.commit()
        hub_id = hub.id
    return {"Authorization": f"Bearer {token}"}, hub_id


async def through_hub(client, db_session_factory, order_id, market_id, agent_h):
    """Take a PAID order through the hub: agent drops, shopkeeper receives,
    shopkeeper marks ready. Leaves it READY_FOR_PICKUP; returns hub headers."""
    hub_h, _ = await make_hub(client, db_session_factory, market_id)
    r = await client.post(f"/delivery/orders/{order_id}/drop-at-hub", headers=agent_h)
    assert r.status_code == 200, r.text
    r = await client.post(f"/hubs/orders/{order_id}/receive", headers=hub_h, json={})
    assert r.status_code == 200, r.text
    r = await client.post(f"/hubs/orders/{order_id}/ready", headers=hub_h)
    assert r.status_code == 200, r.text
    return hub_h


async def make_rider(client, db_session_factory, market_id=None, phone="+2348066600001"):
    """A rider login with an ACTIVE roster record; returns its headers."""
    from sqlalchemy import select

    from app.auth.models import User
    from app.core.enums import UserRole
    from app.riders.models import Rider

    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    token = r.json()["access_token"]
    async with db_session_factory() as s:
        user = (await s.execute(select(User).where(User.phone == phone))).scalar_one()
        await set_role(s, user, UserRole.RIDER)
        s.add(Rider(user_id=user.id, full_name="Test Rider", phone=phone, market_id=market_id))
        await s.commit()
    return {"Authorization": f"Bearer {token}"}


async def out_for_delivery(client, db_session_factory, order_id, market_id, agent_h,
                           rider_phone="+2348066600001"):
    """Take a PAID order all the way out: hub custody, a rider claims it, the
    shopkeeper releases it with the rider's code. Returns (hub_h, rider_h)."""
    hub_h = await through_hub(client, db_session_factory, order_id, market_id, agent_h)
    rider_h = await make_rider(client, db_session_factory, market_id, phone=rider_phone)
    r = await client.post(f"/riders/jobs/{order_id}/claim", headers=rider_h)
    assert r.status_code == 200, r.text
    r = await client.post(f"/hubs/orders/{order_id}/handover", headers=hub_h,
                          json={"code": r.json()["pickup_code"]})
    assert r.status_code == 200, r.text
    return hub_h, rider_h


async def deliver_order(db_session_factory, order_id):
    """Mark an order delivered and confirmed, as the customer's confirmation
    would (without the payouts) - for tests about what counts as completed."""
    import uuid
    from datetime import datetime, timezone

    from sqlalchemy import select

    from app.core.enums import OrderStatus
    from app.orders.models import Order

    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(str(order_id))))).scalar_one()
        o.status = OrderStatus.CLOSED
        o.delivered_at = datetime.now(timezone.utc)
        await s.commit()


def stall_photo(age_s: int = 0) -> str:
    """A stall photo link as Cloudinary gives it, uploaded `age_s` seconds ago (the "/v<time>/" part), with its
    own name, so each new stall in a test has a fresh, unused photo (markets.service._check_stall_photo)."""
    import time
    import uuid as _uuid

    from app.core.config import settings

    return (f"https://res.cloudinary.com/{settings.cloudinary_cloud_name}/image/upload/"
            f"v{int(time.time()) - age_s}/stalls/{_uuid.uuid4().hex}.jpg")


def receipt_photo(name: str | None = None) -> str:
    """A purchase photo link as Cloudinary gives it, uploaded just now (jit/photos.py refuses one from before the
    order, or one already used as another payment's receipt). Each call is a new photo; ask by `name` to get the
    same link again within a test (to compare it later)."""
    import uuid as _uuid

    cache = app.state.test_receipts
    if name is None or name not in cache:
        url = stall_photo().replace("/stalls/", "/receipts/")
        if name is None:
            return url
        cache[name] = url
    return cache[name]
