"""Notifications for chat messages, a new order for an agent, and an order ready at the hub for riders."""

import uuid

import pytest

from tests.conftest import make_hub, make_rider
from tests.test_chat import _setup_order
from tests.test_hub_custody import OURS, _paid_order


async def _kinds(client, headers):
    r = await client.get("/notifications", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.asyncio
async def test_agent_hears_about_a_new_order(client, db_session_factory):
    order_id, _cust_h, agent_h = await _setup_order(client, db_session_factory)
    notes = await _kinds(client, agent_h)
    assert [n["kind"] for n in notes] == ["order_assigned"]
    assert notes[0]["order_id"] == order_id
    assert "new order to shop" in notes[0]["message"]


@pytest.mark.asyncio
async def test_every_chat_message_notifies_the_other_side(client, db_session_factory):
    order_id, cust_h, agent_h = await _setup_order(client, db_session_factory)

    for text in ("Hi, is the market busy?", "Also, ripe plantain please"):
        r = await client.post(f"/orders/{order_id}/messages", headers=cust_h, json={"text": text})
        assert r.status_code == 201, r.text
    agent_chat = [n for n in await _kinds(client, agent_h) if n["kind"] == "customer_message"]
    assert len(agent_chat) == 2                       # every message, even in a quick burst
    assert {n["message"].split(": ", 1)[1] for n in agent_chat} == {"Hi, is the market busy?", "Also, ripe plantain please"}
    assert all(n["order_id"] == order_id for n in agent_chat)

    # The agent replies with text, then a photo straight after: each gets its own ping.
    r = await client.post(f"/orders/{order_id}/messages", headers=agent_h, json={"text": "On it"})
    assert r.status_code == 201, r.text
    r = await client.post(f"/orders/{order_id}/messages", headers=agent_h, json={"image_url": OURS, "photo_taken_at": "2026-11-28T10:00:00Z"})
    assert r.status_code == 201, r.text
    cust_chat = [n["message"] for n in await _kinds(client, cust_h) if n["kind"] == "agent_message"]
    assert len(cust_chat) == 2
    assert any(m.endswith("On it") for m in cust_chat) and any(m.endswith("sent a photo.") for m in cust_chat)
    # The sender is never notified of their own message.
    assert not [n for n in await _kinds(client, cust_h) if n["kind"] == "customer_message"]


@pytest.mark.asyncio
async def test_chat_respects_the_messages_switch(client, db_session_factory):
    from sqlalchemy import update

    from app.auth.models import User
    from tests.test_chat import PHONE_AGENT

    order_id, cust_h, agent_h = await _setup_order(client, db_session_factory)
    async with db_session_factory() as s:
        await s.execute(update(User).where(User.phone == PHONE_AGENT).values(notify_agent_messages=False))
        await s.commit()
    await client.post(f"/orders/{order_id}/messages", headers=cust_h, json={"text": "hello"})
    assert not [n for n in await _kinds(client, agent_h) if n["kind"] == "customer_message"]


@pytest.mark.asyncio
async def test_riders_hear_when_an_order_is_ready_at_the_hub(client, db_session_factory, monkeypatch):
    oid, market_id, agent_h, _admin_h, _items = await _paid_order(client, db_session_factory, monkeypatch)
    hub_h, _ = await make_hub(client, db_session_factory, market_id)
    here = await make_rider(client, db_session_factory, market_id, phone="+2348066600011")
    anywhere = await make_rider(client, db_session_factory, None, phone="+2348066600012")
    elsewhere = await make_rider(client, db_session_factory, uuid.uuid4(), phone="+2348066600013")

    assert (await client.post(f"/delivery/orders/{oid}/drop-at-hub", headers=agent_h)).status_code == 200
    assert (await client.post(f"/hubs/orders/{oid}/receive", headers=hub_h, json={})).status_code == 200
    assert (await client.post(f"/hubs/orders/{oid}/ready", headers=hub_h)).status_code == 200

    for h in (here, anywhere):
        notes = [n for n in await _kinds(client, h) if n["kind"] == "pickup_ready"]
        assert len(notes) == 1 and notes[0]["order_id"] == oid
    assert not [n for n in await _kinds(client, elsewhere) if n["kind"] == "pickup_ready"]
