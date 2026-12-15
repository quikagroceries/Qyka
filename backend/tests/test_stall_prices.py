"""Stall price lists and searching a market for who sells what (stalls/prices.py).

Vendors keep their own prices, signed in with the phone number on their stall; agents and the Hub can keep them for
vendors who don't. Search finds confirmed stalls by their prices and by what agents actually bought there.
"""

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.core.enums import UserRole
from app.jit.models import Seller, StallStatus
from app.markets.models import Agent, Market
from tests.conftest import make_hub, receipt_photo, set_role, stall_for, stall_photo

VENDOR_PHONE = "08031234567"
OTHER_PHONE = "08039999999"
PHONE_AGENT = "+2348040000301"


async def _login(client, phone):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": r.json()["dev_otp"]})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _setup(client, db_session_factory):
    from app.auth.models import User

    agent_h = await _login(client, PHONE_AGENT)
    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE_AGENT))).scalar_one()
        await set_role(s, agent, UserRole.AGENT)
        market, other = Market(name="Balogun", city="Lagos", state="Lagos"), Market(name="Elsewhere", city="Lagos", state="Lagos")
        s.add_all([market, other])
        await s.flush()
        s.add(Agent(user_id=agent.id, assigned_market_id=market.id, is_available=True))
        await s.commit()
        market_id, other_id = market.id, other.id
    return agent_h, market_id, other_id


async def _stall(client, agent_h, market_id, db_session_factory, name, phone=VENDOR_PHONE, confirm=True):
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={
        "name": name, "phone": phone, "latitude": 6.455, "longitude": 3.384, "accuracy_m": 10,
        "account_number": "9012345678", "bank_code": "999992", "photo_ref": stall_photo()})
    assert r.status_code == 201, r.text
    if confirm:
        async with db_session_factory() as s:
            await s.execute(update(Seller).where(Seller.id == uuid.UUID(r.json()["id"])).values(status=StallStatus.CONFIRMED))
            await s.commit()
    return r.json()["id"]


@pytest.mark.asyncio
async def test_the_owners_phone_is_needed_and_must_be_a_mobile_number(client, db_session_factory):
    agent_h, market_id, _ = await _setup(client, db_session_factory)
    body = {"name": "X", "latitude": 6.455, "longitude": 3.384, "accuracy_m": 10,
            "account_number": "9012345678", "bank_code": "999992"}
    assert (await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={**body, "photo_ref": stall_photo()})).status_code == 422
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={**body, "photo_ref": stall_photo(), "phone": "12345"})
    assert r.status_code == 422 and "mobile number" in r.text
    r = await client.post(f"/markets/{market_id}/vendors", headers=agent_h, json={**body, "photo_ref": stall_photo(), "phone": "0803 123 4567"})
    assert r.status_code == 201 and r.json()["phone"] == "+2348031234567"


@pytest.mark.asyncio
async def test_a_vendor_keeps_their_own_prices_and_nobody_elses(client, db_session_factory):
    agent_h, market_id, _ = await _setup(client, db_session_factory)
    sid = await _stall(client, agent_h, market_id, db_session_factory, "Mama Chidinma")
    vendor_h, stranger_h = await _login(client, VENDOR_PHONE), await _login(client, OTHER_PHONE)

    r = await client.get("/vendor/stalls", headers=vendor_h)
    assert r.status_code == 200, r.text
    [mine] = r.json()
    assert mine["id"] == sid and mine["market_name"] == "Balogun" and mine["prices"] == []
    assert (await client.get("/vendor/stalls", headers=stranger_h)).json() == []

    r = await client.post(f"/vendor/stalls/{sid}/prices", headers=vendor_h,
                          json={"item": "  Tomatoes,   big basket ", "unit": "per basket", "price": "18000"})
    assert r.status_code == 201, r.text
    line = r.json()
    assert line["item"] == "Tomatoes, big basket" and line["source"] == "vendor"

    r = await client.patch(f"/vendor/stalls/{sid}/prices/{line['id']}", headers=vendor_h, json={"price": "17500", "unit": None})
    assert r.status_code == 200 and Decimal(r.json()["price"]) == Decimal("17500") and r.json()["unit"] is None

    # Someone else can't touch it, and a price must be a price.
    assert (await client.post(f"/vendor/stalls/{sid}/prices", headers=stranger_h, json={"item": "x", "price": "1"})).status_code == 404
    assert (await client.patch(f"/vendor/stalls/{sid}/prices/{line['id']}", headers=stranger_h, json={"price": "1"})).status_code == 404
    assert (await client.post(f"/vendor/stalls/{sid}/prices", headers=vendor_h, json={"item": "x", "price": "0"})).status_code == 422

    assert (await client.delete(f"/vendor/stalls/{sid}/prices/{line['id']}", headers=vendor_h)).status_code == 204
    assert (await client.get("/vendor/stalls", headers=vendor_h)).json()[0]["prices"] == []


@pytest.mark.asyncio
async def test_agents_and_the_hub_can_keep_prices_for_a_vendor_in_their_market(client, db_session_factory):
    agent_h, market_id, other_id = await _setup(client, db_session_factory)
    sid = await _stall(client, agent_h, market_id, db_session_factory, "Pepper Mama")
    hub_h, _ = await make_hub(client, db_session_factory, market_id)
    other_hub_h, _ = await make_hub(client, db_session_factory, other_id, phone="+2348055500002")

    r = await client.post(f"/stall-prices/{sid}", headers=agent_h, json={"item": "Atarodo", "price": "2500"})
    assert r.status_code == 201 and r.json()["source"] == "agent"
    r = await client.post(f"/stall-prices/{sid}", headers=hub_h, json={"item": "Tatase", "price": "3000"})
    assert r.status_code == 201 and r.json()["source"] == "hub"
    assert (await client.post(f"/stall-prices/{sid}", headers=other_hub_h, json={"item": "x", "price": "1"})).status_code == 404
    customer_h = await _login(client, OTHER_PHONE)
    assert (await client.post(f"/stall-prices/{sid}", headers=customer_h, json={"item": "x", "price": "1"})).status_code == 403
    assert {p["item"] for p in (await client.get(f"/stall-prices/{sid}", headers=agent_h)).json()} == {"Atarodo", "Tatase"}


@pytest.mark.asyncio
async def test_search_finds_confirmed_stalls_by_prices_and_by_what_agents_bought(client, db_session_factory, monkeypatch):
    from tests.test_jit import _order_shopping, _setup as jit_setup

    admin_h, agent_h, market_id, _agent_uid, _ = await jit_setup(client, db_session_factory, monkeypatch)
    vendor_h = await _login(client, VENDOR_PHONE)
    tomato_king = await _stall(client, agent_h, market_id, db_session_factory, "Tomato King")
    onion_row = await _stall(client, agent_h, market_id, db_session_factory, "Onion Row", phone=OTHER_PHONE)
    waiting = await _stall(client, agent_h, market_id, db_session_factory, "Not confirmed yet", confirm=False)

    await client.post(f"/vendor/stalls/{tomato_king}/prices", headers=vendor_h, json={"item": "Tomatoes, big basket", "price": "18000"})
    await client.post(f"/vendor/stalls/{tomato_king}/prices", headers=vendor_h, json={"item": "Fresh pepper", "price": "4000"})
    await client.post(f"/stall-prices/{waiting}", headers=agent_h, json={"item": "Tomatoes", "price": "100"})

    # An agent bought tomatoes at Onion Row (no price list there): that counts too.
    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, items=[{"description": "Tomatoes (small basket)"}])
    async with db_session_factory() as s:
        await s.execute(update(Seller).where(Seller.id == uuid.UUID(onion_row)).values(
            account_number="9012345678", bank_code="999992"))
        await s.commit()
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": onion_row, "photo_ref": receipt_photo(), "items": [{"item_id": items[0]["id"], "price": "3000.00"}]})
    assert r.status_code == 200, r.text

    r = await client.get(f"/markets/{market_id}/search", headers=agent_h, params={"q": "2 baskets of tomatoes"})
    assert r.status_code == 200, r.text
    found = {x["name"]: x for x in r.json()}
    assert set(found) == {"Tomato King", "Onion Row"}  # the unconfirmed stall isn't offered
    assert [m["item"] for m in found["Tomato King"]["matches"]] == ["Tomatoes, big basket"]
    assert found["Onion Row"]["matches"] == [] and found["Onion Row"]["last_paid"][0]["price"] == "3000.00"

    assert (await client.get(f"/markets/{market_id}/search", headers=agent_h, params={"q": "pepper"})).json()[0]["name"] == "Tomato King"
    assert (await client.get(f"/markets/{market_id}/search", headers=agent_h, params={"q": "yam"})).json() == []
    assert (await client.get(f"/markets/{market_id}/search", headers=agent_h, params={"q": "a 2"})).status_code == 422
    assert (await client.get(f"/markets/{market_id}/search", headers=vendor_h, params={"q": "tomatoes"})).status_code == 403
