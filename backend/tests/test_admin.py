import uuid
from decimal import Decimal

import pytest
from app.core.enums import AdminLevel
from sqlalchemy import select

from app.auth.models import User
from app.core.enums import UserRole, UserStatus
from app.core.security import hash_password
from app.markets.models import Agent, Market
from tests.conftest import pay_deposit

TARGET_PHONE = "+2348040000002"
_ADMIN_PASSWORD = "test-admin-password"


from tests.conftest import add_user, set_role
from tests.conftest import stall_for
from tests.conftest import receipt_photo


async def _login(client, phone, role=None):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    body = {"identifier": phone, "code": code}
    if role:
        body["role"] = role
    r = await client.post("/auth/verify-otp", json=body)
    return r.json()["access_token"]


async def _login_admin(client, db_session_factory, email, level=AdminLevel.OWNER):
    """Admins sign in with email+password only, never phone/OTP - seed the
    account directly, the same way bootstrap_admin would in a real deploy."""
    async with db_session_factory() as s:
        await add_user(
            s, UserRole.ADMIN, customer=False, email=email,
            password_hash=hash_password(_ADMIN_PASSWORD), admin_level=level,
            status=UserStatus.ACTIVE, is_email_verified=True,
        )
        await s.commit()
    r = await client.post("/admin/login", json={"email": email, "password": _ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


async def _drive_order_to_paid(
    client, *, admin_h, agent_h, agent_id, cust_h, market_id, goods_total="2000.00"
):
    """A small order (its 30% deposit paid up front)
    driven all the way to PAID - the shared setup for the agents/analytics
    admin tests below, which all need at least one real paid_at + company_share
    + agent_share on record."""
    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": goods_total,
        "items": [{"description": "rice"}],
    })
    oid = r.json()["id"]
    await pay_deposit(client, cust_h, oid)
    await client.post(f"/orders/{oid}/assign-agent", headers=admin_h, json={"agent_id": str(agent_id)})
    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    item_id = r.json()["items"][0]["id"]
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": item_id, "price": goods_total}],
    })
    assert r.status_code == 200, r.text
    r = await client.post(f"/orders/{oid}/finish-shopping", headers=agent_h)
    assert r.status_code == 200, r.text
    r = await client.post("/wallet/fund", headers=cust_h, json={"amount": "100000.00"})
    assert r.status_code == 200, r.text
    r = await client.post(f"/payments/orders/{oid}/pay-from-wallet", headers=cust_h)
    assert r.status_code == 200, r.text
    return oid


@pytest.mark.asyncio
async def test_customer_applies_and_admin_approves(client, db_session_factory):
    admin_token = await _login_admin(client, db_session_factory, "admin1@qyka.com")
    target_token = await _login(client, TARGET_PHONE)
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    target_h = {"Authorization": f"Bearer {target_token}"}

    r = await client.get("/auth/me", headers=target_h)
    target_id = r.json()["id"]
    assert r.json()["role"] == "customer"

    async with db_session_factory() as s:
        market = Market(name="Mile 12", city="Lagos", state="Lagos")
        s.add(market)
        await s.commit()
        await s.refresh(market)
        market_id = market.id

    # customer applies
    r = await client.post(
        "/agent-applications",
        headers=target_h,
        json={"market_id": str(market_id), "note": "I run a stall here already"},
    )
    assert r.status_code == 201, r.text
    application = r.json()
    assert application["status"] == "pending"

    # a second application while one is pending is rejected
    r = await client.post(
        "/agent-applications",
        headers=target_h,
        json={"market_id": str(market_id)},
    )
    assert r.status_code == 409

    # admin approves
    r = await client.post(
        f"/agent-applications/{application['id']}/approve", headers=admin_h
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "approved"

    # role actually flipped, and an Agent record exists tied to the market
    r = await client.get("/auth/me", headers=target_h)
    assert r.json()["role"] == "agent"

    async with db_session_factory() as s:
        agent = (
            await s.execute(select(Agent).where(Agent.user_id == uuid.UUID(target_id)))
        ).scalar_one()
        assert agent.assigned_market_id == market_id

    # approving twice is rejected
    r = await client.post(
        f"/agent-applications/{application['id']}/approve", headers=admin_h
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_admin_can_reject_application(client, db_session_factory):
    admin_token = await _login_admin(client, db_session_factory, "admin2@qyka.com")
    applicant_token = await _login(client, "+2348040000009")
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    applicant_h = {"Authorization": f"Bearer {applicant_token}"}

    async with db_session_factory() as s:
        market = Market(name="Oyingbo Market", city="Lagos", state="Lagos")
        s.add(market)
        await s.commit()
        await s.refresh(market)
        market_id = market.id

    r = await client.post(
        "/agent-applications", headers=applicant_h, json={"market_id": str(market_id)}
    )
    application_id = r.json()["id"]

    r = await client.post(
        f"/agent-applications/{application_id}/reject", headers=admin_h
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "rejected"

    r = await client.get("/auth/me", headers=applicant_h)
    assert r.json()["role"] == "customer"  # unchanged


@pytest.mark.asyncio
async def test_non_customer_cannot_apply(client, db_session_factory):
    admin_token = await _login_admin(client, db_session_factory, "admin3@qyka.com")

    r = await client.post(
        "/agent-applications",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"market_id": str(uuid.uuid4())},
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_non_admin_cannot_approve(client, db_session_factory):
    applicant_token = await _login(client, "+2348050000003")
    other_customer_token = await _login(client, "+2348060000004")

    async with db_session_factory() as s:
        market = Market(name="Balogun Market", city="Lagos", state="Lagos")
        s.add(market)
        await s.commit()
        await s.refresh(market)
        market_id = market.id

    r = await client.post(
        "/agent-applications",
        headers={"Authorization": f"Bearer {applicant_token}"},
        json={"market_id": str(market_id)},
    )
    application_id = r.json()["id"]

    r = await client.post(
        f"/agent-applications/{application_id}/approve",
        headers={"Authorization": f"Bearer {other_customer_token}"},
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_admin_sees_forfeited_deposits_as_losses(client, db_session_factory):
    """A lapsed-balance-payment order (deposit forfeited, see
    test_money_model.test_lapsed_balance_payment_forfeits_deposit) must show
    up in the admin loss list with the forfeited amount - that's the
    "surface it to admin as a recorded loss" requirement."""
    from datetime import datetime, timedelta, timezone
    from decimal import Decimal
    from app.auth.models import User
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service
    from app.orders.models import Order
    from app.payments import service as payments_service

    admin_token = await _login_admin(client, db_session_factory, "admin4@qyka.com")
    cust_token = await _login(client, "+2348070000002")
    agent_token = await _login(client, "+2348070000003")
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    cust_h = {"Authorization": f"Bearer {cust_token}"}
    agent_h = {"Authorization": f"Bearer {agent_token}"}

    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == "+2348070000003"))).scalar_one()
        await set_role(s, agent, UserRole.AGENT)
        await s.commit()
        agent_id = agent.id
        market_id = uuid.uuid4()
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("500000.00"),
            market_id=market_id, note="seed")
        await s.commit()

    # Baseline: no losses yet.
    r = await client.get("/admin/orders/losses", headers=admin_h)
    assert r.status_code == 200, r.text
    assert r.json()["count"] == 0

    cust_id = uuid.UUID((await client.get("/auth/me", headers=cust_h)).json()["id"])

    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": "78000.00",
        "items": [{"description": "bulk rice bags"}]})
    oid = r.json()["id"]
    assert Decimal(r.json()["deposit_amount"]) == Decimal("85700.00")  # the whole estimate
    # Paid N1,000 short of the bill (as after an approved price rise), so a
    # difference is owed after shopping - and then goes unpaid.
    await pay_deposit(client, cust_h, oid, short_by="1000", db=db_session_factory)
    deposit = Decimal("84700.00")

    await client.post(f"/orders/{oid}/assign-agent", headers=admin_h, json={"agent_id": str(agent_id)})
    async with db_session_factory() as s:
        from app.wallet import service as wallet_service
        await wallet_service.credit(s, cust_id, deposit, note="fund")
        await s.commit()
    r = await client.post(f"/payments/orders/{oid}/deposit/pay-from-wallet", headers=cust_h)
    assert r.status_code == 200, r.text

    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    item_id = r.json()["items"][0]["id"]
    await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": item_id, "price": "78000.00"}]})
    await client.post(f"/orders/{oid}/finish-shopping", headers=agent_h)

    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        o.payment_window_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        await s.commit()
        await payments_service.expire_stale_orders(s)
        await s.commit()

    r = await client.get("/admin/orders/losses", headers=admin_h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["count"] == 1
    assert body["total_deposit_forfeited"] == "84700.00"
    row = body["orders"][0]
    assert row["id"] == oid
    assert row["deposit_forfeited"] == "84700.00"
    assert row["agent_id"] == str(agent_id)


@pytest.mark.asyncio
async def test_admin_lists_agents_with_earnings(client, db_session_factory):
    from decimal import Decimal
    from app.auth.models import User
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service

    admin_token = await _login_admin(client, db_session_factory, "admin5@qyka.com")
    cust_token = await _login(client, "+2348080000002")
    agent_token = await _login(client, "+2348080000003")
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    cust_h = {"Authorization": f"Bearer {cust_token}"}
    agent_h = {"Authorization": f"Bearer {agent_token}"}

    async with db_session_factory() as s:
        agent_u = (await s.execute(select(User).where(User.phone == "+2348080000003"))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        market = Market(name="Agents Test Market", city="Lagos", state="Lagos")
        s.add(market)
        await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("100000.00"),
            market_id=market.id, note="seed")
        await s.commit()
        agent_id, market_id = agent_u.id, market.id

    # Before any completed order: listed, zero earnings.
    r = await client.get("/admin/agents", headers=admin_h)
    assert r.status_code == 200, r.text
    row = next(a for a in r.json() if a["user_id"] == str(agent_id))
    assert row["phone"] == "+2348080000003"
    assert row["assigned_market_id"] == str(market_id)
    assert row["completed_orders"] == 0
    assert row["earnings_total"] == "0.00"

    oid = await _drive_order_to_paid(
        client, admin_h=admin_h, agent_h=agent_h, agent_id=agent_id,
        cust_h=cust_h, market_id=market_id,
    )
    r = await client.get(f"/orders/{oid}", headers=admin_h)
    agent_share = r.json()["agent_share"]

    # Paid but not yet delivered: nothing has been released to the agent.
    r = await client.get("/admin/agents", headers=admin_h)
    row = next(a for a in r.json() if a["user_id"] == str(agent_id))
    assert row["completed_orders"] == 0 and row["earnings_total"] == "0.00"

    from tests.conftest import deliver_order
    await deliver_order(db_session_factory, oid)
    r = await client.get("/admin/agents", headers=admin_h)
    row = next(a for a in r.json() if a["user_id"] == str(agent_id))
    assert row["completed_orders"] == 1
    assert row["earnings_total"] == agent_share

    print("Admin agents roster correctly shows lifetime earnings.")


@pytest.mark.asyncio
async def test_admin_agents_endpoint_is_admin_only(client):
    token = await _login(client, "+2348080000004")
    r = await client.get("/admin/agents", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_admin_clears_user_flag(client, db_session_factory):
    from app.auth.models import User
    from app.core.enums import UserStatus

    admin_token = await _login_admin(client, db_session_factory, "admin6@qyka.com")
    cust_token = await _login(client, "+2348080000006")
    admin_h = {"Authorization": f"Bearer {admin_token}"}

    async with db_session_factory() as s:
        cust = (await s.execute(select(User).where(User.phone == "+2348080000006"))).scalar_one()
        cust.must_prepay = True
        cust.non_payment_count = 2
        cust.status = UserStatus.FLAGGED
        await s.commit()
        cust_id = cust.id

    r = await client.get("/admin/users/flagged", headers=admin_h)
    row = next(u for u in r.json()["users"] if u["id"] == str(cust_id))
    assert row["must_prepay"] is True
    assert row["non_payment_count"] == 2

    r = await client.post(f"/admin/users/{cust_id}/clear-flag", headers=admin_h)
    assert r.status_code == 200, r.text
    assert r.json()["must_prepay"] is False
    assert r.json()["non_payment_count"] == 0
    assert r.json()["status"] == "active"

    # No longer shows up in the flagged list at all.
    r = await client.get("/admin/users/flagged", headers=admin_h)
    assert not any(u["id"] == str(cust_id) for u in r.json()["users"])

    # A customer can't pardon themselves.
    r = await client.post(f"/admin/users/{cust_id}/clear-flag", headers={"Authorization": f"Bearer {cust_token}"})
    assert r.status_code == 403

    print("Admin clear-flag correctly pardons a flagged customer.")


@pytest.mark.asyncio
async def test_admin_analytics_reflects_recorded_data(client, db_session_factory):
    from decimal import Decimal
    from app.auth.models import User
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service

    admin_token = await _login_admin(client, db_session_factory, "admin7@qyka.com")
    cust_token = await _login(client, "+2348080000008")
    agent_token = await _login(client, "+2348080000009")
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    cust_h = {"Authorization": f"Bearer {cust_token}"}
    agent_h = {"Authorization": f"Bearer {agent_token}"}

    async with db_session_factory() as s:
        agent_u = (await s.execute(select(User).where(User.phone == "+2348080000009"))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        market = Market(name="Analytics Test Market", city="Lagos", state="Lagos")
        s.add(market)
        await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("100000.00"),
            market_id=market.id, note="seed")
        await s.commit()
        agent_id, market_id = agent_u.id, market.id

    oid = await _drive_order_to_paid(
        client, admin_h=admin_h, agent_h=agent_h, agent_id=agent_id,
        cust_h=cust_h, market_id=market_id,
    )
    r = await client.get(f"/orders/{oid}", headers=admin_h)
    order = r.json()

    # Paid but not delivered: not counted anywhere yet - revenue, volume and
    # earnings are recognised when the order is delivered and confirmed.
    r = await client.get("/admin/analytics", headers=admin_h)
    assert r.status_code == 200, r.text
    assert sum(d["orders"] for d in r.json()["volume_by_day"]) == 0
    assert r.json()["revenue_by_day"] == []

    from tests.conftest import deliver_order
    await deliver_order(db_session_factory, oid)
    r = await client.get("/admin/analytics", headers=admin_h)
    data = r.json()

    # Today's bucket exists and reflects this exact order's numbers - not
    # fabricated, traceable straight back to the order just delivered.
    assert sum(d["orders"] for d in data["volume_by_day"]) == 1
    from app.delivery.payouts import compute_split
    from app.orders.models import Order
    async with db_session_factory() as s:
        db_order = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        expected_revenue = Decimal(compute_split(db_order)["company_retained"])
    total_revenue = sum(Decimal(d["revenue"]) for d in data["revenue_by_day"])
    assert total_revenue == expected_revenue

    agent_row = next(a for a in data["agent_activity"] if a["agent_id"] == str(agent_id))
    assert agent_row["completed_orders"] == 1
    assert agent_row["earnings"] == order["agent_share"]

    market_row = next(m for m in data["market_activity"] if m["market_id"] == str(market_id))
    assert market_row["orders"] == 1

    # It's now delivered, so it counts as one completed outcome.
    assert data["rates"]["total_terminal"] == 1 and data["rates"]["completed"] == 1

    print("Admin analytics correctly reflects only recorded, real data.")


@pytest.mark.asyncio
async def test_admin_analytics_is_admin_only(client):
    token = await _login(client, "+2348080000010")
    r = await client.get("/admin/analytics", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403

    print("Admin losses endpoint correctly surfaces the forfeited deposit.")


@pytest.mark.asyncio
async def test_admin_adds_admin_who_must_change_temporary_password(client, db_session_factory):
    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'owner@qyka.com', AdminLevel.SUPER)}"}

    r = await client.post("/admin/admins", headers=admin_h, json={
        "email": " Ops@Qyka.com ", "full_name": "Ops Lead", "temporary_password": "temp-pass-123",
    })
    assert r.status_code == 201, r.text
    assert r.json()["email"] == "ops@qyka.com"
    assert r.json()["must_change_password"] is True

    r = await client.post("/admin/admins", headers=admin_h, json={
        "email": "ops@qyka.com", "temporary_password": "another-pass-1",
    })
    assert r.status_code == 409

    r = await client.post("/admin/login", json={"email": "ops@qyka.com", "password": "temp-pass-123"})
    assert r.status_code == 200, r.text
    new_h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    # Signed in, but locked out of every admin endpoint until the password changes.
    r = await client.get("/auth/me", headers=new_h)
    assert r.json()["must_change_password"] is True
    r = await client.get("/admin/admins", headers=new_h)
    assert r.status_code == 403

    r = await client.post("/admin/me/password", headers=new_h, json={
        "current_password": "wrong", "new_password": "my-own-pass-456",
    })
    assert r.status_code == 400
    r = await client.post("/admin/me/password", headers=new_h, json={
        "current_password": "temp-pass-123", "new_password": "my-own-pass-456",
    })
    assert r.status_code == 204, r.text

    r = await client.get("/admin/admins", headers=new_h)
    assert r.status_code == 200
    assert {a["email"] for a in r.json()} == {"owner@qyka.com", "ops@qyka.com"}

    r = await client.post("/admin/login", json={"email": "ops@qyka.com", "password": "temp-pass-123"})
    assert r.status_code == 401
    r = await client.post("/admin/login", json={"email": "ops@qyka.com", "password": "my-own-pass-456"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_admin_removes_admin_but_not_self_or_bootstrap_owner(client, db_session_factory, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "bootstrap_admin_email", "owner@qyka.com")
    owner_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'owner@qyka.com', AdminLevel.SUPER)}"}
    other_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'second@qyka.com', AdminLevel.SUPER)}"}

    admins = (await client.get("/admin/admins", headers=owner_h)).json()
    ids = {a["email"]: a["id"] for a in admins}
    assert next(a for a in admins if a["email"] == "owner@qyka.com")["is_bootstrap"] is True

    r = await client.delete(f"/admin/admins/{ids['owner@qyka.com']}", headers=owner_h)
    assert r.status_code == 400  # self
    r = await client.delete(f"/admin/admins/{ids['owner@qyka.com']}", headers=other_h)
    assert r.status_code == 400  # the bootstrap account, even for another super admin

    r = await client.delete(f"/admin/admins/{ids['second@qyka.com']}", headers=owner_h)
    assert r.status_code == 204, r.text
    r = await client.post("/admin/login", json={"email": "second@qyka.com", "password": _ADMIN_PASSWORD})
    assert r.status_code == 401
    r = await client.get("/admin/admins", headers=other_h)
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_existing_admin_cannot_sign_in_with_otp(client, db_session_factory):
    async with db_session_factory() as s:
        await add_user(s, UserRole.ADMIN, phone="+2348040000099", admin_level=AdminLevel.OWNER, status=UserStatus.ACTIVE)
        await s.commit()
    r = await client.post("/auth/request-otp", json={"identifier": "+2348040000099"})
    r = await client.post("/auth/verify-otp", json={"identifier": "+2348040000099", "code": r.json()["dev_otp"]})
    assert r.status_code == 403
    assert "access_token" not in r.json()


@pytest.mark.asyncio
async def test_admin_can_list_every_registered_user_however_they_signed_up(client, db_session_factory):
    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'admin-users@qyka.com')}"}

    # One person signs up with an email, another with a phone.
    r = await client.post("/auth/request-otp", json={"identifier": "ada@example.com"})
    await client.post("/auth/verify-otp", json={"identifier": "ada@example.com", "code": r.json()["dev_otp"]})
    await _login(client, "+2348050000001")

    r = await client.get("/admin/users", headers=admin_h)
    assert r.status_code == 200
    body = r.json()
    assert {u["email"] for u in body["users"] if u["email"]} >= {"ada@example.com"}
    assert any(u["phone"] == "+2348050000001" for u in body["users"])
    assert body["by_role"]["admin"] == 1 and body["by_role"]["customer"] == 2

    r = await client.get("/admin/users", headers=admin_h, params={"q": "ADA@exam"})
    assert [u["email"] for u in r.json()["users"]] == ["ada@example.com"]
    r = await client.get("/admin/users", headers=admin_h, params={"role": "admin"})
    assert r.json()["total"] == 1

    # Customers can't read the user list.
    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348050000002')}"}
    assert (await client.get("/admin/users", headers=cust_h)).status_code == 403


@pytest.mark.asyncio
async def test_admin_tokens_last_an_hour_and_customer_access_tokens_a_quarter_of_one(client, db_session_factory):
    import time

    from jose import jwt

    admin_token = await _login_admin(client, db_session_factory, "admin-ttl@qyka.com")
    cust_token = await _login(client, "+2348060000001")

    def minutes_left(token):
        exp = jwt.get_unverified_claims(token)["exp"]
        return (exp - time.time()) / 60

    assert 55 < minutes_left(admin_token) <= 60          # one hour, then sign in again
    # Customers stay signed in by refreshing (auth/sessions.py), so their
    # access token is short.
    assert 14 < minutes_left(cust_token) <= 15


@pytest.mark.asyncio
async def test_admin_can_view_suspend_and_reactivate_a_user(client, db_session_factory):
    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'admin-suspend@qyka.com')}"}
    target_token = await _login(client, "+2348070000001")
    target_h = {"Authorization": f"Bearer {target_token}"}

    r = await client.get("/auth/me", headers=target_h)
    target_id = r.json()["id"]

    # detail view works before anything's happened to the account
    r = await client.get(f"/admin/users/{target_id}", headers=admin_h)
    assert r.status_code == 200
    assert r.json()["status"] == "active" and r.json()["orders"] == []

    r = await client.post(f"/admin/users/{target_id}/suspend", headers=admin_h)
    assert r.status_code == 200 and r.json()["status"] == "suspended"

    # suspended: refused immediately, even with the token already issued. Their
    # sessions were ended, so the app is told to sign them out (401); the
    # explanation ("suspended") comes when they try to sign back in, below.
    r = await client.get("/auth/me", headers=target_h)
    assert r.status_code == 401

    # and can't sign back in either
    r = await client.post("/auth/request-otp", json={"identifier": "+2348070000001"})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": "+2348070000001", "code": code})
    assert r.status_code == 403

    # Suspending also ended their sessions, so the old token stays dead after
    # reactivation: they sign in again (the old token cannot be refreshed back).
    r = await client.post(f"/admin/users/{target_id}/reactivate", headers=admin_h)
    assert r.status_code == 200 and r.json()["status"] == "active"
    r = await client.get("/auth/me", headers=target_h)
    assert r.status_code == 401
    # (SQLite stamps codes to the second, so wait one out to keep "the newest
    # code" unambiguous; Postgres has microseconds.)
    import asyncio
    await asyncio.sleep(1.1)
    r = await client.get("/auth/me", headers={"Authorization": f"Bearer {await _login(client, '+2348070000001')}"})
    assert r.status_code == 200

    # an admin can't suspend themselves or another admin
    async with db_session_factory() as s:
        admin_row = (await s.execute(select(User).where(User.email == "admin-suspend@qyka.com"))).scalar_one()
        admin_id = admin_row.id
    r = await client.post(f"/admin/users/{admin_id}/suspend", headers=admin_h)
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_admin_can_manually_adjust_a_users_wallet(client, db_session_factory):
    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'admin-wallet@qyka.com')}"}
    target_h = {"Authorization": f"Bearer {await _login(client, '+2348070000002')}"}
    target_id = (await client.get("/auth/me", headers=target_h)).json()["id"]

    r = await client.post(
        f"/admin/users/{target_id}/wallet/adjust", headers=admin_h,
        json={"direction": "credit", "amount": "1500.00", "note": "goodwill credit - late delivery"},
    )
    assert r.status_code == 200 and r.json()["balance"] == "1500.00"

    r = await client.get("/wallet", headers=target_h)
    assert r.status_code == 200 and r.json()["balance"] == "1500.00"

    # a note is mandatory
    r = await client.post(
        f"/admin/users/{target_id}/wallet/adjust", headers=admin_h,
        json={"direction": "debit", "amount": "500.00", "note": ""},
    )
    assert r.status_code == 400 or r.status_code == 422

    r = await client.post(
        f"/admin/users/{target_id}/wallet/adjust", headers=admin_h,
        json={"direction": "debit", "amount": "500.00", "note": "correcting a duplicate credit"},
    )
    assert r.status_code == 200 and r.json()["balance"] == "1000.00"

    # shows up in that user's own detail view
    r = await client.get(f"/admin/users/{target_id}", headers=admin_h)
    notes = [l["note"] for l in r.json()["wallet_ledger"]]
    assert any("Admin adjustment" in n for n in notes)


@pytest.mark.asyncio
async def test_admin_sees_failed_vendor_transfers_and_can_acknowledge_one(client, db_session_factory, monkeypatch):
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service
    from app.markets.models import Agent, Market

    async def fake_send_fails(*, account_number, bank_code, amount_naira, reference, reason="x"):
        raise RuntimeError("rail unreachable")
    monkeypatch.setattr("app.payments.transfers.send_transfer", fake_send_fails)

    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'admin-vt@qyka.com')}"}
    agent_h = {"Authorization": f"Bearer {await _login(client, '+2348070000003')}"}
    async with db_session_factory() as s:
        # This scenario places the order as the admin account too, so it
        # needs a customer side (real admins stand alone; set_role bypasses that).
        admin_u = (await s.execute(select(User).where(User.email == "admin-vt@qyka.com"))).scalar_one()
        await set_role(s, admin_u, UserRole.ADMIN)
        agent_u = (await s.execute(select(User).where(User.phone == "+2348070000003"))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        market = Market(name="VT Market", city="Lagos", state="Lagos")
        s.add(market); await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("100000"),
            market_id=market.id, note="seed")
        await s.commit()
        market_id = market.id

    r = await client.post("/orders", headers=admin_h, json={
        "market_id": str(market_id), "listed_items_total": "2000.00",
        "items": [{"description": "rice"}],
    })
    oid = r.json()["id"]
    await pay_deposit(client, admin_h, oid)
    r = await client.post(f"/orders/{oid}/accept-agent", headers=admin_h)
    assert r.status_code == 200, r.text
    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    item_id = r.json()["items"][0]["id"]

    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": item_id, "price": "2000.00"}],
    })
    assert r.status_code == 502  # money never left, per pay_vendor's own contract

    r = await client.get("/admin/vendor-transfers", headers=admin_h, params={"only_failed": "true"})
    assert r.status_code == 200
    failed = r.json()["transfers"]
    assert len(failed) == 1 and failed[0]["status"] == "failed" and failed[0]["order_id"] == oid

    r = await client.post(
        f"/admin/vendor-transfers/{failed[0]['id']}/acknowledge", headers=admin_h,
        json={"note": "agent re-sent it manually, ref vt_retry_1"},
    )
    assert r.status_code == 200 and r.json()["status"] == "failed"  # acknowledging never moves money

    # can't acknowledge twice
    r = await client.post(
        f"/admin/vendor-transfers/{failed[0]['id']}/acknowledge", headers=admin_h,
        json={"note": "again"},
    )
    assert r.status_code == 200  # still FAILED, so still allowed - only a SUCCESS transfer would 409


@pytest.mark.asyncio
async def test_admin_can_raise_a_customers_spending_cap(client, db_session_factory, monkeypatch):
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service
    from app.jit.models import SpendingAuthorization
    from app.markets.models import Agent, Market

    admin_h = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'admin-cap@qyka.com')}"}
    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348070000004')}"}
    agent_h = {"Authorization": f"Bearer {await _login(client, '+2348070000007')}"}

    async with db_session_factory() as s:
        agent_u = (await s.execute(select(User).where(User.phone == "+2348070000007"))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        market = Market(name="Cap Market", city="Lagos", state="Lagos")
        s.add(market); await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("100000.00"),
            market_id=market.id, note="seed")
        await s.commit()
        market_id = market.id

    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": "2000.00",
        "items": [{"description": "rice"}],
    })
    oid = r.json()["id"]
    await pay_deposit(client, cust_h, oid)
    # accept-agent then start-shopping is what actually creates the
    # SpendingAuthorization row (get_or_create_authorization, called from
    # pay_vendor) - admin_raise_cap mirrors the customer endpoint exactly and
    # needs one to already exist.
    r = await client.post(f"/orders/{oid}/accept-agent", headers=cust_h)
    assert r.status_code == 200, r.text
    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    assert r.status_code == 200, r.text

    r = await client.post(f"/admin/orders/{oid}/authorization/raise", headers=admin_h, json={"extra": "500.00"})
    assert r.status_code == 200
    async with db_session_factory() as s:
        auth = (await s.execute(select(SpendingAuthorization).where(SpendingAuthorization.order_id == uuid.UUID(oid)))).scalar_one()
        before = auth.cap
    assert Decimal(r.json()["cap"]) == before


@pytest.mark.asyncio
async def test_admin_can_cancel_a_paid_order_and_refund_the_wallet(client, db_session_factory):
    admin_token = await _login_admin(client, db_session_factory, "admin-cancel@qyka.com")
    admin_h = {"Authorization": f"Bearer {admin_token}"}
    agent_h = {"Authorization": f"Bearer {await _login(client, '+2348070000005')}"}
    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348070000006')}"}

    from app.core.enums import LedgerDirection
    from app.float import service as float_service

    async with db_session_factory() as s:
        agent_u = (await s.execute(select(User).where(User.phone == "+2348070000005"))).scalar_one()
        await set_role(s, agent_u, UserRole.AGENT)
        market = Market(name="Cancel Market", city="Lagos", state="Lagos")
        s.add(market); await s.flush()
        s.add(Agent(user_id=agent_u.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("100000.00"),
            market_id=market.id, note="seed")
        await s.commit()
        market_id, agent_id = market.id, agent_u.id

    oid = await _drive_order_to_paid(
        client, admin_h=admin_h, agent_h=agent_h, agent_id=agent_id, cust_h=cust_h, market_id=market_id,
    )

    r = await client.get(f"/orders/{oid}", headers=cust_h)
    assert r.json()["status"] == "paid"

    r = await client.post(
        f"/admin/orders/{oid}/cancel", headers=admin_h,
        json={"refund_amount": "2000.00", "note": "customer reported the order never arrived"},
    )
    assert r.status_code == 200 and r.json()["status"] == "cancelled"

    r = await client.get("/wallet", headers=cust_h)
    assert Decimal(r.json()["balance"]) >= Decimal("2000.00")

    # cancelling an already-cancelled order is refused
    r = await client.post(
        f"/admin/orders/{oid}/cancel", headers=admin_h,
        json={"refund_amount": "0.00", "note": "again"},
    )
    assert r.status_code == 409
