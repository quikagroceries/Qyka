"""A new stall waits for the market's Hub shopkeeper (or an admin) to confirm it before it can be paid
(stalls/service.py). Agents can only pay confirmed stalls: jit.service.payable_stall."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, update

from app.core.enums import AdminLevel, UserRole, UserStatus
from app.core.security import hash_password
from app.jit.models import Seller
from app.markets.models import Agent, Market
from app.notifications.models import Notification
from tests.conftest import add_user, make_hub, set_role, stall_photo

PHONE_AGENT = "+2348040000201"
ADMIN_EMAIL = "stalls@qyka.test"
ADMIN_PASSWORD = "test-admin-password"


def stall(name: str) -> dict:
    return {"name": name, "latitude": 6.455, "longitude": 3.384, "accuracy_m": 10,
            "account_number": "9012345678", "bank_code": "999992", "photo_ref": stall_photo(), "phone": "08031234567"}


async def _setup(client, db_session_factory, *, with_hub=True):
    from app.auth.models import User

    r = await client.post("/auth/request-otp", json={"identifier": PHONE_AGENT})
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE_AGENT, "code": r.json()["dev_otp"]})
    agent_h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    async with db_session_factory() as s:
        agent = (await s.execute(select(User).where(User.phone == PHONE_AGENT))).scalar_one()
        await set_role(s, agent, UserRole.AGENT)
        market = Market(name="Balogun", city="Lagos", state="Lagos")
        other = Market(name="Elsewhere", city="Lagos", state="Lagos")
        s.add_all([market, other])
        await s.flush()
        s.add(Agent(user_id=agent.id, assigned_market_id=market.id, is_available=True))
        admin = await add_user(
            s, UserRole.ADMIN, customer=False, email=ADMIN_EMAIL, password_hash=hash_password(ADMIN_PASSWORD),
            admin_level=AdminLevel.OWNER, status=UserStatus.ACTIVE, is_email_verified=True,
        )
        await s.commit()
        ids = dict(agent=agent.id, market=market.id, other=other.id, admin=admin.id)
    r = await client.post("/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    admin_h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    hub_h = None
    if with_hub:
        hub_h, _ = await make_hub(client, db_session_factory, ids["market"])
    return agent_h, hub_h, admin_h, ids


async def _notes(db_session_factory, user_id, kind):
    async with db_session_factory() as s:
        rows = (await s.execute(select(Notification).where(Notification.user_id == user_id, Notification.kind == kind))).scalars().all()
        return [n.message for n in rows]


async def _status(client, agent_h, market_id, stall_id):
    r = await client.get(f"/markets/{market_id}/stalls", headers=agent_h)
    return next(v for v in r.json() if v["id"] == stall_id)


@pytest.mark.asyncio
async def test_the_hub_is_asked_confirms_and_the_agent_can_then_pay(client, db_session_factory):
    from app.hubs.models import Hub
    from app.jit import service as jit_service

    agent_h, hub_h, _admin_h, ids = await _setup(client, db_session_factory)
    r = await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Mama Chidinma"))
    assert r.status_code == 201, r.text
    sid = r.json()["id"]

    async with db_session_factory() as s:
        shopkeeper_id = (await s.execute(select(Hub.user_id))).scalar_one()
    assert any("Mama Chidinma" in m for m in await _notes(db_session_factory, shopkeeper_id, "stall_review"))
    assert any("Waiting for Test Hub" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))

    # The hub sees it waiting, with the photo and the account's name (not the full number).
    r = await client.get("/hubs/me/stalls", headers=hub_h)
    assert r.status_code == 200, r.text
    row = next(v for v in r.json() if v["id"] == sid)
    assert row["status"] == "pending" and row["photo_ref"] and row["account_last4"] == "5678"
    assert row["registered_by"] and "account_number" not in row

    # Not payable yet.
    async with db_session_factory() as s:
        with pytest.raises(Exception):
            await jit_service.payable_stall(s, seller_id=uuid.UUID(sid), market_id=ids["market"])

    r = await client.post(f"/hubs/me/stalls/{sid}/confirm", headers=hub_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "confirmed" and r.json()["decided_by"]
    assert (await _status(client, agent_h, ids["market"], sid))["status"] == "confirmed"
    assert any("confirmed. You can pay it now" in m for m in await _notes(db_session_factory, ids["agent"], "stall_decided"))
    assert any("confirmed the stall Mama Chidinma" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))
    async with db_session_factory() as s:
        assert (await jit_service.payable_stall(s, seller_id=uuid.UUID(sid), market_id=ids["market"])).name == "Mama Chidinma"

    # Decided once only.
    assert (await client.post(f"/hubs/me/stalls/{sid}/reject", headers=hub_h, json={"note": "x"})).status_code == 409


@pytest.mark.asyncio
async def test_turning_down_needs_a_reason_and_the_agent_sees_it(client, db_session_factory):
    agent_h, hub_h, _admin_h, ids = await _setup(client, db_session_factory)
    sid = (await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Friend's shop"))).json()["id"]

    r = await client.post(f"/hubs/me/stalls/{sid}/reject", headers=hub_h, json={"note": "  "})
    assert r.status_code == 422
    r = await client.post(f"/hubs/me/stalls/{sid}/reject", headers=hub_h, json={"note": "No stall like this in the market"})
    assert r.status_code == 200, r.text
    row = await _status(client, agent_h, ids["market"], sid)
    assert row["status"] == "rejected" and row["decision_note"] == "No stall like this in the market"
    assert any("No stall like this" in m for m in await _notes(db_session_factory, ids["agent"], "stall_decided"))


@pytest.mark.asyncio
async def test_a_hub_only_decides_its_own_market_and_nobody_confirms_their_own_stall(client, db_session_factory):
    from app.hubs.models import Hub

    agent_h, hub_h, _admin_h, ids = await _setup(client, db_session_factory)
    other_h, _ = await make_hub(client, db_session_factory, ids["other"], phone="+2348055500009")
    sid = (await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Pepper Mama"))).json()["id"]

    assert (await client.post(f"/hubs/me/stalls/{sid}/confirm", headers=other_h)).status_code == 404
    assert all(v["id"] != sid for v in (await client.get("/hubs/me/stalls", headers=other_h)).json())

    # As if the shopkeeper had registered it themselves (someone holding both roles).
    async with db_session_factory() as s:
        hub = (await s.execute(select(Hub).where(Hub.market_id == ids["market"]))).scalar_one()
        await s.execute(update(Seller).where(Seller.id == uuid.UUID(sid)).values(created_by=hub.user_id))
        await s.commit()
    assert (await client.post(f"/hubs/me/stalls/{sid}/confirm", headers=hub_h)).status_code == 403


@pytest.mark.asyncio
async def test_with_no_hub_admins_are_asked_and_can_confirm(client, db_session_factory):
    agent_h, _hub_h, admin_h, ids = await _setup(client, db_session_factory, with_hub=False)
    sid = (await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Iya Risi"))).json()["id"]
    assert any("no hub: please confirm" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))

    r = await client.get("/admin/stalls", headers=admin_h)
    assert [v["status"] for v in r.json() if v["id"] == sid] == ["pending"]
    assert (await client.post(f"/admin/stalls/{sid}/confirm", headers=agent_h)).status_code == 403
    r = await client.post(f"/admin/stalls/{sid}/confirm", headers=admin_h)
    assert r.status_code == 200, r.text
    assert (await _status(client, agent_h, ids["market"], sid))["status"] == "confirmed"


@pytest.mark.asyncio
async def test_a_stall_the_hub_leaves_waiting_goes_to_admins_once(client, db_session_factory):
    from app.stalls import service as stalls_service

    agent_h, _hub_h, _admin_h, ids = await _setup(client, db_session_factory)
    sid = (await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Slow Stall"))).json()["id"]

    async with db_session_factory() as s:
        assert await stalls_service.escalate_waiting(s) == 0  # just registered: the hub still has time
        await s.execute(update(Seller).where(Seller.name == "Slow Stall")
                        .values(created_at=datetime.now(timezone.utc) - timedelta(minutes=11)))
        await s.commit()
    async with db_session_factory() as s:
        assert await stalls_service.escalate_waiting(s) == 1
        await s.commit()
    async with db_session_factory() as s:
        assert await stalls_service.escalate_waiting(s) == 0  # told once
    assert any("waited over 10 minutes" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))
    assert sid


@pytest.mark.asyncio
async def test_a_stall_registered_outside_the_edges_goes_to_admins_only(client, db_session_factory):
    from app.markets.models import MarketOutline
    from app.markets import perimeter

    agent_h, hub_h, admin_h, ids = await _setup(client, db_session_factory)
    # The market walked: a small square round (6.455, 3.384); the stall is registered ~1 km away.
    async with db_session_factory() as s:
        d = 0.0005
        sq = [{"latitude": 6.455 + a, "longitude": 3.384 + b} for a, b in ((d, -d), (d, d), (-d, d), (-d, -d))]
        s.add(MarketOutline(market_id=ids["market"], points=sq, area_m2=12000))
        await s.commit()
    body = {**stall("Friend's shop"), "latitude": 6.464, "longitude": 3.384}
    r = await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["location_check"] == perimeter.OUTSIDE and r.json()["status"] == "pending"
    sid = r.json()["id"]

    # Admins are asked straight away; the Hub isn't asked, and can't confirm it.
    assert any("Needs your review" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))
    from app.hubs.models import Hub
    async with db_session_factory() as s:
        shopkeeper_id = (await s.execute(select(Hub.user_id).where(Hub.market_id == ids["market"]))).scalar_one()
    assert not any("Friend's shop" in m for m in await _notes(db_session_factory, shopkeeper_id, "stall_review"))
    r = await client.post(f"/hubs/me/stalls/{sid}/confirm", headers=hub_h)
    assert r.status_code == 403 and "An admin has to check" in r.text

    row = next(v for v in (await client.get("/admin/stalls", headers=admin_h)).json() if v["id"] == sid)
    assert row["location_check"] == "outside" and row["location_outside_m"] > 900
    assert (await client.post(f"/admin/stalls/{sid}/confirm", headers=admin_h)).status_code == 200


@pytest.mark.asyncio
async def test_rough_gps_is_saved_for_an_admin_but_a_faked_one_is_still_refused(client, db_session_factory):
    agent_h, _hub_h, _admin_h, ids = await _setup(client, db_session_factory)
    r = await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json={**stall("Under the roof"), "accuracy_m": 250})
    assert r.status_code == 201 and r.json()["location_check"] == "vague"
    r = await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json={**stall("Fake"), "location_mocked": True})
    assert r.status_code == 422 and "faked" in r.text


@pytest.mark.asyncio
async def test_the_hub_pins_where_a_stall_really_is(client, db_session_factory):
    from app.activity.models import ActivityEvent
    from app.markets.models import MarketOutline

    agent_h, hub_h, admin_h, ids = await _setup(client, db_session_factory)
    other_h, _ = await make_hub(client, db_session_factory, ids["other"], phone="+2348055500019")
    sid = (await client.post(f"/markets/{ids['market']}/vendors", headers=agent_h, json=stall("Pepper Mama"))).json()["id"]
    pin_url = f"/hubs/me/stalls/{sid}/pin"
    spot = {"latitude": 6.4552, "longitude": 3.3843, "accuracy_m": 8}

    # A rough reading, another market's hub, or a faked location: refused.
    r = await client.post(pin_url, headers=hub_h, json={**spot, "accuracy_m": 60})
    assert r.status_code == 422 and "only sure to about 60 m" in r.text
    assert (await client.post(pin_url, headers=other_h, json=spot)).status_code == 404
    r = await client.post(pin_url, headers=hub_h, json={**spot, "mocked": True})
    assert r.status_code == 422 and "faked" in r.text
    async with db_session_factory() as s:
        assert (await s.execute(select(ActivityEvent).where(ActivityEvent.kind == "stall.faked_pin"))).first() is not None

    # A good pin: kept, and it's now the stall's location for agents (the map, "Show on map").
    r = await client.post(pin_url, headers=hub_h, json=spot)
    assert r.status_code == 200, r.text
    assert r.json()["pinned_latitude"] == 6.4552 and r.json()["pinned_by"]
    row = await _status(client, agent_h, ids["market"], sid)
    assert (row["latitude"], row["longitude"], row["pinned"]) == (6.4552, 3.3843, True)

    # It shows in the Hub's list of every stall in its market, with its price count; pinning doesn't confirm it.
    listed = next(v for v in (await client.get("/hubs/me/market-stalls", headers=hub_h)).json() if v["id"] == sid)
    assert listed["status"] == "pending" and listed["price_count"] == 0 and listed["pinned_at"]

    # Pinned outside the walked edges: kept, and admins are told.
    async with db_session_factory() as s:
        d = 0.0005
        sq = [{"latitude": 6.455 + a, "longitude": 3.384 + b} for a, b in ((d, -d), (d, d), (-d, d), (-d, -d))]
        s.add(MarketOutline(market_id=ids["market"], points=sq, area_m2=12000))
        await s.commit()
    r = await client.post(pin_url, headers=hub_h, json={**spot, "latitude": 6.462})
    assert r.status_code == 200
    assert any("pinned Pepper Mama" in m and "outside" in m for m in await _notes(db_session_factory, ids["admin"], "stall_alert"))
