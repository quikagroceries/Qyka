"""A shopping list said as a voice note: the agent writes it up as items, then buys them like any list."""

from decimal import Decimal

import pytest

from tests.conftest import receipt_photo, stall_for
from tests.test_jit import _setup

VOICE = "https://res.cloudinary.com/y0vuqbu5/video/upload/v1765900000/lists/note.m4a"


async def _voice_order_shopping(client, admin_h, agent_h, market_id, voice=True):
    body = {"market_id": str(market_id), "listed_items_total": "6000.00", "items": [{"description": "Everything in my voice note"}]}
    if voice:
        body |= {"voice_note_url": VOICE, "voice_note_seconds": 30}
    r = await client.post("/orders", headers=admin_h, json=body)
    assert r.status_code == 201, r.text
    oid = r.json()["id"]
    deposit = Decimal(r.json()["deposit_amount"])
    if deposit > 0:
        assert (await client.post("/wallet/fund", headers=admin_h, json={"amount": str(deposit)})).status_code == 200
        assert (await client.post(f"/payments/orders/{oid}/deposit/pay-from-wallet", headers=admin_h)).status_code == 200
    assert (await client.post(f"/orders/{oid}/accept-agent", headers=admin_h)).status_code == 200
    r = await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)
    assert r.status_code == 200, r.text
    return oid


@pytest.mark.asyncio
async def test_agent_writes_up_a_voice_list_then_buys_it(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    oid = await _voice_order_shopping(client, admin_h, agent_h, market_id)

    before = (await client.get(f"/orders/{oid}", headers=admin_h)).json()
    r = await client.put(f"/orders/{oid}/voice-list", headers=agent_h, json={"items": [
        {"description": "Garri", "quantity": 2, "requested_note": "white, two paint"},
        # A price the customer said is kept as a note, the way the app sends "Tomatoes 2000".
        {"description": "Tomatoes", "requested_note": "About ₦2,000"},
    ]})
    assert r.status_code == 200, r.text
    order = r.json()
    assert [i["description"] for i in order["items"]] == ["Garri", "Tomatoes"]
    assert order["items"][0]["quantity"] == 2
    assert [i["requested_note"] for i in order["items"]] == ["white, two paint", "About ₦2,000"]
    assert all(i["listed_price"] is None for i in order["items"])
    # The budget and deposit are unchanged: the written-up items share the budget.
    assert Decimal(order["goods_estimate"]) == Decimal("6000.00")
    assert order["deposit_amount"] == before["deposit_amount"]
    assert order["voice_note_url"] == VOICE

    # The customer sees the written-up list too.
    r = await client.get(f"/orders/{oid}", headers=admin_h)
    assert [i["description"] for i in r.json()["items"]] == ["Garri", "Tomatoes"]

    # Bought like any list; once something is bought the list can't be rewritten.
    garri = order["items"][0]["id"]
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "seller_id": await stall_for(oid, "9012345678"), "photo_ref": receipt_photo(),
        "items": [{"item_id": garri, "price": "2500.00"}],
    })
    assert r.status_code == 200, r.text
    r = await client.put(f"/orders/{oid}/voice-list", headers=agent_h, json={"items": [{"description": "Rice"}]})
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_only_the_agent_writes_it_up(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    oid = await _voice_order_shopping(client, admin_h, agent_h, market_id)
    # The customer can't rewrite it through this route (agents only).
    r = await client.put(f"/orders/{oid}/voice-list", headers=admin_h, json={"items": [{"description": "Rice"}]})
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_a_typed_list_is_not_rewritten(client, db_session_factory, monkeypatch):
    admin_h, agent_h, market_id, _, _ = await _setup(client, db_session_factory, monkeypatch)
    typed = await _voice_order_shopping(client, admin_h, agent_h, market_id, voice=False)
    r = await client.put(f"/orders/{typed}/voice-list", headers=agent_h, json={"items": [{"description": "Rice"}]})
    assert r.status_code == 409
