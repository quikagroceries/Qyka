"""The owners' daily waitlist email (waitlist/digest.py)."""

import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.core.config import settings
from app.core.enums import AdminLevel, UserRole, UserStatus
from app.notifications import delivery
from app.waitlist.digest import send_daily_digest
from tests.conftest import add_user

LAGOS = timezone(timedelta(hours=1))
MORNING = datetime(2026, 12, 10, 9, 0, tzinfo=LAGOS)


@pytest.fixture
def emails(monkeypatch):
    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"id": "msg_1"})

    monkeypatch.setattr(settings, "email_api_key", "re_test")
    monkeypatch.setattr(delivery, "_transport", httpx.MockTransport(handler))
    return sent


async def _setup(client, db_session_factory):
    async with db_session_factory() as s:
        await add_user(s, UserRole.ADMIN, customer=False, email="owner@qyka.com", admin_level=AdminLevel.OWNER, status=UserStatus.ACTIVE)
        await add_user(s, UserRole.ADMIN, customer=False, email="support@qyka.com", admin_level=AdminLevel.SUPPORT, status=UserStatus.ACTIVE)
        await s.commit()
    for contact, name, city, role in (("0803 555 2001", "Ada Obi", "Ibadan", "agent"), ("tunde@example.com", "Tunde", "Lagos", "customer")):
        assert (await client.post("/waitlist", json={"contact": contact, "name": name, "city": city, "role": role})).status_code == 204


async def _run(db_session_factory, now):
    async with db_session_factory() as s:
        n = await send_daily_digest(s, now=now)
        await s.commit()
        return n


@pytest.mark.asyncio
async def test_owners_get_new_signups_once_a_day_from_8am(client, db_session_factory, emails):
    await _setup(client, db_session_factory)

    assert await _run(db_session_factory, MORNING.replace(hour=7)) == 0      # too early
    assert emails == []

    assert await _run(db_session_factory, MORNING) == 2
    assert [e["to"] for e in emails] == [["owner@qyka.com"]]                 # owners only, not support
    assert emails[0]["subject"] == "Qyka waitlist: 2 new sign-ups"
    assert "Ada Obi" in emails[0]["text"] and "Agent" in emails[0]["text"] and "Ibadan" in emails[0]["text"]

    # Same day again (e.g. the worker restarted): nothing more, even with someone new.
    assert (await client.post("/waitlist", json={"contact": "c@example.com", "name": "Chi", "city": "Ibadan", "role": "rider"})).status_code == 204
    assert await _run(db_session_factory, MORNING + timedelta(hours=3)) == 0
    # Next morning: only the new person.
    assert await _run(db_session_factory, MORNING + timedelta(days=1)) == 1
    assert emails[-1]["subject"] == "Qyka waitlist: 1 new sign-up"
    # A quiet day sends nothing.
    assert await _run(db_session_factory, MORNING + timedelta(days=2)) == 0
    assert len(emails) == 2


@pytest.mark.asyncio
async def test_a_failed_email_keeps_the_signups_for_next_time(client, db_session_factory, monkeypatch):
    await _setup(client, db_session_factory)
    monkeypatch.setattr(settings, "email_api_key", "re_test")
    monkeypatch.setattr(delivery, "_transport", httpx.MockTransport(lambda r: httpx.Response(500)))
    assert await _run(db_session_factory, MORNING) == 0

    sent = []
    monkeypatch.setattr(delivery, "_transport", httpx.MockTransport(lambda r: sent.append(1) or httpx.Response(200, json={})))
    assert await _run(db_session_factory, MORNING + timedelta(hours=1)) == 2
    assert sent == [1]
