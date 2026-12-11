"""Choosing an agent: real profiles, and what happens when nobody is free."""

import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from tests.conftest import pay_deposit
from tests.test_propose_accept import _login, _make_agent


async def _order(client, cust_h, market_id):
    r = await client.post("/orders", headers=cust_h, json={
        "market_id": str(market_id), "listed_items_total": "2000.00",
        "items": [{"description": "pepper"}],
    })
    assert r.status_code == 201, r.text
    oid = r.json()["id"]
    await pay_deposit(client, cust_h, oid)
    return oid, r.json()


@pytest.mark.asyncio
async def test_profile_shows_real_ratings_and_reviews(client, db_session_factory):
    from app.auth.models import User
    from app.core.enums import OrderStatus
    from app.markets.models import Agent
    from app.orders.models import Order
    from app.ratings.models import AgentRating

    market_id = uuid.uuid4()
    _, agent_id = await _make_agent(client, db_session_factory, "+2348060000300", market_id)
    async with db_session_factory() as s:
        (await s.execute(select(User).where(User.id == agent_id))).scalar_one().full_name = "Ada Obi"
        (await s.execute(select(Agent).where(Agent.user_id == agent_id))).scalar_one().verified_at = datetime.now(timezone.utc)
        someone = uuid.uuid4()
        for stars, comment in [(5, "Picked the best tomatoes"), (4, None), (3, "A bit slow")]:
            past = Order(customer_id=someone, agent_id=agent_id, market_id=market_id, status=OrderStatus.DELIVERED)
            s.add(past)
            await s.flush()
            s.add(AgentRating(order_id=past.id, agent_id=agent_id, customer_id=someone, stars=stars, comment=comment))
        await s.commit()

    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348060000301')}"}
    oid, _ = await _order(client, cust_h, market_id)
    body = (await client.get(f"/orders/{oid}/proposed-agent", headers=cust_h)).json()
    assert body["full_name"] == "Ada Obi"
    assert body["verified"] is True
    assert body["rating"] == 4.0 and body["rating_count"] == 3
    assert body["orders_completed"] == 3
    # Only written reviews are shown (the 4-star one had no comment).
    assert {r["comment"] for r in body["reviews"]} == {"A bit slow", "Picked the best tomatoes"}
    assert "phone" not in body


@pytest.mark.asyncio
async def test_nobody_free_then_wait_and_get_told_when_an_agent_is(client, db_session_factory):
    from app.markets.models import Agent
    from app.orders import service as orders_service

    market_id = uuid.uuid4()
    _, agent_id = await _make_agent(client, db_session_factory, "+2348060000310", market_id)
    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348060000311')}"}
    oid, _ = await _order(client, cust_h, market_id)

    # The only agent goes busy, then the customer asks for another: nobody is free.
    async with db_session_factory() as s:
        (await s.execute(select(Agent).where(Agent.user_id == agent_id))).scalar_one().is_available = False
        await s.commit()
    body = (await client.post(f"/orders/{oid}/see-another-agent", headers=cust_h)).json()
    assert body["outcome"] == "none" and body["order"]["status"] == "draft"

    r = await client.post(f"/orders/{oid}/wait-for-agent", headers=cust_h)
    assert r.status_code == 200, r.text
    assert r.json()["agent_wait_since"] is not None

    # Still busy: the job finds nobody and changes nothing.
    async with db_session_factory() as s:
        assert await orders_service.match_waiting_orders(s) == 0
        await s.commit()

    # The agent is free again: the job proposes them and tells the customer.
    async with db_session_factory() as s:
        (await s.execute(select(Agent).where(Agent.user_id == agent_id))).scalar_one().is_available = True
        await s.commit()
    async with db_session_factory() as s:
        assert await orders_service.match_waiting_orders(s) == 1
        await s.commit()

    order = (await client.get(f"/orders/{oid}", headers=cust_h)).json()
    assert order["status"] == "proposed" and order["proposed_agent_id"] == str(agent_id)
    assert order["agent_wait_since"] is None
    notes = (await client.get("/notifications", headers=cust_h)).json()
    notes = notes["items"] if isinstance(notes, dict) else notes
    assert any(n["kind"] == "agent_found" and n["order_id"] == oid for n in notes)

    # Running the job again does nothing more.
    async with db_session_factory() as s:
        assert await orders_service.match_waiting_orders(s) == 0


@pytest.mark.asyncio
async def test_cannot_choose_an_agent_who_is_not_free(client, db_session_factory):
    market_id = uuid.uuid4()
    await _make_agent(client, db_session_factory, "+2348060000320", market_id)
    cust_h = {"Authorization": f"Bearer {await _login(client, '+2348060000321')}"}
    oid, _ = await _order(client, cust_h, market_id)
    r = await client.post(f"/orders/{oid}/choose-agent", headers=cust_h, json={"agent_id": str(uuid.uuid4())})
    assert r.status_code == 409
