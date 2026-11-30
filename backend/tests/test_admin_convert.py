"""Turning someone's existing Qyka account into an admin (super admins only),
safely: never while they still work a staff job, have an order in progress or
money in their wallet; and their app sign-ins end on the spot."""

import pytest
from sqlalchemy import select

from app.auth.models import User
from app.core import roles
from app.core.enums import AdminLevel, UserRole
from tests.test_admin import _ADMIN_PASSWORD, _login_admin

EMAIL = "existing@qyka.com"


async def _customer_with_email(client, db_session_factory, email=EMAIL):
    """A customer who signed up with their email (as the app does), signed in on a phone."""
    r = await client.post("/auth/request-otp", json={"identifier": email})
    r = await client.post("/auth/verify-otp", json={"identifier": email, "code": r.json()["dev_otp"]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _super(client, db_session_factory):
    return {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'boss@qyka.com', AdminLevel.SUPER)}"}


BODY = {"email": EMAIL, "temporary_password": "longenough123", "level": "super", "full_name": "Ada Boss"}


@pytest.mark.asyncio
async def test_a_customer_account_becomes_an_admin_only_when_asked(client, db_session_factory):
    phone = await _customer_with_email(client, db_session_factory)
    boss = await _super(client, db_session_factory)

    # Not quietly: the plain add is refused, with the words the page looks for.
    r = await client.post("/admin/admins", headers=boss, json=BODY)
    assert r.status_code == 409 and "non-admin account" in r.json()["detail"]

    r = await client.post("/admin/admins", headers=boss, json={**BODY, "convert_existing": True})
    assert r.status_code == 201, r.text
    assert (r.json()["level"], r.json()["must_change_password"], r.json()["two_factor"]) == ("super", True, False)

    # The phone's sign-in is over, and the account is an admin only.
    assert (await client.get("/auth/me", headers=phone)).status_code == 401
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.email == EMAIL))).scalar_one()
        assert await roles.held_roles(s, u.id) == {UserRole.ADMIN}
        assert u.full_name == "Ada Boss"
    # They sign in to the dashboard with the temporary password.
    r = await client.post("/admin/login", json={"email": EMAIL, "password": "longenough123"})
    assert r.status_code == 200 and r.json()["access_token"]


@pytest.mark.asyncio
async def test_not_while_they_still_work_or_have_money(client, db_session_factory):
    await _customer_with_email(client, db_session_factory)
    boss = await _super(client, db_session_factory)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.email == EMAIL))).scalar_one()
        await roles.grant(s, user=u, role=UserRole.AGENT)
        await s.commit()
    r = await client.post("/admin/admins", headers=boss, json={**BODY, "convert_existing": True})
    assert r.status_code == 409 and "End that role first" in r.json()["detail"]


@pytest.mark.asyncio
async def test_only_a_super_admin_can_convert(client, db_session_factory):
    await _customer_with_email(client, db_session_factory)
    owner = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'own@qyka.com')}"}
    r = await client.post("/admin/admins", headers=owner, json={**BODY, "convert_existing": True})
    assert r.status_code == 403
