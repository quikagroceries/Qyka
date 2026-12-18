"""WhatsApp order updates (notifications/whatsapp.py): only to customers who said yes, WhatsApp first and the SMS held
back, the SMS sent after all when Meta reports a failure, and a number that isn't on WhatsApp going straight to SMS."""

import hashlib
import hmac
import json
import uuid

import httpx
import pytest
from sqlalchemy import select

from app.auth.models import User
from app.core.config import settings
from app.core.enums import UserRole, UserStatus
from app.notifications import delivery, whatsapp
from app.notifications import service as notif_service
from app.notifications.models import WhatsAppMessage
from tests.conftest import add_user
from tests.test_admin import _login

SECRET = "test_app_secret"


@pytest.fixture
def providers(monkeypatch):
    """WhatsApp configured; every request to Meta, Resend or Termii captured instead of sent."""
    sent = []
    state = {"meta_status": 200}

    def handler(request):
        body = json.loads(request.content)
        sent.append((str(request.url), body))
        if str(request.url).endswith("/messages"):
            if state["meta_status"] >= 400:
                return httpx.Response(state["meta_status"], json={"error": {"message": "bad"}})
            return httpx.Response(200, json={"messages": [{"id": f"wamid.{uuid.uuid4().hex}"}]})
        return httpx.Response(200, json={"id": "msg_1"})

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(delivery, "_transport", transport)
    monkeypatch.setattr(whatsapp, "_transport", transport)
    monkeypatch.setattr(settings, "whatsapp_access_token", "token")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "12345")
    monkeypatch.setattr(settings, "whatsapp_app_secret", SECRET)
    monkeypatch.setattr(settings, "whatsapp_verify_token", "verify-me")
    monkeypatch.setattr(settings, "sms_api_key", "sms-key")
    return sent, state


def _wa(sent):
    return [b for url, b in sent if url.endswith("/messages")]


def _sms(sent):
    return [b for url, b in sent if url.endswith("/api/sms/send")]


async def _customer(db_session_factory, **fields):
    async with db_session_factory() as s:
        u = await add_user(s, UserRole.CUSTOMER, phone=f"+23480{uuid.uuid4().int % 10**8:08d}",
                           full_name="Ada Obi", status=UserStatus.ACTIVE, **fields)
        await s.commit()
        return u.id


async def _send(db_session_factory, user_id, kind, order_id=None):
    async with db_session_factory() as s:
        await notif_service.send(s, user_id=user_id, kind=kind, message=f"Your {kind}\nnow.", order_id=order_id)
        await s.commit()


def _signed(body: dict) -> tuple[bytes, dict]:
    raw = json.dumps(body).encode()
    sig = "sha256=" + hmac.new(SECRET.encode(), raw, hashlib.sha256).hexdigest()
    return raw, {"x-hub-signature-256": sig, "content-type": "application/json"}


def _status(wamid, status, code=None):
    st = {"id": wamid, "status": status}
    if code:
        st["errors"] = [{"code": code, "title": "x"}]
    return {"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages", "value": {"statuses": [st]}}]}]}


@pytest.mark.asyncio
async def test_opt_in_is_asked_once_and_kept(client):
    h = {"Authorization": f"Bearer {await _login(client, '08071119001')}"}
    assert (await client.get("/auth/me", headers=h)).json()["notification_preferences"]["whatsapp"] is None
    r = await client.patch("/auth/me/notification-preferences", headers=h, json={"whatsapp": True})
    assert r.json()["whatsapp"] is True
    # Changing another toggle leaves it alone.
    r = await client.patch("/auth/me/notification-preferences", headers=h, json={"offers": False})
    assert r.json()["whatsapp"] is True and r.json()["offers"] is False
    r = await client.patch("/auth/me/notification-preferences", headers=h, json={"whatsapp": False})
    assert r.json()["whatsapp"] is False


@pytest.mark.asyncio
async def test_whatsapp_first_and_the_sms_held_back(providers, db_session_factory):
    sent, _ = providers
    yes = await _customer(db_session_factory, whatsapp_updates=True)
    order_id = uuid.uuid4()
    await _send(db_session_factory, yes, "payment_due", order_id)

    [msg] = _wa(sent)
    assert msg["template"]["name"] == "qyka_order_update"
    params = [p["text"] for p in msg["template"]["components"][0]["parameters"]]
    # First name, the order's short id, the update with its line break flattened (Meta refuses them).
    assert params == ["Ada", str(order_id)[:8].upper(), "Your payment_due now."]
    assert msg["to"].startswith("23480")
    assert _sms(sent) == []
    async with db_session_factory() as s:
        row = (await s.execute(select(WhatsAppMessage).where(WhatsAppMessage.user_id == yes))).scalar_one()
        assert row.kind == "payment_due" and row.status == "sent"

    # A non-critical update goes on WhatsApp too; chat stays in the app.
    await _send(db_session_factory, yes, "item_unavailable", order_id)
    await _send(db_session_factory, yes, "agent_message", order_id)
    assert len(_wa(sent)) == 2 and _sms(sent) == []


@pytest.mark.asyncio
async def test_not_asked_or_said_no_gets_the_sms_as_before(providers, db_session_factory):
    sent, _ = providers
    for fields in ({}, {"whatsapp_updates": False}):
        uid = await _customer(db_session_factory, **fields)
        await _send(db_session_factory, uid, "out_for_delivery")
        await _send(db_session_factory, uid, "item_unavailable")
    assert _wa(sent) == []
    # Only the critical kind has an SMS, once per person.
    assert len(_sms(sent)) == 2


@pytest.mark.asyncio
async def test_meta_refusing_the_send_falls_back_to_sms_at_once(providers, db_session_factory):
    sent, state = providers
    state["meta_status"] = 400
    uid = await _customer(db_session_factory, whatsapp_updates=True)
    await _send(db_session_factory, uid, "out_for_delivery")
    assert len(_wa(sent)) == 1 and len(_sms(sent)) == 1


@pytest.mark.asyncio
async def test_webhook_failure_sends_the_sms_and_marks_the_number(providers, client, db_session_factory):
    sent, _ = providers
    uid = await _customer(db_session_factory, whatsapp_updates=True)
    await _send(db_session_factory, uid, "out_for_delivery")
    async with db_session_factory() as s:
        wamid = (await s.execute(select(WhatsAppMessage.wamid).where(WhatsAppMessage.user_id == uid))).scalar_one()

    # Unsigned or wrongly signed calls are refused.
    raw, headers = _signed(_status(wamid, "failed", 131026))
    assert (await client.post("/webhooks/whatsapp", content=raw, headers={"content-type": "application/json"})).status_code == 401
    assert (await client.post("/webhooks/whatsapp", content=raw, headers={**headers, "x-hub-signature-256": "sha256=00"})).status_code == 401
    assert _sms(sent) == []

    # Delivered, then a late "sent": never steps back.
    for st in ("delivered", "sent"):
        r, h = _signed(_status(wamid, st))
        assert (await client.post("/webhooks/whatsapp", content=r, headers=h)).status_code == 200
    async with db_session_factory() as s:
        assert (await s.execute(select(WhatsAppMessage.status).where(WhatsAppMessage.wamid == wamid))).scalar_one() == "delivered"

    # Then it fails: not on WhatsApp. The SMS goes now, once, and the number is marked.
    for _ in range(2):
        r, h = _signed(_status(wamid, "failed", 131026))
        assert (await client.post("/webhooks/whatsapp", content=r, headers=h)).status_code == 200
    assert len(_sms(sent)) == 1
    async with db_session_factory() as s:
        row = (await s.execute(select(WhatsAppMessage).where(WhatsAppMessage.wamid == wamid))).scalar_one()
        assert row.status == "failed" and row.error_code == 131026 and row.sms_fallback
        assert (await s.get(User, uid)).whatsapp_unreachable_at is not None

    # Later updates go straight to SMS, until they turn WhatsApp on again.
    await _send(db_session_factory, uid, "payment_due")
    assert len(_wa(sent)) == 1 and len(_sms(sent)) == 2


@pytest.mark.asyncio
async def test_webhook_setup_check(providers, client):
    q = {"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "12345"}
    r = await client.get("/webhooks/whatsapp", params=q)
    assert r.status_code == 200 and r.text == "12345"
    r = await client.get("/webhooks/whatsapp", params={**q, "hub.verify_token": "wrong"})
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_nothing_sent_when_whatsapp_is_not_set_up(providers, monkeypatch, db_session_factory):
    sent, _ = providers
    monkeypatch.setattr(settings, "whatsapp_access_token", "")
    uid = await _customer(db_session_factory, whatsapp_updates=True)
    await _send(db_session_factory, uid, "out_for_delivery")
    assert _wa(sent) == [] and len(_sms(sent)) == 1
