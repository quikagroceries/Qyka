"""The admin's activity log: every step of an order, jobs claimed and given
back, chat (text readable only by owners, audited), and where riders went while
on a job - never off duty. Old detail is pruned after 12 months."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.activity import routes as activity_routes
from app.activity.models import ActivityEvent, LocationPing
from app.admin.audit import AdminAuditLog
from tests.conftest import make_rider
from tests.test_admin_audit import _owner, _support
from tests.test_rider_jobs import _ready_order


async def _feed(client, h, **params):
    r = await client.get("/admin/activity", headers=h, params=params)
    assert r.status_code == 200, r.text
    return r.json()["events"]


@pytest.mark.asyncio
async def test_an_orders_whole_story_is_logged_with_who_did_it(client, db_session_factory, monkeypatch):
    oid, market_id, agent_h, _, hub_h = await _ready_order(client, db_session_factory, monkeypatch)
    rider = await make_rider(client, db_session_factory, market_id, phone="+2348066600001")
    assert (await client.post(f"/riders/jobs/{oid}/claim", headers=rider)).status_code == 200
    assert (await client.post(f"/riders/jobs/{oid}/release", headers=rider)).status_code == 200

    support = await _support(client, db_session_factory)
    events = await _feed(client, support, order_id=oid)
    story = [(e["kind"], e["summary"]) for e in reversed(events)]
    for expected in [("order.status", "Dropped at the hub"), ("order.status", "Checked in at the hub"),
                     ("order.status", "Ready for a rider"), ("job.claimed", "Rider claimed the delivery"),
                     ("job.released", "Rider gave the delivery back")]:
        assert expected in story, (expected, story)
    claim = next(e for e in events if e["kind"] == "job.claimed")
    assert claim["actor_role"] == "rider" and claim["actor_name"]
    drop = next(e for e in events if e["summary"] == "Dropped at the hub")
    assert drop["actor_role"] == "agent"

    # One person's story: the rider's claim and release show up under them.
    me = (await client.get("/auth/me", headers=rider)).json()["id"]
    mine = {e["kind"] for e in await _feed(client, support, person=me)}
    assert {"job.claimed", "job.released"} <= mine


@pytest.mark.asyncio
async def test_chat_is_logged_without_text_and_only_owners_read_it(client, db_session_factory, monkeypatch):
    oid, *_ , agent_h, admin_h, _items = (await _ready_order_with_chat(client, db_session_factory, monkeypatch))
    support = await _support(client, db_session_factory)
    owner = await _owner(client, db_session_factory)
    events = await _feed(client, support, order_id=oid, kind="chat.")
    assert events and all("Kilo of pepper" not in e["summary"] for e in events)

    assert (await client.get(f"/admin/orders/{oid}/chat", headers=support)).status_code == 403
    r = await client.get(f"/admin/orders/{oid}/chat", headers=owner)
    assert r.status_code == 200 and any(m["text"] == "Kilo of pepper is ₦1,500" for m in r.json()["messages"])
    async with db_session_factory() as s:
        assert (await s.execute(select(AdminAuditLog).where(AdminAuditLog.action == "chat.view"))).scalars().first() is not None


async def _ready_order_with_chat(client, db_session_factory, monkeypatch):
    oid, market_id, agent_h, admin_h, hub_h = await _ready_order(client, db_session_factory, monkeypatch)
    r = await client.post(f"/orders/{oid}/messages", headers=agent_h, json={"text": "Kilo of pepper is ₦1,500"})
    assert r.status_code == 201, r.text
    return oid, market_id, agent_h, admin_h, hub_h


@pytest.mark.asyncio
async def test_location_is_kept_only_during_a_job(client, db_session_factory, monkeypatch):
    oid, market_id, *_ = await _ready_order(client, db_session_factory, monkeypatch)
    rider = await make_rider(client, db_session_factory, market_id, phone="+2348066600001")
    spot = {"latitude": 6.6, "longitude": 3.4, "accuracy": 12}

    # Off a job: accepted, but nothing is kept.
    assert (await client.post("/activity/location", headers=rider, json=spot)).status_code == 204
    async with db_session_factory() as s:
        assert (await s.execute(select(LocationPing))).scalars().all() == []

    await client.post(f"/riders/jobs/{oid}/claim", headers=rider)
    assert (await client.post("/activity/location", headers=rider, json=spot)).status_code == 204
    assert (await client.post("/activity/location", headers=rider, json={**spot, "latitude": 6.61})).status_code == 204  # too soon: skipped
    async with db_session_factory() as s:
        pings = (await s.execute(select(LocationPing))).scalars().all()
        assert len(pings) == 1 and str(pings[0].order_id) == oid

    me = (await client.get("/auth/me", headers=rider)).json()["id"]
    assert (await client.get("/admin/locations", headers=await _support(client, db_session_factory), params={"user_id": me})).status_code == 403
    r = await client.get("/admin/locations", headers=await _owner(client, db_session_factory), params={"user_id": me})
    assert r.status_code == 200 and [(p["latitude"], p["order_id"]) for p in r.json()["points"]] == [(6.6, oid)]


@pytest.mark.asyncio
async def test_detail_older_than_twelve_months_is_pruned(db_session_factory):
    import uuid
    old = datetime.now(timezone.utc) - timedelta(days=400)
    async with db_session_factory() as s:
        s.add(ActivityEvent(kind="x", summary="old", at=old))
        s.add(ActivityEvent(kind="x", summary="new"))
        s.add(LocationPing(user_id=uuid.uuid4(), role="rider", latitude=1, longitude=1, at=old))
        await s.commit()
    async with db_session_factory() as s:
        assert await activity_routes.prune(s) == 2
        await s.commit()
    async with db_session_factory() as s:
        assert [e.summary for e in (await s.execute(select(ActivityEvent).where(ActivityEvent.kind == "x"))).scalars()] == ["new"]
