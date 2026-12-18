"""A shopping list as photos of a handwritten list: kept on the order, and the agent writes it up like a voice note."""

import pytest

from tests.test_jit import _setup

PAGE1 = "https://res.cloudinary.com/y0vuqbu5/image/upload/v1765900000/lists/page1.jpg"
PAGE2 = "https://res.cloudinary.com/y0vuqbu5/image/upload/v1765900001/lists/page2.jpg"


async def _photo_order_shopping(client, admin_h, agent_h, market_id, photos):
    from decimal import Decimal

    body = {"market_id": str(market_id), "listed_items_total": "6000.00", "items": [{"description": "Everything in my list photo"}], "list_photos": photos}
    r = await client.post("/orders", headers=admin_h, json=body)
    assert r.status_code == 201, r.text
    oid = r.json()["id"]
    deposit = Decimal(r.json()["deposit_amount"])
    if deposit > 0:
        assert (await client.post("/wallet/fund", headers=admin_h, json={"amount": str(deposit)})).status_code == 200
        assert (await client.post(f"/payments/orders/{oid}/deposit/pay-from-wallet", headers=admin_h)).status_code == 200
    assert (await client.post(f"/orders/{oid}/accept-agent", headers=admin_h)).status_code == 200
    assert (await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)).status_code == 200
    return oid


@pytest.mark.asyncio
async def test_agent_writes_up_a_photographed_list(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    oid = await _photo_order_shopping(client, admin_h, agent_h, market_id, [PAGE1, PAGE2])

    order = (await client.get(f"/orders/{oid}", headers=agent_h)).json()
    assert order["list_photos"] == [PAGE1, PAGE2]
    assert order["voice_note_url"] is None

    r = await client.put(f"/orders/{oid}/voice-list", headers=agent_h, json={"items": [{"description": "Garri", "quantity": 2}, {"description": "Palm oil"}]})
    assert r.status_code == 200, r.text
    assert [i["description"] for i in r.json()["items"]] == ["Garri", "Palm oil"]
    assert r.json()["list_photos"] == [PAGE1, PAGE2]


@pytest.mark.asyncio
async def test_list_photos_must_be_ours_and_few(client, db_session_factory, monkeypatch):
    admin_h, _, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    base = {"market_id": str(market_id), "listed_items_total": "6000.00", "items": [{"description": "Everything in my list photo"}]}
    r = await client.post("/orders", headers=admin_h, json=base | {"list_photos": ["https://example.com/list.jpg"]})
    assert r.status_code == 422
    r = await client.post("/orders", headers=admin_h, json=base | {"list_photos": [PAGE1] * 4})
    assert r.status_code == 422
    # An empty list is the same as none.
    r = await client.post("/orders", headers=admin_h, json=base | {"list_photos": []})
    assert r.status_code == 201, r.text
    assert r.json()["list_photos"] is None
