"""Force-deleting an account (super admins only): erased when nothing depends
on it, anonymised when orders or money do; refused when it would break things
for someone else."""

import uuid

import pytest
from sqlalchemy import select

from app.admin.audit import AdminAuditLog as AuditEntry
from app.auth.models import AuthSession, User
from app.core.enums import AdminLevel
from app.orders.models import Order
from tests.test_admin import _login_admin
from tests.test_applications_flow import _market, _sign_in

PHONE = "+2348077100001"
REASON = "Duplicate test account, asked by owner"


async def _super(client, db_session_factory):
    return {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'sup@qyka.com', AdminLevel.SUPER)}"}


async def _uid(db_session_factory, phone=PHONE):
    async with db_session_factory() as s:
        return (await s.execute(select(User).where(User.phone == phone))).scalar_one().id


@pytest.mark.asyncio
async def test_an_account_with_no_history_is_erased(client, db_session_factory):
    await _sign_in(client, PHONE)
    uid = await _uid(db_session_factory)
    boss = await _super(client, db_session_factory)

    r = await client.post(f"/admin/users/{uid}/force-delete", headers=boss, json={"confirm": "+2348000000000", "reason": REASON})
    assert r.status_code == 422          # the wrong person typed back
    r = await client.post(f"/admin/users/{uid}/force-delete", headers=boss, json={"confirm": PHONE, "reason": REASON})
    assert r.status_code == 200 and r.json()["result"] == "erased", r.text
    async with db_session_factory() as s:
        assert await s.get(User, uid) is None
        assert (await s.execute(select(AuthSession).where(AuthSession.user_id == uid))).first() is None
        entry = (await s.execute(select(AuditEntry).where(AuditEntry.action == "user.force_delete"))).scalar_one()
        assert entry.detail["reason"] == REASON and entry.detail["result"] == "erased"
    # The number is free again: signing in makes a brand-new account.
    await _sign_in(client, PHONE)
    assert await _uid(db_session_factory) != uid


@pytest.mark.asyncio
async def test_an_account_with_orders_is_anonymised_and_in_progress_blocks_it(client, db_session_factory):
    await _sign_in(client, PHONE)
    uid = await _uid(db_session_factory)
    market = await _market(db_session_factory)
    async with db_session_factory() as s:
        s.add(Order(customer_id=uid, market_id=market, status="paid", delivery_address="12 Allen Avenue"))
        await s.commit()
    boss = await _super(client, db_session_factory)

    r = await client.post(f"/admin/users/{uid}/force-delete", headers=boss, json={"confirm": PHONE, "reason": REASON})
    assert r.status_code == 409 and "in progress" in r.json()["detail"]

    async with db_session_factory() as s:
        for o in (await s.execute(select(Order).where(Order.customer_id == uid))).scalars():
            o.status = "delivered"
        await s.commit()
    r = await client.post(f"/admin/users/{uid}/force-delete", headers=boss, json={"confirm": PHONE, "reason": REASON})
    assert r.status_code == 200 and r.json()["result"] == "anonymised", r.text
    async with db_session_factory() as s:
        u = await s.get(User, uid)
        assert (u.phone, u.email, u.full_name, u.status.value) == (None, None, "Deleted account", "suspended")
        order = (await s.execute(select(Order).where(Order.customer_id == uid))).scalar_one()
        assert order.delivery_address is None      # the order stays, the address doesn't


@pytest.mark.asyncio
async def test_only_super_admins_and_never_yourself(client, db_session_factory):
    await _sign_in(client, PHONE)
    uid = await _uid(db_session_factory)
    owner = {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'own@qyka.com')}"}
    r = await client.post(f"/admin/users/{uid}/force-delete", headers=owner, json={"confirm": PHONE, "reason": REASON})
    assert r.status_code == 403
    boss = await _super(client, db_session_factory)
    me = (await client.get("/auth/me", headers=boss)).json()["id"]
    r = await client.post(f"/admin/users/{me}/force-delete", headers=boss, json={"confirm": "sup@qyka.com", "reason": REASON})
    assert r.status_code == 400
    assert uuid.UUID(me)
