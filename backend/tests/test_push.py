"""Push notifications: apps register a phone's Expo push token, and the worker
job sends each new notification to that person's phones once."""

import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import select

from app.notifications import push
from app.notifications import service as notif_service
from app.notifications.models import Notification, PushToken
from tests.test_applications_flow import _sign_in

TOKEN = "ExponentPushToken[abc123]"


@pytest.fixture
def expo(monkeypatch):
    """Plays Expo's push service: records what was sent, and says `gone` tokens are uninstalled."""
    state = {"sent": [], "gone": set()}

    def handler(request: httpx.Request) -> httpx.Response:
        batch = json.loads(request.content)
        state["sent"].extend(batch)
        data = [
            {"status": "error", "details": {"error": "DeviceNotRegistered"}} if m["to"] in state["gone"] else {"status": "ok", "id": "t"}
            for m in batch
        ]
        return httpx.Response(200, json={"data": data})

    monkeypatch.setattr(push, "_transport", httpx.MockTransport(handler))
    return state


async def _me(client, h):
    return (await client.get("/auth/me", headers=h)).json()["id"]


@pytest.mark.asyncio
async def test_new_notifications_reach_the_persons_phones_once(client, db_session_factory, expo):
    h = await _sign_in(client)
    r = await client.post("/notifications/push-token", headers=h, json={"token": TOKEN, "app": "hub", "platform": "android"})
    assert r.status_code == 204
    assert (await client.post("/notifications/push-token", headers=h, json={"token": "not-a-token", "app": "hub", "platform": "android"})).status_code == 422
    uid = await _me(client, h)

    import uuid as _uuid
    async with db_session_factory() as s:
        await notif_service.send(s, user_id=_uuid.UUID(uid), kind="application_approved", message="You're approved!")
        await s.commit()
    async with db_session_factory() as s:
        assert await push.send_pending(s) == 1
        await s.commit()
    assert [(m["to"], m["title"], m["body"]) for m in expo["sent"]] == [(TOKEN, "Qyka Hub", "You're approved!")]
    # Once only.
    async with db_session_factory() as s:
        assert await push.send_pending(s) == 0


@pytest.mark.asyncio
async def test_old_notifications_are_not_sent_late_and_uninstalled_phones_are_forgotten(client, db_session_factory, expo):
    h = await _sign_in(client)
    await client.post("/notifications/push-token", headers=h, json={"token": TOKEN, "app": "qyka", "platform": "android"})
    import uuid as _uuid
    uid = _uuid.UUID(await _me(client, h))
    async with db_session_factory() as s:
        s.add(Notification(user_id=uid, kind="offer", message="Old news", created_at=datetime.now(timezone.utc) - timedelta(hours=2)))
        s.add(Notification(user_id=uid, kind="offer", message="Fresh"))
        await s.commit()
    expo["gone"].add(TOKEN)
    async with db_session_factory() as s:
        assert await push.send_pending(s) == 1
        await s.commit()
    assert [m["body"] for m in expo["sent"]] == ["Fresh"]
    async with db_session_factory() as s:
        assert (await s.execute(select(PushToken))).scalars().all() == []


@pytest.mark.asyncio
async def test_signing_out_removes_the_phone(client, db_session_factory, expo):
    h = await _sign_in(client)
    await client.post("/notifications/push-token", headers=h, json={"token": TOKEN, "app": "qyka", "platform": "ios"})
    assert (await client.post("/notifications/push-token/remove", json={"token": TOKEN})).status_code == 204   # works signed out
    async with db_session_factory() as s:
        assert (await s.execute(select(PushToken))).scalars().all() == []
