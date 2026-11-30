"""An agent asking to move to another market, and an admin deciding."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.enums import OrderStatus
from app.market_changes.models import MarketChangeRequest
from app.markets.models import Agent
from app.notifications.models import Notification
from app.orders.models import Order
from tests.test_admin_agents import _agent
from tests.test_admin_audit import _entries
from tests.test_admin_ops import _market, _owner, _sign_in

URL = "/agent/market-change"


async def _setup(client, db_session_factory, phone="+2348066600001"):
    home = await _market(db_session_factory, "Home Market")
    away = await _market(db_session_factory, "Away Market")
    headers, agent_id = await _agent(client, db_session_factory, home, phone)
    return headers, agent_id, home, away, await _owner(client, db_session_factory)


async def _assigned(db_session_factory, agent_id):
    async with db_session_factory() as s:
        return (await s.execute(select(Agent).where(Agent.user_id == agent_id))).scalar_one().assigned_market_id


@pytest.mark.asyncio
async def test_a_request_is_reviewed_approved_and_moves_the_agent(client, db_session_factory):
    headers, agent_id, home, away, owner = await _setup(client, db_session_factory)

    st = (await client.get(URL, headers=headers)).json()
    assert st["current_market"]["name"] == "Home Market" and st["can_request"] is True and st["open_request"] is None

    r = await client.post(URL, headers=headers, json={"market_id": str(away), "reason": "I moved closer to Away Market"})
    assert r.status_code == 201, r.text
    st = r.json()
    assert st["open_request"]["to_market"]["name"] == "Away Market" and st["can_request"] is False
    assert "waiting" in st["blocked_reason"]

    # One open request at a time.
    again = await client.post(URL, headers=headers, json={"market_id": str(away), "reason": "Asking twice here"})
    assert again.status_code == 409

    # The admin sees who is asking, and how both markets are covered.
    (row,) = (await client.get("/admin/market-changes?status=pending", headers=owner)).json()
    assert row["agent_name"] == "Chidi Eze" and row["from_market"]["name"] == "Home Market"
    assert row["from_coverage"]["agents"] == 1 and row["to_coverage"]["agents"] == 0

    r = await client.post(f"/admin/market-changes/{row['id']}/approve", headers=owner, json={"note": "Welcome to Away"})
    assert r.status_code == 200, r.text
    assert await _assigned(db_session_factory, agent_id) == away                  # the move was made
    assert [e.action for e in await _entries(db_session_factory, "agent.market_change.approve")]

    async with db_session_factory() as s:
        notes = (await s.execute(select(Notification).where(Notification.user_id == agent_id))).scalars().all()
    assert any("approved" in n.message and "Away Market" in n.message for n in notes)

    # Cooldown: a decision starts a wait before the next ask.
    st = (await client.get(URL, headers=headers)).json()
    assert st["can_request"] is False and st["can_request_after"] and "again on" in st["blocked_reason"]
    assert st["last_decision"]["status"] == "approved"
    blocked = await client.post(URL, headers=headers, json={"market_id": str(home), "reason": "Back again already"})
    assert blocked.status_code == 409

    # ...which ends after the cooldown.
    async with db_session_factory() as s:
        req = (await s.execute(select(MarketChangeRequest))).scalar_one()
        req.decided_at = datetime.now(timezone.utc) - timedelta(days=31)
        await s.commit()
    assert (await client.get(URL, headers=headers)).json()["can_request"] is True


@pytest.mark.asyncio
async def test_declining_needs_a_reason_the_agent_sees_and_also_starts_the_cooldown(client, db_session_factory):
    headers, agent_id, home, away, owner = await _setup(client, db_session_factory)
    await client.post(URL, headers=headers, json={"market_id": str(away), "reason": "Closer to my house"})
    (row,) = (await client.get("/admin/market-changes?status=pending", headers=owner)).json()

    assert (await client.post(f"/admin/market-changes/{row['id']}/decline", headers=owner, json={"note": ""})).status_code == 422
    r = await client.post(f"/admin/market-changes/{row['id']}/decline", headers=owner, json={"note": "Away already has enough agents"})
    assert r.status_code == 200, r.text
    assert await _assigned(db_session_factory, agent_id) == home                  # nothing moved

    st = (await client.get(URL, headers=headers)).json()
    assert st["last_decision"]["status"] == "declined" and st["last_decision"]["decision_note"] == "Away already has enough agents"
    assert st["can_request"] is False                                             # a decline starts the wait too
    async with db_session_factory() as s:
        notes = (await s.execute(select(Notification).where(Notification.user_id == agent_id))).scalars().all()
    assert any("declined" in n.message and "enough agents" in n.message for n in notes)

    # Already decided: can't be decided again.
    assert (await client.post(f"/admin/market-changes/{row['id']}/approve", headers=owner, json={})).status_code == 409


@pytest.mark.asyncio
async def test_withdrawing_a_request_is_not_a_decision_so_there_is_no_cooldown(client, db_session_factory):
    headers, _, _, away, _ = await _setup(client, db_session_factory)
    st = (await client.post(URL, headers=headers, json={"market_id": str(away), "reason": "Changed my mind soon"})).json()
    r = await client.post(f"{URL}/{st['open_request']['id']}/cancel", headers=headers)
    assert r.status_code == 200 and r.json()["can_request"] is True and r.json()["open_request"] is None


@pytest.mark.asyncio
async def test_the_rules_that_refuse_a_request(client, db_session_factory):
    headers, agent_id, home, away, owner = await _setup(client, db_session_factory)
    ask = lambda market, reason="A fair reason here": client.post(URL, headers=headers, json={"market_id": str(market), "reason": reason})

    assert (await ask(home)).status_code == 409                                   # already covers it
    assert (await ask(uuid.uuid4())).status_code == 404                           # no such market
    assert (await ask(away, "no")).status_code == 422                             # a reason is required

    # Not while an order is in progress.
    async with db_session_factory() as s:
        s.add(Order(customer_id=uuid.uuid4(), market_id=home, agent_id=agent_id, status=OrderStatus.SHOPPING))
        await s.commit()
    busy = await ask(away)
    assert busy.status_code == 409 and "order" in busy.json()["detail"]
    assert (await client.get(URL, headers=headers)).json()["can_request"] is False


@pytest.mark.asyncio
async def test_only_agents_ask_and_only_admins_decide(client, db_session_factory):
    customer = await _sign_in(client, "+2348066600099")
    assert (await client.get(URL, headers=customer)).status_code == 403
    assert (await client.get("/admin/market-changes", headers=customer)).status_code == 403
    assert (await client.post(f"/admin/market-changes/{uuid.uuid4()}/approve", headers=customer, json={})).status_code == 403
