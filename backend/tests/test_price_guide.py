"""The market price guide: everyone can read it; Qyka staff keep any market's, a Hub shopkeeper their own market's.
Beside each line sits the latest price an agent actually paid for a matching item in that market."""

import uuid

import pytest

from app.markets.models import Market
from tests.conftest import make_hub, receipt_photo, stall_for
from tests.test_admin import _login_admin
from tests.test_jit import _order_shopping, _setup


async def _staff(client, db_session_factory):
    return {"Authorization": f"Bearer {await _login_admin(client, db_session_factory, 'prices@qyka.com')}"}


TOMATOES = {"item": "  Tomatoes ", "unit": "small basket", "category": "produce", "price_low": "3000", "price_high": "4000"}
RICE = {"item": "Rice", "unit": "paint", "category": "grains", "price_low": "6500"}


@pytest.mark.asyncio
async def test_staff_keep_the_guide_and_anyone_can_read_it(client, db_session_factory, monkeypatch):
    _, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    staff_h = await _staff(client, db_session_factory)

    r = await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=TOMATOES)
    assert r.status_code == 201, r.text
    tomato = r.json()
    assert (tomato["item"], tomato["unit"], tomato["updated_by_role"]) == ("Tomatoes", "small basket", "staff")
    assert (await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=RICE)).status_code == 201

    # The same item and unit twice is refused; a range upside down too.
    assert (await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=TOMATOES | {"item": "tomatoes"})).status_code == 409
    assert (await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=RICE | {"item": "Beans", "price_high": "100"})).status_code == 422

    # Public: no sign-in needed. Sorted by category (produce before grains).
    r = await client.get("/price-guide")
    assert r.status_code == 200
    assert r.json()[str(market_id)] >= 1
    r = await client.get(f"/price-guide/{market_id}")
    assert r.status_code == 200, r.text
    assert r.json()["market_name"] == "M"
    assert [i["item"] for i in r.json()["items"]] == ["Tomatoes", "Rice"]
    assert r.json()["items"][1]["price_high"] is None
    assert [i["item"] for i in (await client.get(f"/price-guide/{market_id}?q=tomato")).json()["items"]] == ["Tomatoes"]
    assert [i["item"] for i in (await client.get(f"/price-guide/{market_id}?category=grains")).json()["items"]] == ["Rice"]

    r = await client.put(f"/admin/price-guide/items/{tomato['id']}", headers=staff_h, json=TOMATOES | {"price_low": "3500"})
    assert r.status_code == 200 and r.json()["price_low"] == "3500.00"
    assert (await client.delete(f"/admin/price-guide/items/{tomato['id']}", headers=staff_h)).status_code == 204
    assert [i["item"] for i in (await client.get(f"/price-guide/{market_id}")).json()["items"]] == ["Rice"]

    # Not staff: refused.
    assert (await client.post(f"/admin/price-guide/{market_id}", headers=agent_h, json=RICE)).status_code == 403
    assert (await client.get(f"/price-guide/{uuid.uuid4()}")).status_code == 404


@pytest.mark.asyncio
async def test_a_hub_keeps_its_own_markets_guide_only(client, db_session_factory, monkeypatch):
    _, _, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    staff_h = await _staff(client, db_session_factory)
    hub_h, _ = await make_hub(client, db_session_factory, market_id)
    async with db_session_factory() as s:
        other = Market(name="Other", city="PH", state="Rivers")
        s.add(other)
        await s.commit()
        other_id = other.id
    theirs = (await client.post(f"/admin/price-guide/{other_id}", headers=staff_h, json=RICE)).json()

    r = await client.post("/hubs/me/prices", headers=hub_h, json=TOMATOES)
    assert r.status_code == 201, r.text
    assert r.json()["updated_by_role"] == "hub"
    mine = (await client.get("/hubs/me/prices", headers=hub_h)).json()
    assert [i["item"] for i in mine["items"]] == ["Tomatoes"]

    # Another market's line is out of reach.
    assert (await client.put(f"/hubs/me/prices/{theirs['id']}", headers=hub_h, json=RICE)).status_code == 404
    assert (await client.delete(f"/hubs/me/prices/{theirs['id']}", headers=hub_h)).status_code == 404
    assert (await client.delete(f"/hubs/me/prices/{r.json()['id']}", headers=hub_h)).status_code == 204


@pytest.mark.asyncio
async def test_the_latest_price_agents_paid_sits_beside_the_guide(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    staff_h = await _staff(client, db_session_factory)
    await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=TOMATOES)
    await client.post(f"/admin/price-guide/{market_id}", headers=staff_h, json=RICE)

    oid, items = await _order_shopping(client, admin_h, agent_h, market_id, items=[{"description": "Tomato, 1 small basket"}])
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": items[0]["id"], "price": "3800.00"}],
    })
    assert r.status_code == 200, r.text

    items = {i["item"]: i for i in (await client.get(f"/price-guide/{market_id}")).json()["items"]}
    assert items["Tomatoes"]["recent_paid"]["price"] == "3800.00"
    assert items["Tomatoes"]["recent_paid"]["description"] == "Tomato, 1 small basket"
    assert items["Rice"]["recent_paid"] is None
