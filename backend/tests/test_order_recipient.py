"""Delivering to someone else: the customer pays, another person receives. The receiver's name and phone are kept on
the order, the rider sees them, and at dispatch the drop-off code is texted to the receiver."""

import json
import uuid

import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.enums import OrderStatus, UserRole, UserStatus
from app.notifications import delivery
from app.notifications.models import Notification
from tests.conftest import add_user
from tests.test_orders import PHONE_CUST, _login


def _order(**extra):
    return {"market_id": str(uuid.uuid4()), "items": [{"description": "Beans", "listed_price": "1000.00"}], **extra}


@pytest.mark.asyncio
async def test_order_keeps_the_receiver(client):
    h = {"Authorization": f"Bearer {await _login(client, PHONE_CUST)}"}
    r = await client.post("/orders", headers=h, json=_order(recipient_name="  Mama  Ngozi ", recipient_phone="0803 123 4567"))
    assert r.status_code == 201
    assert r.json()["recipient_name"] == "Mama Ngozi"
    assert r.json()["recipient_phone"] == "+2348031234567"

    # An order for yourself has no receiver.
    r = await client.post("/orders", headers=h, json=_order())
    assert r.json()["recipient_name"] is None and r.json()["recipient_phone"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("extra", [
    {"recipient_name": "Mum"},                                   # name without a phone
    {"recipient_phone": "08031234567"},                          # phone without a name
    {"recipient_name": "Mum", "recipient_phone": "12345"},       # not a Nigerian mobile number
])
async def test_receiver_needs_a_name_and_a_real_number(client, extra):
    h = {"Authorization": f"Bearer {await _login(client, PHONE_CUST)}"}
    assert (await client.post("/orders", headers=h, json=_order(**extra))).status_code == 422


@pytest.mark.asyncio
async def test_receiver_gets_the_code_by_text_and_the_rider_sees_them(db_session_factory, monkeypatch):
    from app.hubs.models import Hub
    from app.hubs.service import handover
    from app.orders.models import Order
    from app.riders.service import _job

    sent = []
    monkeypatch.setattr(delivery, "_transport", httpx.MockTransport(
        lambda req: sent.append((str(req.url), json.loads(req.content))) or httpx.Response(200, json={})))
    monkeypatch.setattr(settings, "sms_api_key", "termii_test")

    async with db_session_factory() as s:
        payer = await add_user(s, UserRole.CUSTOMER, phone="+2348079991001", full_name="Tolu Adeyemi", status=UserStatus.ACTIVE)
        shopkeeper = await add_user(s, UserRole.SHOPKEEPER, phone="+2348079991002", status=UserStatus.ACTIVE)
        rider = await add_user(s, UserRole.RIDER, phone="+2348079991003", status=UserStatus.ACTIVE)
        await s.flush()
        hub = Hub(market_id=uuid.uuid4(), user_id=shopkeeper.id, name="H")
        s.add(hub)
        await s.flush()
        order = Order(
            customer_id=payer.id, market_id=hub.market_id, status=OrderStatus.READY_FOR_PICKUP, hub_id=hub.id,
            rider_id=rider.id, pickup_code="4321", recipient_name="Mama Ngozi", recipient_phone="+2348031234567",
        )
        s.add(order)
        await s.flush()
        await handover(s, user=shopkeeper, order_id=order.id, code="4321")
        await s.commit()
        notes = (await s.execute(select(Notification).where(Notification.user_id == payer.id))).scalars().all()
        await s.refresh(order, ["items"])
        job = await _job(s, order, mine=True)

    code = order.handover_code
    texts = [body for url, body in sent if url.endswith("/api/sms/send")]
    to_receiver = [t for t in texts if t["to"] == "2348031234567"]
    assert len(to_receiver) == 1
    assert to_receiver[0]["sms"] == f"Qyka: Hi Mama, Tolu sent you groceries. A rider is on the way. Give them this code when they arrive: {code}"
    assert len(to_receiver[0]["sms"]) <= 160          # one text message
    # The payer is told who it's going to, and has the code too.
    [note] = [n for n in notes if n.kind == "out_for_delivery"]
    assert "Mama Ngozi" in note.message and code in note.message
    # The rider sees who to meet.
    assert job["recipient_name"] == "Mama Ngozi" and job["recipient_phone"] == "+2348031234567"
