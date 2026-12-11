"""The "not here" flow: reason, undo, answer window, and leaving it out."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from tests.conftest import pay_deposit
from tests.test_nonpayment_and_flows import _setup

RECEIPT = "https://res.cloudinary.com/y0vuqbu5/image/upload/v1/receipts/receipt.jpg"


async def _shopping(client, db_session_factory, monkeypatch):
    async def fake_send(*, account_number, bank_code, amount_naira, reference, reason="x"):
        return {"reference": reference, "status": "success", "fee": 0}
    monkeypatch.setattr("app.payments.transfers.send_transfer", fake_send)
    cust_h, agent_h, _, _, market_id = await _setup(client, db_session_factory)
    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": "3000.00",
        "items": [{"description": "pepper"}, {"description": "ugu"}]})
    oid = r.json()["id"]
    await pay_deposit(client, cust_h, oid)
    assert (await client.post(f"/orders/{oid}/accept-agent", headers=cust_h)).status_code == 200
    items = (await client.post(f"/orders/{oid}/start-shopping", headers=agent_h)).json()["items"]
    return cust_h, agent_h, oid, items[0]["id"], items[1]["id"]


async def _messages(client, h, kind=None):
    return [n["message"] for n in (await client.get("/notifications", headers=h)).json() if kind in (None, n["kind"])]


async def _item(client, h, oid, item_id):
    order = (await client.get(f"/orders/{oid}", headers=h)).json()
    return next(i for i in order["items"] if i["id"] == item_id)


@pytest.mark.asyncio
async def test_reason_deadline_and_undo(client, db_session_factory, monkeypatch):
    cust_h, agent_h, oid, pepper, _ = await _shopping(client, db_session_factory, monkeypatch)

    r = await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h, json={"note": "Sold out"})
    assert r.status_code == 200, r.text
    it = await _item(client, cust_h, oid, pepper)
    assert it["availability"] == "unavailable" and it["unavailable_note"] == "Sold out"
    assert it["answer_by"] is not None
    msg = (await _messages(client, cust_h, "item_unavailable"))[0]
    assert "(Sold out)" in msg and "10 minutes" in msg and "leave it out" in msg

    # Found it after all: back to normal, and the customer hears so.
    r = await client.post(f"/orders/{oid}/items/{pepper}/found", headers=agent_h)
    assert r.status_code == 200 and r.json()["availability"] == "pending"
    it = await _item(client, cust_h, oid, pepper)
    assert it["answer_by"] is None and it["unavailable_note"] is None
    assert any("found 'pepper' after all" in m for m in await _messages(client, cust_h))

    # Too late to answer now.
    r = await client.post(f"/orders/{oid}/items/{pepper}/decide", headers=cust_h, json={"decision": "dropped"})
    assert r.status_code == 409 and "found this item after all" in r.json()["detail"]


@pytest.mark.asyncio
async def test_another_stall_then_still_not_found_asks_again(client, db_session_factory, monkeypatch):
    cust_h, agent_h, oid, pepper, _ = await _shopping(client, db_session_factory, monkeypatch)
    await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h)
    r = await client.post(f"/orders/{oid}/items/{pepper}/decide", headers=cust_h, json={"decision": "buy_elsewhere"})
    assert r.status_code == 200
    assert any("try another stall for 'pepper'" in m for m in await _messages(client, agent_h, "item_decided"))

    # Still not found elsewhere: the customer is asked again, worded for a second try.
    r = await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h)
    assert r.status_code == 200
    assert any("still couldn't find 'pepper' at another stall" in m for m in await _messages(client, cust_h, "item_unavailable"))

    # They leave it out: the agent can't flag or buy it any more.
    await client.post(f"/orders/{oid}/items/{pepper}/decide", headers=cust_h, json={"decision": "dropped"})
    r = await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h)
    assert r.status_code == 409
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "account_number": "9012345678", "bank_code": "999992", "photo_ref": RECEIPT,
        "items": [{"item_id": pepper, "price": "500.00"}]})
    assert r.status_code == 409 and "left out" in r.json()["detail"]


@pytest.mark.asyncio
async def test_unanswered_is_left_out_after_ten_minutes(client, db_session_factory, monkeypatch):
    from app.orders import availability
    from app.orders.models import OrderItem

    cust_h, agent_h, oid, pepper, ugu = await _shopping(client, db_session_factory, monkeypatch)
    await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h)
    await client.post(f"/orders/{oid}/items/{ugu}/unavailable", headers=agent_h)

    # Within the window: nothing happens.
    async with db_session_factory() as s:
        assert await availability.expire_unanswered(s) == 0

    # Pepper's window has passed; ugu's hasn't.
    async with db_session_factory() as s:
        it = (await s.execute(select(OrderItem).where(OrderItem.id == uuid.UUID(pepper)))).scalar_one()
        it.unavailable_at = datetime.now(timezone.utc) - timedelta(minutes=11)
        await s.commit()
    async with db_session_factory() as s:
        assert await availability.expire_unanswered(s) == 1
        await s.commit()

    assert (await _item(client, cust_h, oid, pepper))["availability"] == "dropped"
    assert (await _item(client, cust_h, oid, ugu))["availability"] == "unavailable"
    assert any("left out 'pepper'" in m for m in await _messages(client, cust_h))
    assert any("No answer about 'pepper'" in m for m in await _messages(client, agent_h))

    # A late answer gets a clear reason, and the job doesn't repeat itself.
    r = await client.post(f"/orders/{oid}/items/{pepper}/decide", headers=cust_h, json={"decision": "buy_elsewhere"})
    assert r.status_code == 409 and "didn't hear back in time" in r.json()["detail"]
    async with db_session_factory() as s:
        assert await availability.expire_unanswered(s) == 0


@pytest.mark.asyncio
async def test_paying_for_a_flagged_item_means_it_was_found(client, db_session_factory, monkeypatch):
    cust_h, agent_h, oid, pepper, _ = await _shopping(client, db_session_factory, monkeypatch)
    await client.post(f"/orders/{oid}/items/{pepper}/unavailable", headers=agent_h)
    r = await client.post(f"/jit/orders/{oid}/pay-vendor", headers=agent_h, json={
        "account_number": "9012345678", "bank_code": "999992", "photo_ref": RECEIPT,
        "items": [{"item_id": pepper, "price": "500.00"}]})
    assert r.status_code == 200, r.text
    it = await _item(client, cust_h, oid, pepper)
    assert it["availability"] != "unavailable" and it["confirmed_price"] is not None
