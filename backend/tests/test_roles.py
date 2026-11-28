"""Role grants: who may act in which role (core/roles.py), how a refusal
explains itself, suspension taking effect at once, and the migration backfill."""

import uuid

import pytest
import sqlalchemy as sa
from fastapi import HTTPException
from jose import jwt
from sqlalchemy import select

from app.agent_applications.models import AgentApplication
from app.auth.models import RoleGrant, User
from app.core import roles
from app.core.config import settings
from app.core.enums import (
    ApplicationKind, ApplicationStatus, GrantStatus, UserRole, UserStatus,
)
from app.core.role_backfill import backfill_grants, restore_old_roles
from app.markets.models import Agent, Market
from app.orders.assignment import find_available_agent
from tests.conftest import add_user, set_role

PHONE = "+2348011110001"


async def _sign_in(client, phone):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _h(token):
    return {"Authorization": f"Bearer {token}"}


async def _user(db_session_factory, phone):
    async with db_session_factory() as s:
        return (await s.execute(select(User).where(User.phone == phone))).scalar_one()


async def _market(db_session_factory):
    async with db_session_factory() as s:
        m = Market(name=f"M{uuid.uuid4().hex[:6]}", city="Lagos", state="Lagos")
        s.add(m)
        await s.commit()
        return m.id


async def _make_agent(client, db_session_factory, phone=PHONE, market_id=None):
    """Sign in, then make them a real agent: grant plus profile row."""
    token = await _sign_in(client, phone)
    market_id = market_id or await _market(db_session_factory)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == phone))).scalar_one()
        await roles.grant(s, user=u, role=UserRole.AGENT)
        s.add(Agent(user_id=u.id, assigned_market_id=market_id, is_available=True))
        await s.commit()
    return token, market_id


# --- a new account -------------------------------------------------------------


@pytest.mark.asyncio
async def test_new_account_is_a_customer_with_exactly_one_grant(client):
    token = await _sign_in(client, PHONE)
    me = (await client.get("/auth/me", headers=_h(token))).json()
    assert me["role"] == "customer" and me["active_role"] == "customer"
    assert me["roles"] == [{"role": "customer", "status": "active"}]
    assert me["has_customer_side"] is True
    assert me["applications"] == []


@pytest.mark.asyncio
async def test_the_token_proves_who_not_what(client):
    token = await _sign_in(client, PHONE)
    claims = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    # Who (sub) and which session (sid) - and nothing about roles to go stale.
    assert set(claims) == {"sub", "sid", "typ", "jti", "iat", "exp"}
    assert not any("role" in k for k in claims)


@pytest.mark.asyncio
async def test_a_requested_role_is_ignored_in_production(client, db_session_factory, monkeypatch):
    """Self-assigning a role is a dev/test shortcut only; in production the
    same request makes a plain customer."""
    from app.auth.models import OtpCode

    monkeypatch.setattr(settings, "environment", "production")
    await client.post("/auth/request-otp", json={"identifier": PHONE})
    async with db_session_factory() as s:  # production sends the code by SMS; read it back
        code = (await s.execute(select(OtpCode).where(OtpCode.identifier == PHONE))).scalars().first().code
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE, "code": code, "role": "agent"})
    assert r.status_code == 200, r.text
    me = (await client.get("/auth/me", headers=_h(r.json()["access_token"]))).json()
    assert me["active_role"] == "customer"
    assert [g["role"] for g in me["roles"]] == ["customer"]


@pytest.mark.asyncio
async def test_in_development_a_requested_role_adds_a_real_grant(client):
    r = await client.post("/auth/request-otp", json={"identifier": PHONE})
    r = await client.post(
        "/auth/verify-otp", json={"identifier": PHONE, "code": r.json()["dev_otp"], "role": "agent"}
    )
    me = (await client.get("/auth/me", headers=_h(r.json()["access_token"]))).json()
    assert me["active_role"] == "agent"
    assert {g["role"] for g in me["roles"]} == {"customer", "agent"}


# --- why a refusal says what it says ------------------------------------------------


@pytest.mark.asyncio
async def test_a_customer_is_refused_agent_endpoints_with_a_plain_reason(client):
    token = await _sign_in(client, PHONE)
    r = await client.get("/agent/summary", headers=_h(token))
    assert r.status_code == 403
    assert r.json()["detail"] == "Insufficient permissions"
    assert r.headers["X-Qyka-Reason"] == "forbidden"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "app_status, reason, words",
    [
        (ApplicationStatus.PENDING, "application_pending", "still being reviewed"),
        (ApplicationStatus.DRAFT, "registration_incomplete", "Finish your registration"),
        (ApplicationStatus.CHANGES_REQUESTED, "registration_incomplete", "Finish your registration"),
    ],
)
async def test_an_applicant_without_approval_is_told_where_they_stand(
    client, db_session_factory, app_status, reason, words
):
    token = await _sign_in(client, PHONE)
    u = await _user(db_session_factory, PHONE)
    async with db_session_factory() as s:
        s.add(AgentApplication(kind=ApplicationKind.AGENT, user_id=u.id, status=app_status))
        await s.commit()
    r = await client.get("/agent/summary", headers=_h(token))
    assert r.status_code == 403
    assert words in r.json()["detail"]
    assert r.headers["X-Qyka-Reason"] == reason


@pytest.mark.asyncio
async def test_a_rejected_application_gives_no_special_treatment(client, db_session_factory):
    token = await _sign_in(client, PHONE)
    u = await _user(db_session_factory, PHONE)
    async with db_session_factory() as s:
        s.add(AgentApplication(kind=ApplicationKind.AGENT, user_id=u.id, status=ApplicationStatus.REJECTED))
        await s.commit()
    r = await client.get("/agent/summary", headers=_h(token))
    assert r.status_code == 403 and r.headers["X-Qyka-Reason"] == "forbidden"


@pytest.mark.asyncio
async def test_an_active_agent_is_let_in(client, db_session_factory):
    token, _ = await _make_agent(client, db_session_factory)
    r = await client.get("/agent/summary", headers=_h(token))
    assert r.status_code == 200, r.text


# --- suspension -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_suspending_a_role_cuts_off_the_token_they_already_hold(client, db_session_factory):
    token, _ = await _make_agent(client, db_session_factory)
    assert (await client.get("/agent/summary", headers=_h(token))).status_code == 200

    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        await roles.suspend(s, user=agent, role=UserRole.AGENT, by=admin, reason="Complaint under review")
        await s.commit()

    r = await client.get("/agent/summary", headers=_h(token))  # same token, next request
    assert r.status_code == 403
    assert r.json()["detail"] == "Your agent account is paused. Contact support."
    assert r.headers["X-Qyka-Reason"] == "role_suspended"
    # They can still use the rest of Qyka as a customer.
    me = (await client.get("/auth/me", headers=_h(token))).json()
    assert me["active_role"] == "customer"
    assert {"role": "agent", "status": "suspended"} in me["roles"]


@pytest.mark.asyncio
async def test_a_suspended_agent_is_never_handed_an_order(client, db_session_factory):
    _, market_id = await _make_agent(client, db_session_factory)
    async with db_session_factory() as s:
        assert await find_available_agent(s, market_id) is not None
        agent = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        await roles.suspend(s, user=agent, role=UserRole.AGENT, by=admin, reason="Paused for review")
        await s.commit()
    async with db_session_factory() as s:
        assert await find_available_agent(s, market_id) is None


@pytest.mark.asyncio
async def test_matching_follows_the_grant_even_if_the_profile_still_says_available(client, db_session_factory):
    """Belt and braces: flip only the grant, leave Agent.is_available/on_duty alone."""
    _, market_id = await _make_agent(client, db_session_factory)
    async with db_session_factory() as s:
        g = (await s.execute(select(RoleGrant).where(RoleGrant.role == UserRole.AGENT))).scalar_one()
        g.status = GrantStatus.SUSPENDED
        await s.commit()
    async with db_session_factory() as s:
        assert await find_available_agent(s, market_id) is None


@pytest.mark.asyncio
async def test_reactivating_restores_the_role_and_the_profile(client, db_session_factory):
    token, market_id = await _make_agent(client, db_session_factory)
    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        await roles.suspend(s, user=agent, role=UserRole.AGENT, by=admin, reason="Paused for review")
        await roles.reactivate(s, user=agent, role=UserRole.AGENT, by=admin)
        await s.commit()
    assert (await client.get("/agent/summary", headers=_h(token))).status_code == 200
    async with db_session_factory() as s:
        assert await find_available_agent(s, market_id) is not None


@pytest.mark.asyncio
async def test_suspending_needs_a_reason_and_an_existing_role(client, db_session_factory):
    await _sign_in(client, PHONE)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        with pytest.raises(HTTPException) as e:
            await roles.suspend(s, user=u, role=UserRole.AGENT, by=admin, reason="x")
        assert e.value.status_code == 422
        with pytest.raises(HTTPException) as e:
            await roles.suspend(s, user=u, role=UserRole.AGENT, by=admin, reason="Not an agent at all")
        assert e.value.status_code == 404


@pytest.mark.asyncio
async def test_an_admin_pauses_and_restores_a_role_through_the_api(client, db_session_factory):
    from tests.test_admin_ops import _owner

    token, _ = await _make_agent(client, db_session_factory)
    agent = await _user(db_session_factory, PHONE)
    owner = await _owner(client, db_session_factory)
    url = f"/admin/users/{agent.id}/roles/agent"

    assert (await client.post(f"{url}/suspend", headers=_h(token), json={"note": "I can't do this"})).status_code == 403  # not an admin
    assert (await client.post(f"{url}/suspend", headers=owner, json={"note": "x"})).status_code == 422                   # a real reason
    r = await client.post(f"{url}/suspend", headers=owner, json={"note": "Customer complaint under review"})
    assert r.status_code == 200 and r.json()["status"] == "suspended"
    assert (await client.get("/agent/summary", headers=_h(token))).headers["X-Qyka-Reason"] == "role_suspended"
    listed = (await client.get("/admin/users", headers=owner, params={"role": "agent"})).json()["users"]
    assert listed == []                                                       # "agent" filter means an ACTIVE agent grant

    r = await client.post(f"{url}/reactivate", headers=owner)
    assert r.status_code == 200 and r.json()["status"] == "active"
    assert (await client.get("/agent/summary", headers=_h(token))).status_code == 200
    again = await client.post(f"{url}/reactivate", headers=owner)
    assert again.status_code == 409                                           # nothing to reactivate


@pytest.mark.asyncio
async def test_admins_still_see_an_agent_as_an_agent_while_they_shop_as_a_customer(client, db_session_factory):
    """`role` in the admin screens is the job someone holds; which app they have open is `active_role`."""
    from tests.test_admin_ops import _owner

    token, _ = await _make_agent(client, db_session_factory)
    agent = await _user(db_session_factory, PHONE)
    assert (await client.put("/auth/me/active-role", headers=_h(token), json={"role": "customer"})).status_code == 200
    owner = await _owner(client, db_session_factory)

    detail = (await client.get(f"/admin/users/{agent.id}", headers=owner)).json()
    assert detail["role"] == "agent" and detail["active_role"] == "customer"
    row = next(u for u in (await client.get("/admin/users", headers=owner)).json()["users"] if u["id"] == str(agent.id))
    assert row["role"] == "agent" and row["active_role"] == "customer"


# --- the policy: one staff role, admins alone ---------------------------------------------


@pytest.mark.asyncio
async def test_can_grant_policy(client, db_session_factory):
    await _sign_in(client, PHONE)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()

        await roles.grant(s, user=u, role=UserRole.AGENT)            # customer + agent: fine
        for other in (UserRole.RIDER, UserRole.SHOPKEEPER):          # second staff role: refused
            with pytest.raises(HTTPException) as e:
                await roles.grant(s, user=u, role=other)
            assert e.value.status_code == 409 and "already belongs to an agent account" in e.value.detail
        with pytest.raises(HTTPException) as e:                      # admins stand alone
            await roles.grant(s, user=u, role=UserRole.ADMIN)
        assert e.value.status_code == 409

        await roles.revoke(s, user=u, role=UserRole.AGENT)           # ending a role frees the slot
        await roles.grant(s, user=u, role=UserRole.RIDER)
        assert await roles.staff_role(s, u) is UserRole.RIDER


@pytest.mark.asyncio
async def test_a_suspended_staff_role_still_blocks_taking_another(client, db_session_factory):
    await _sign_in(client, PHONE)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        await roles.grant(s, user=u, role=UserRole.AGENT)
        await roles.suspend(s, user=u, role=UserRole.AGENT, by=admin, reason="Paused for review")
        with pytest.raises(HTTPException):
            await roles.grant(s, user=u, role=UserRole.RIDER)   # can't dodge a suspension by switching


@pytest.mark.asyncio
async def test_an_admin_cannot_take_other_roles(client, db_session_factory):
    async with db_session_factory() as s:
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="a@qyka.com")
        with pytest.raises(HTTPException) as e:
            await roles.grant(s, user=admin, role=UserRole.CUSTOMER)
        assert e.value.status_code == 409


@pytest.mark.asyncio
async def test_granting_twice_is_one_row(client, db_session_factory):
    await _sign_in(client, PHONE)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        await roles.grant(s, user=u, role=UserRole.AGENT)
        await roles.grant(s, user=u, role=UserRole.AGENT)
        await s.commit()
        rows = (await s.execute(select(RoleGrant).where(RoleGrant.user_id == u.id, RoleGrant.role == UserRole.AGENT))).scalars().all()
        assert len(rows) == 1


# --- switching the open app -----------------------------------------------------------------


@pytest.mark.asyncio
async def test_active_role_needs_a_grant_for_that_role(client):
    token = await _sign_in(client, PHONE)
    r = await client.put("/auth/me/active-role", headers=_h(token), json={"role": "agent"})
    assert r.status_code == 403 and "aren't an agent" in r.json()["detail"]
    r = await client.put("/auth/me/active-role", headers=_h(token), json={"role": "admin"})
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_an_agent_switches_between_their_views(client, db_session_factory):
    token, _ = await _make_agent(client, db_session_factory)
    r = await client.put("/auth/me/active-role", headers=_h(token), json={"role": "customer"})
    assert r.status_code == 200 and r.json()["active_role"] == "customer"
    async with db_session_factory() as s:
        assert (await s.execute(select(Agent))).scalar_one().on_duty is False
    r = await client.put("/auth/me/active-role", headers=_h(token), json={"role": "agent"})
    assert r.json()["active_role"] == "agent"
    async with db_session_factory() as s:
        assert (await s.execute(select(Agent))).scalar_one().on_duty is True


@pytest.mark.asyncio
async def test_an_agent_only_account_has_no_customer_view_to_switch_to(client, db_session_factory):
    token, _ = await _make_agent(client, db_session_factory)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        await roles.revoke(s, user=u, role=UserRole.CUSTOMER)
        u.active_role = UserRole.AGENT
        await s.commit()
    r = await client.put("/auth/me/active-role", headers=_h(token), json={"role": "customer"})
    assert r.status_code == 403 and "Register as a customer" in r.json()["detail"]
    # ...and registering gives them one without changing the app they're in.
    r = await client.post("/auth/me/register-customer", headers=_h(token), json={})
    assert r.status_code == 200 and r.json()["active_role"] == "agent"
    assert {"role": "customer", "status": "active"} in r.json()["roles"]


# --- the sign-in token vs admins --------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_customer_account_is_not_an_admin_just_because_a_token_says_so(client, db_session_factory):
    """An admin's token is the same shape as anyone's; only the grant decides."""
    token = await _sign_in(client, PHONE)
    r = await client.get("/admin/users", headers=_h(token))
    assert r.status_code == 403


# --- migration backfill ---------------------------------------------------------------------------


def _legacy_db():
    """A SQLite database shaped like the pre-grants schema, for the backfill."""
    engine = sa.create_engine("sqlite://")
    with engine.begin() as c:
        c.execute(sa.text("CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT, has_customer_side BOOLEAN)"))
        c.execute(sa.text("CREATE TABLE agents (user_id TEXT, on_duty BOOLEAN)"))
        c.execute(sa.text("CREATE TABLE riders (user_id TEXT, status TEXT)"))
        c.execute(sa.text("CREATE TABLE hubs (user_id TEXT, is_active BOOLEAN)"))
        c.execute(sa.text("CREATE TABLE role_grants (id TEXT, user_id TEXT, role TEXT, status TEXT)"))
    return engine


def test_backfill_turns_the_old_single_role_into_grants():
    engine = _legacy_db()
    names = ["customer", "agent_on", "agent_off", "agent_only", "rider_ok", "rider_susp", "keeper", "admin", "orphan_agent"]
    ids = {n: uuid.uuid4() for n in names}          # real UUIDs, as in production
    name_of = {v.hex: k for k, v in ids.items()}    # SQLite stores them as hex
    with engine.begin() as c:
        for n, role, cs in [
            ("customer", "CUSTOMER", 1), ("agent_on", "AGENT", 1), ("agent_off", "AGENT", 1),
            ("agent_only", "AGENT", 0), ("rider_ok", "RIDER", 0), ("rider_susp", "RIDER", 0),
            ("keeper", "SHOPKEEPER", 0), ("admin", "ADMIN", 0), ("orphan_agent", "AGENT", 1),
        ]:
            c.execute(sa.text("INSERT INTO users VALUES (:i, :r, :c)"), {"i": ids[n].hex, "r": role, "c": cs})
        for n, duty in (("agent_on", 1), ("agent_off", 0), ("agent_only", 1)):
            c.execute(sa.text("INSERT INTO agents VALUES (:i, :d)"), {"i": ids[n].hex, "d": duty})
        for n, st in (("rider_ok", "ACTIVE"), ("rider_susp", "SUSPENDED")):
            c.execute(sa.text("INSERT INTO riders VALUES (:i, :s)"), {"i": ids[n].hex, "s": st})
        c.execute(sa.text("INSERT INTO hubs VALUES (:i, 1)"), {"i": ids["keeper"].hex})

        report = backfill_grants(c)

        grants: dict = {}
        for r in c.execute(sa.text("SELECT user_id, role, status FROM role_grants")):
            grants.setdefault(name_of[r.user_id], set()).add((r.role, r.status))
        assert grants["customer"] == {("CUSTOMER", "ACTIVE")}
        assert grants["agent_on"] == {("CUSTOMER", "ACTIVE"), ("AGENT", "ACTIVE")}
        assert grants["agent_only"] == {("AGENT", "ACTIVE")}                 # no customer side
        assert grants["rider_susp"] == {("RIDER", "SUSPENDED")}
        assert grants["rider_ok"] == {("RIDER", "ACTIVE")}
        assert grants["keeper"] == {("SHOPKEEPER", "ACTIVE")}
        assert grants["admin"] == {("ADMIN", "ACTIVE")}                      # admins stand alone
        # An off-duty agent was viewing the app as a customer; that is now explicit.
        active = {name_of[r.id]: r.role for r in c.execute(sa.text("SELECT id, role FROM users"))}
        assert active["agent_off"] == "CUSTOMER" and active["agent_on"] == "AGENT"
        # A staff role with no profile row is granted anyway, but reported.
        assert len(report["problems"]) == 1 and str(ids["orphan_agent"]) in report["problems"][0]

        restore_old_roles(c)
        back = {name_of[r.id]: (r.role, bool(r.has_customer_side)) for r in c.execute(sa.text("SELECT * FROM users"))}
        assert back["agent_off"] == ("AGENT", True)       # the off-duty agent is an agent again
        assert back["agent_only"] == ("AGENT", False)
        assert back["admin"] == ("ADMIN", False)
        assert back["customer"] == ("CUSTOMER", True)


# --- every staff route is actually guarded ------------------------------------------------------------


def _guards(dependant):
    """Every dependency call under a route, depth first."""
    for d in dependant.dependencies:
        yield d.call
        yield from _guards(d)


def test_every_staff_route_has_a_role_guard():
    from app.main import app

    staff_prefixes = ("/agent/", "/riders/", "/hubs/", "/payouts")
    # Intentionally open to anyone (public reads of what customers browse).
    public = {("GET", "/hubs")}
    unguarded = []
    for route in app.routes:
        path = getattr(route, "path", "")
        if not path.startswith(staff_prefixes) and path != "/hubs":
            continue
        for method in sorted(route.methods or ()):
            if method in ("HEAD", "OPTIONS") or (method, path) in public:
                continue
            guarded = any(
                getattr(call, "roles", None) or getattr(call, "is_admin_guard", False)
                for call in _guards(route.dependant)
            )
            if not guarded:
                unguarded.append(f"{method} {path}")
    assert not unguarded, f"routes with no role guard: {unguarded}"
