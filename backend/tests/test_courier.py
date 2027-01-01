"""Orders leave the hub with an outside courier: who can send them, who is told, and what it costs."""

import json
import uuid
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import select

from tests.conftest import make_rider, through_hub
from tests.test_admin_ops import _owner, _support
from tests.test_hub_custody import _paid_order

COURIER = {"name": "Tunde Bakare", "phone": "08031234567", "cost": "1800"}


async def _messages(db_session_factory, kind):
    from app.notifications.models import Notification

    async with db_session_factory() as s:
        return list((await s.execute(select(Notification).where(Notification.kind == kind))).scalars().all())


@pytest.mark.asyncio
async def test_a_courier_takes_an_order_all_the_way(client, db_session_factory, monkeypatch):
    from app.core.enums import LedgerDirection
    from app.float.models import FloatLedger

    support_h = await _support(client, db_session_factory)
    oid, market_id, agent_h, cust_h, _ = await _paid_order(client, db_session_factory, monkeypatch)
    url = f"/admin/orders/{oid}/courier"
    assert (await client.post(url, headers=support_h, json=COURIER)).status_code == 409  # not at the hub yet

    hub_h = await through_hub(client, db_session_factory, oid, market_id, agent_h)
    [asked, *_] = await _messages(db_session_factory, "courier_needed")
    assert oid[:8] in asked.message

    for bad in ({"name": " ", "phone": "08031234567", "cost": "1"}, {**COURIER, "phone": "12"},
                {**COURIER, "cost": "-1"}, {**COURIER, "name": "   "}):
        assert (await client.post(url, headers=support_h, json=bad)).status_code == 422
    assert (await client.post(url, headers=hub_h, json=COURIER)).status_code == 403
    assert (await client.get(url, headers=hub_h)).status_code == 403

    job = (await client.get(url, headers=support_h)).json()["job"]
    assert job["receiver_phone"] and job["pickup"]

    r = await client.post(url, headers=support_h, json=COURIER)
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["courier_cost"]) == ("out_for_delivery", "1800.00")

    # The customer is told who and how to reach them; no code, no live map, and never what it cost us.
    [told] = await _messages(db_session_factory, "out_for_delivery")
    assert "Tunde Bakare (+2348031234567)" in told.message and "1800" not in told.message
    order = (await client.get(f"/orders/{oid}", headers=cust_h)).json()
    assert (order["courier_name"], order["courier_phone"]) == ("Tunde Bakare", "+2348031234567")
    assert "courier_cost" not in order and order["handover_code"] is None and order["dispatched_at"]
    assert (await client.get(f"/orders/{oid}/tracking", headers=cust_h)).json()["live"] is False

    # The hub is told too, and its history says who took it.
    [coming] = await _messages(db_session_factory, "courier_coming")
    assert "Tunde Bakare" in coming.message
    assert (await client.get("/hubs/orders", headers=hub_h)).json() == []
    assert (await client.get("/hubs/orders/history", headers=hub_h)).json()[0]["rider_name"] == "Tunde Bakare"

    # A corrected price tells nobody; a different courier tells the customer again.
    assert (await client.post(url, headers=support_h, json={**COURIER, "cost": "2000"})).status_code == 200
    assert len(await _messages(db_session_factory, "out_for_delivery")) == 1
    assert (await client.post(url, headers=support_h, json={"name": "Musa", "phone": "08039999999", "cost": "2000"})).status_code == 200
    assert len(await _messages(db_session_factory, "out_for_delivery")) == 2

    split = (await client.post(f"/delivery/orders/{oid}/confirm-delivery", headers=cust_h)).json()
    assert (split["courier_cost"], split["rider_payout"]) == ("2000.00", "0.00")
    from app.orders.models import Order
    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        assert Decimal(split["company_retained"]) == o.company_share + o.delivery_fee - Decimal("2000") - o.hub_fee
        debit = (await s.execute(select(FloatLedger).where(
            FloatLedger.order_id == o.id, FloatLedger.direction == LedgerDirection.DEBIT,
            FloatLedger.note == "Courier delivery cost"))).scalar_one()
        assert debit.amount == Decimal("2000.00")
    assert (await client.post(url, headers=support_h, json=COURIER)).status_code == 409  # finished


@pytest.mark.asyncio
async def test_a_riders_order_is_not_given_to_a_courier(client, db_session_factory, monkeypatch):
    h = await _owner(client, db_session_factory)
    oid, market_id, agent_h, _, _ = await _paid_order(client, db_session_factory, monkeypatch)
    await through_hub(client, db_session_factory, oid, market_id, agent_h)
    rider_h = await make_rider(client, db_session_factory, market_id)
    await client.post(f"/riders/jobs/{oid}/claim", headers=rider_h)
    assert (await client.post(f"/admin/orders/{oid}/courier", headers=h, json=COURIER)).status_code == 409
    assert (await client.post(f"/admin/orders/{uuid.uuid4()}/courier", headers=h, json=COURIER)).status_code == 404


@pytest.mark.asyncio
async def test_admins_are_emailed_and_the_receiver_is_texted(client, db_session_factory, monkeypatch):
    from app.core.config import settings
    from app.notifications import delivery
    from app.orders.models import Order

    h = await _owner(client, db_session_factory)
    oid, market_id, agent_h, _, _ = await _paid_order(client, db_session_factory, monkeypatch)
    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        o.recipient_name, o.recipient_phone = "Ada Obi", "+2348031112222"
        await s.commit()

    sent = []

    def fake(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"id": "x"})

    monkeypatch.setattr(settings, "email_api_key", "test")
    monkeypatch.setattr(settings, "sms_api_key", "test")
    monkeypatch.setattr(delivery, "_transport", httpx.MockTransport(fake))
    await through_hub(client, db_session_factory, oid, market_id, agent_h)
    emails = [m for m in sent if m.get("subject") == "An order needs a courier"]
    assert emails and "Send with a courier" in emails[0]["text"] and "order you placed" not in emails[0]["html"]

    job = (await client.get(f"/admin/orders/{oid}/courier", headers=h)).json()["job"]
    assert (job["receiver_name"], job["receiver_phone"]) == ("Ada Obi", "+2348031112222")

    sent.clear()
    assert (await client.post(f"/admin/orders/{oid}/courier", headers=h, json=COURIER)).status_code == 200
    texts = [m["sms"] for m in sent if m.get("to") == "2348031112222"]
    assert len(texts) == 1 and "Tunde Bakare is bringing them: +2348031234567" in texts[0] and len(texts[0]) <= 160
