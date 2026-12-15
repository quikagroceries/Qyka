"""Item-level vendor preference + agent-driven stall registration.

Stalls (jit.models.Seller) are created as a byproduct of an agent actually
finding one while shopping - there is no admin authorship path. A customer's
preferred_stall_id on an order item is a hint the agent tries to honor, not a
binding order: when the pinned stall can't fulfil it, that routes through the
exact same unavailable-item flow as any other missing item (see
test_item_overage.py / test_nonpayment_and_flows.py for that flow's own
coverage - this file only checks the wording differs when a stall was pinned).
"""

from decimal import Decimal

import pytest
from sqlalchemy import select
from tests.conftest import pay_deposit

PHONE_CUST = "+2348040000001"
PHONE_AGENT = "+2348040000002"
# What an agent sends with every new stall: where their phone is (checked against the market: see
# markets/perimeter.py) and the owner's payout account (the only one it can ever be paid to).
# And a live photo of the stall, just taken (a fresh one each time).
def here() -> dict:
    return {"latitude": 6.4550, "longitude": 3.3841, "accuracy_m": 10, "account_number": "9012345678",
            "bank_code": "999992", "photo_ref": stall_photo(), "phone": "08031234567"}


from tests.conftest import set_role, stall_photo


async def _login(client, phone, role=None):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    body = {"identifier": phone, "code": code}
    if role:
        body["role"] = role
    r = await client.post("/auth/verify-otp", json=body)
    return r.json()["access_token"]


async def _setup(client, db_session_factory):
    from app.auth.models import User
    from app.core.enums import LedgerDirection, UserRole
    from app.float import service as float_service
    from app.markets.models import Agent, Market

    cust_token = await _login(client, PHONE_CUST)
    agent_token = await _login(client, PHONE_AGENT)
    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE_AGENT))).scalar_one()
        await set_role(s, agent, UserRole.AGENT)
        market = Market(name="M", city="PH", state="Rivers")
        s.add(market); await s.flush()
        s.add(Agent(user_id=agent.id, assigned_market_id=market.id, is_available=True))
        await float_service.record_movement(
            s, direction=LedgerDirection.CREDIT, amount=Decimal("200000"), market_id=market.id, note="seed")
        await s.commit()
        return (
            {"Authorization": f"Bearer {cust_token}"},
            {"Authorization": f"Bearer {agent_token}"},
            agent.id, market.id,
        )


@pytest.mark.asyncio
async def test_agent_registers_a_stall_and_it_waits_for_the_hub(client, db_session_factory):
    """A new stall keeps its owner's payout account (named by the bank) and starts pending: agents see it
    waiting, customers don't see it, and it can't be paid until the Hub shopkeeper confirms it."""
    _cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=agent_h,
        json={"name": "Mama Chidinma", "stall_description": "Fresh peppers, row 3", **here()},
    )
    assert r.status_code == 201, r.text
    stall = r.json()
    assert stall["name"] == "Mama Chidinma"
    assert stall["market_id"] == str(market_id)
    assert stall["status"] == "pending"
    assert stall["account_last4"] == "5678" and stall["account_name"]
    assert "account_number" not in stall

    # Agents see where it stands; the public list (customers) only has confirmed stalls.
    r = await client.get(f"/markets/{market_id}/stalls", headers=agent_h)
    assert r.status_code == 200, r.text
    assert [v["status"] for v in r.json() if v["id"] == stall["id"]] == ["pending"]
    r = await client.get(f"/markets/{market_id}/vendors")
    assert all(v["id"] != stall["id"] for v in r.json())
    assert all("account_number" not in v and "account_name" not in v for v in r.json())


@pytest.mark.asyncio
async def test_a_stall_needs_an_account_the_bank_recognises(client, db_session_factory, monkeypatch):
    from app.payments import transfers

    async def fake_resolve(*, account_number, bank_code):
        return {} if account_number == "0000000000" else {"account_name": "ADA OBI"}

    monkeypatch.setattr(transfers, "resolve_account", fake_resolve)
    _cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    body = {"name": "Ada's stall", **here()}
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={**body, "account_number": "0000000000"})
    assert r.status_code == 400 and "couldn't find that account" in r.text
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={k: v for k, v in body.items() if k != "account_number"})
    assert r.status_code == 422
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["account_name"] == "ADA OBI"


@pytest.mark.asyncio
async def test_agent_stall_needs_the_phones_location_and_keeps_it(client, db_session_factory):
    """Where the agent's phone is as they save the stall is required (it's the evidence the
    stall is really in the market; markets/perimeter.py checks it), and kept on the stall."""
    _cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=agent_h,
        json={"name": "No GPS Stall"},
    )
    assert r.status_code == 422, r.text

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=agent_h,
        json={"name": "Geotagged Stall", **here()},
    )
    assert r.status_code == 201, r.text
    assert r.json()["latitude"] == 6.4550
    assert r.json()["longitude"] == 3.3841


@pytest.mark.asyncio
async def test_customer_cannot_create_a_stall(client, db_session_factory):
    cust_h, _agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=cust_h,
        json={"name": "Rogue Stall", **here()},
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_admin_cannot_create_a_stall(client, db_session_factory):
    """Authorship is agent-only - admin gets read/merge, not creation."""
    _cust_h, _agent_h, _agent_id, market_id = await _setup(client, db_session_factory)
    admin_token = await _login(client, "+2348040000099", role="admin")
    admin_h = {"Authorization": f"Bearer {admin_token}"}

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=admin_h,
        json={"name": "Admin-curated Stall", **here()},
    )
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_stall_creation_requires_a_real_market(client, db_session_factory):
    _cust_h, agent_h, _agent_id, _market_id = await _setup(client, db_session_factory)
    import uuid
    r = await client.post(
        f"/markets/{uuid.uuid4()}/vendors", headers=agent_h,
        json={"name": "Ghost Stall", **here()},
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_order_item_carries_preferred_stall_id(client, db_session_factory):
    cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=agent_h,
        json={"name": "Mama Chidinma", "stall_description": "Peppers", **here()},
    )
    stall_id = r.json()["id"]

    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id),
        "listed_items_total": "0.00",
        "items": [
            {"description": "pepper", "listed_price": "1000.00", "preferred_stall_id": stall_id},
            {"description": "rice", "listed_price": "2000.00"},
        ],
    })
    assert r.status_code == 201, r.text
    items = {it["description"]: it for it in r.json()["items"]}
    assert items["pepper"]["preferred_stall_id"] == stall_id
    assert items["rice"]["preferred_stall_id"] is None


@pytest.mark.asyncio
async def test_pinned_vendor_unavailable_reuses_the_same_exception_flow(client, db_session_factory):
    """No separate 'vendor unavailable' mechanism - it's the exact same
    flag/decide pair as any other missing item, just with different wording
    in the customer notification."""
    cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)

    r = await client.post(
        f"/markets/{market_id}/vendors", headers=agent_h,
        json={"name": "Mama Chidinma", **here()},
    )
    stall_id = r.json()["id"]

    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": "0.00",
        "items": [
            {"description": "pepper", "listed_price": "1000.00", "preferred_stall_id": stall_id},
            {"description": "rice", "listed_price": "2000.00"},
        ],
    })
    oid = r.json()["id"]
    await pay_deposit(client, cust_h, oid)
    items = {it["description"]: it["id"] for it in r.json()["items"]}
    await client.post(f"/orders/{oid}/accept-agent", headers=cust_h)
    await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)

    # Pinned item: flag unavailable through the ordinary endpoint.
    r = await client.post(f"/orders/{oid}/items/{items['pepper']}/unavailable", headers=agent_h)
    assert r.status_code == 200, r.text
    assert r.json()["availability"] == "unavailable"

    # Unpinned item: same endpoint, no special-casing needed.
    r = await client.post(f"/orders/{oid}/items/{items['rice']}/unavailable", headers=agent_h)
    assert r.status_code == 200, r.text
    assert r.json()["availability"] == "unavailable"

    r = await client.get("/notifications", headers=cust_h)
    messages = {n["message"] for n in r.json() if n["kind"] == "item_unavailable"}
    assert any("preferred stall" in m for m in messages), messages
    assert any("isn't available here" in m for m in messages), messages

    # Customer decides through the SAME decide endpoint either way.
    r = await client.post(f"/orders/{oid}/items/{items['pepper']}/decide",
                           headers=cust_h, json={"decision": "buy_elsewhere"})
    assert r.status_code == 200, r.text
    assert r.json()["availability"] == "buy_elsewhere"


@pytest.mark.asyncio
async def test_a_stall_needs_its_own_photo_taken_just_now(client, db_session_factory):
    _cust_h, agent_h, _agent_id, market_id = await _setup(client, db_session_factory)
    url = f"/markets/{market_id}/vendors"

    # No photo, or one from outside our storage: refused.
    body = {k: v for k, v in here().items() if k != "photo_ref"}
    assert (await client.post(url, headers=agent_h, json={"name": "A", **body})).status_code == 422
    r = await client.post(url, headers=agent_h, json={"name": "A", **body, "photo_ref": "https://example.com/stall.jpg"})
    assert r.status_code == 422

    # An old photo (uploaded an hour ago): refused.
    r = await client.post(url, headers=agent_h, json={"name": "A", **body, "photo_ref": stall_photo(age_s=3600)})
    assert r.status_code == 422 and "new photo" in r.text

    # A fresh one: kept with the stall. The same photo again for another stall: refused.
    photo = stall_photo()
    r = await client.post(url, headers=agent_h, json={"name": "A", **body, "photo_ref": photo})
    assert r.status_code == 201, r.text
    assert r.json()["photo_ref"] == photo
    r = await client.post(url, headers=agent_h, json={"name": "B", **body, "photo_ref": photo})
    assert r.status_code == 422 and "already used" in r.text


@pytest.mark.asyncio
async def test_a_faked_location_is_refused_logged_and_admins_are_told(client, db_session_factory):
    from app.activity.models import ActivityEvent
    from app.auth.models import User
    from app.core.enums import UserRole
    from app.jit.models import Seller
    from app.notifications.models import Notification
    from tests.conftest import add_user

    _cust_h, agent_h, agent_id, market_id = await _setup(client, db_session_factory)
    async with db_session_factory() as s:
        admin = await add_user(s, UserRole.ADMIN, customer=False, email="ops@qyka.test")
        await s.commit()
        admin_id = admin.id

    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h,
                          json={"name": "Friend's shop", **here(), "location_mocked": True})
    assert r.status_code == 422 and "faked" in r.text

    async with db_session_factory() as s:
        assert (await s.execute(select(Seller).where(Seller.name == "Friend's shop"))).first() is None
        event = (await s.execute(select(ActivityEvent).where(ActivityEvent.kind == "stall.faked_location"))).scalar_one()
        assert event.agent_id == agent_id
        note = (await s.execute(select(Notification).where(Notification.user_id == admin_id))).scalar_one()
        assert note.kind == "stall_alert" and "Faked location" in note.message
