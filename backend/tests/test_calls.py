"""LiveKit call tokens: participant-gated, room = order id."""

import uuid

import jwt as pyjwt
import pytest
from app.core.enums import AdminLevel
from sqlalchemy import select

PHONE_CUST = "+2348010000001"
PHONE_AGENT = "+2348020000002"
PHONE_OUTSIDER = "+2348030000003"


from tests.conftest import set_role


async def _login(client, phone):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    code = r.json()["dev_otp"]
    r = await client.post("/auth/verify-otp", json={"identifier": phone, "code": code})
    return r.json()["access_token"]


async def _setup_order(client, db_session_factory):
    from app.auth.models import User
    from app.core.enums import UserRole

    market_id = uuid.uuid4()
    cust_token = await _login(client, PHONE_CUST)
    agent_token = await _login(client, PHONE_AGENT)

    async with db_session_factory() as s:
        agent_user = (
            await s.execute(select(User).where(User.phone == PHONE_AGENT))
        ).scalar_one()
        await set_role(s, agent_user, UserRole.AGENT)
        cust_user = (
            await s.execute(select(User).where(User.phone == PHONE_CUST))
        ).scalar_one()
        await set_role(s, cust_user, UserRole.ADMIN)
        cust_user.admin_level = AdminLevel.OWNER
        await s.commit()
        agent_user_id = agent_user.id

    admin_headers = {"Authorization": f"Bearer {cust_token}"}
    agent_headers = {"Authorization": f"Bearer {agent_token}"}

    r = await client.post(
        "/orders", headers=admin_headers,
        json={"market_id": str(market_id), "items": [{"description": "pepper"}]},
    )
    order_id = r.json()["id"]
    r = await client.post(
        f"/orders/{order_id}/assign-agent", headers=admin_headers,
        json={"agent_id": str(agent_user_id)},
    )
    assert r.status_code == 200, r.text

    return order_id, admin_headers, agent_headers


@pytest.mark.asyncio
async def test_participant_gets_a_valid_token(client, db_session_factory, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "livekit_url", "wss://fake.livekit.cloud")
    monkeypatch.setattr(settings, "livekit_api_key", "fake_key")
    monkeypatch.setattr(settings, "livekit_api_secret", "fake_secret_long_enough_1234")

    order_id, cust_headers, agent_headers = await _setup_order(client, db_session_factory)

    r = await client.post(f"/calls/{order_id}/token", headers=cust_headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["url"] == "wss://fake.livekit.cloud"
    assert data["room"] == order_id

    decoded = pyjwt.decode(
        data["token"], "fake_secret_long_enough_1234", algorithms=["HS256"]
    )
    assert decoded["video"]["room"] == order_id
    assert decoded["video"]["roomJoin"] is True
    assert decoded["iss"] == "fake_key"

    # The agent gets a token for the SAME room, so they land in one call.
    r = await client.post(f"/calls/{order_id}/token", headers=agent_headers)
    assert r.status_code == 200, r.text
    assert r.json()["room"] == order_id


@pytest.mark.asyncio
async def test_non_participant_forbidden(client, db_session_factory, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "livekit_url", "wss://fake.livekit.cloud")
    monkeypatch.setattr(settings, "livekit_api_key", "fake_key")
    monkeypatch.setattr(settings, "livekit_api_secret", "fake_secret_long_enough_1234")

    order_id, _cust_headers, _agent_headers = await _setup_order(client, db_session_factory)
    outsider_token = await _login(client, PHONE_OUTSIDER)
    outsider_headers = {"Authorization": f"Bearer {outsider_token}"}

    r = await client.post(f"/calls/{order_id}/token", headers=outsider_headers)
    assert r.status_code == 403, r.text


@pytest.mark.asyncio
async def test_returns_503_when_livekit_not_configured(client, db_session_factory, monkeypatch):
    # Force the unconfigured state explicitly - don't rely on .env actually
    # lacking these (it now has real LiveKit Cloud credentials).
    from app.core.config import settings
    monkeypatch.setattr(settings, "livekit_url", "")
    monkeypatch.setattr(settings, "livekit_api_key", "")
    monkeypatch.setattr(settings, "livekit_api_secret", "")

    order_id, cust_headers, _agent_headers = await _setup_order(client, db_session_factory)
    r = await client.post(f"/calls/{order_id}/token", headers=cust_headers)
    assert r.status_code == 503, r.text


def _livekit(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "livekit_url", "wss://fake.livekit.cloud")
    monkeypatch.setattr(settings, "livekit_api_key", "fake_key")
    monkeypatch.setattr(settings, "livekit_api_secret", "fake_secret_long_enough_1234")


def _no_push(monkeypatch):
    """Capture the instant 'X is calling' pushes instead of sending them."""
    from app.notifications import push
    sent = []

    async def fake(tokens, **kw):
        sent.append(kw)
    monkeypatch.setattr(push, "send_now", fake)
    return sent


@pytest.mark.asyncio
async def test_call_rings_then_is_answered_and_ended(client, db_session_factory, monkeypatch):
    _livekit(monkeypatch)
    sent = _no_push(monkeypatch)
    order_id, cust, agent = await _setup_order(client, db_session_factory)

    r = await client.post(f"/calls/{order_id}/start", headers=cust)
    assert r.status_code == 200, r.text
    body = r.json()
    call_id = body["call"]["id"]
    assert body["call"]["status"] == "ringing" and body["call"]["outgoing"] is True
    assert body["room"] == order_id and body["token"]
    assert len(sent) == 1 and sent[0]["data"] == {"kind": "call", "call_id": call_id, "order_id": order_id}

    # The agent's app sees it ringing, with who's calling (never their number).
    r = await client.get("/calls/incoming", headers=agent)
    inc = r.json()["call"]
    assert inc["id"] == call_id and inc["outgoing"] is False
    assert "phone" not in inc["other"]

    # Only the person being rung can answer.
    assert (await client.post(f"/calls/{call_id}/answer", headers=cust)).status_code == 403
    r = await client.post(f"/calls/{call_id}/answer", headers=agent)
    assert r.status_code == 200 and r.json()["call"]["status"] == "active" and r.json()["room"] == order_id

    # The caller's app sees it answered; nothing's ringing any more.
    assert (await client.get(f"/calls/{call_id}", headers=cust)).json()["call"]["status"] == "active"
    assert (await client.get("/calls/incoming", headers=agent)).json()["call"] is None

    r = await client.post(f"/calls/{call_id}/end", headers=cust)
    assert r.json()["call"]["status"] == "ended"


@pytest.mark.asyncio
async def test_declined_and_missed_calls(client, db_session_factory, monkeypatch):
    _livekit(monkeypatch)
    _no_push(monkeypatch)
    order_id, cust, agent = await _setup_order(client, db_session_factory)

    call_id = (await client.post(f"/calls/{order_id}/start", headers=cust)).json()["call"]["id"]
    r = await client.post(f"/calls/{call_id}/end", headers=agent)
    assert r.json()["call"]["status"] == "declined"

    # The caller gives up before it's answered: a missed call, and the agent is told.
    call_id = (await client.post(f"/calls/{order_id}/start", headers=cust)).json()["call"]["id"]
    r = await client.post(f"/calls/{call_id}/end", headers=cust)
    assert r.json()["call"]["status"] == "missed"
    notes = (await client.get("/notifications", headers=agent)).json()
    items = notes["items"] if isinstance(notes, dict) else notes
    assert any(n["kind"] == "call_missed" for n in items)


@pytest.mark.asyncio
async def test_ringing_goes_stale_and_both_calling_at_once_connects(client, db_session_factory, monkeypatch):
    _livekit(monkeypatch)
    _no_push(monkeypatch)
    order_id, cust, agent = await _setup_order(client, db_session_factory)

    # Nobody answers: after the ring time it counts as missed.
    call_id = (await client.post(f"/calls/{order_id}/start", headers=cust)).json()["call"]["id"]
    from datetime import datetime, timedelta, timezone
    from app.calls.models import Call
    async with db_session_factory() as s:
        c = await s.get(Call, uuid.UUID(call_id))
        c.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
        await s.commit()
    assert (await client.get("/calls/incoming", headers=agent)).json()["call"] is None
    assert (await client.get(f"/calls/{call_id}", headers=cust)).json()["call"]["status"] == "missed"

    # The customer rings, and the agent taps call at the same moment: that answers the customer's call.
    call_id = (await client.post(f"/calls/{order_id}/start", headers=cust)).json()["call"]["id"]
    r = await client.post(f"/calls/{order_id}/start", headers=agent)
    assert r.json()["call"]["id"] == call_id and r.json()["call"]["status"] == "active"


@pytest.mark.asyncio
async def test_outsider_cannot_start_or_see_a_call(client, db_session_factory, monkeypatch):
    _livekit(monkeypatch)
    _no_push(monkeypatch)
    order_id, cust, _agent = await _setup_order(client, db_session_factory)
    call_id = (await client.post(f"/calls/{order_id}/start", headers=cust)).json()["call"]["id"]
    outsider = {"Authorization": f"Bearer {await _login(client, PHONE_OUTSIDER)}"}
    assert (await client.post(f"/calls/{order_id}/start", headers=outsider)).status_code == 403
    assert (await client.get(f"/calls/{call_id}", headers=outsider)).status_code == 404
    assert (await client.post(f"/calls/{call_id}/answer", headers=outsider)).status_code == 404


@pytest.mark.asyncio
async def test_video_call_tells_the_other_phone(client, db_session_factory, monkeypatch):
    _livekit(monkeypatch)
    sent = _no_push(monkeypatch)
    order_id, cust, agent = await _setup_order(client, db_session_factory)

    r = await client.post(f"/calls/{order_id}/start", headers=cust, json={"video": True})
    assert r.status_code == 200, r.text
    assert r.json()["call"]["video"] is True
    assert "video calling" in sent[0]["title"]
    assert (await client.get("/calls/incoming", headers=agent)).json()["call"]["video"] is True

    # The caller gives up: the agent is told it was a video call.
    call_id = r.json()["call"]["id"]
    await client.post(f"/calls/{call_id}/end", headers=cust)
    notes = (await client.get("/notifications", headers=agent)).json()
    items = notes["items"] if isinstance(notes, dict) else notes
    assert any("Missed video call" in n["message"] for n in items)

    # Older apps send nothing extra: still a voice call.
    r = await client.post(f"/calls/{order_id}/start", headers=cust)
    assert r.json()["call"]["video"] is False
    assert "video" not in sent[1]["title"]
