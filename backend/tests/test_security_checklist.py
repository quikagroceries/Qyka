"""The security promises, as tests that fail loudly if someone breaks one later.

Most are covered where they live (test_roles, test_applications_flow, test_sessions,
test_production_setup); these are the cross-cutting ones."""

import pytest

from app.main import app
from tests.test_admin_ops import _owner
from tests.test_roles import _guards

# Every action only an agent may take, wherever it lives in the API (orders, jit, delivery...).
AGENT_ACTIONS = [
    ("POST", "/orders/{order_id}/start-shopping"),
    ("POST", "/orders/{order_id}/finish-shopping"),
    ("POST", "/orders/{order_id}/release"),
    ("POST", "/orders/{order_id}/items/{item_id}/unavailable"),
    ("POST", "/orders/{order_id}/items/{item_id}/request-overage"),
    ("POST", "/jit/orders/{order_id}/pay-vendor"),
    ("POST", "/delivery/orders/{order_id}/drop-at-hub"),
    ("POST", "/delivery/orders/{order_id}/packing-photos"),
    ("PATCH", "/markets/agents/me/duty"),
    ("PATCH", "/agent/availability"),
]
# The last part of a URL that means "this is staff work": any write ending in one must be guarded by SOME role.
# (Exact names: a customer confirming a delivery, "confirm-delivery", is rightly not staff work.)
STAFF_ACTIONS = {"start-shopping", "finish-shopping", "release", "pay-vendor", "request-overage", "unavailable",
                 "drop-at-hub", "packing-photos", "handover", "receive", "ready", "claim", "deliver"}


def _roles_guarding(route) -> set[str]:
    return {r.value for c in _guards(route.dependant) for r in (getattr(c, "roles", None) or ())}


def _routes():
    for r in app.routes:
        if getattr(r, "dependant", None) is not None:
            for m in sorted(r.methods or ()):
                if m not in ("HEAD", "OPTIONS"):
                    yield m, r.path, r


def test_every_agent_action_needs_an_active_agent_grant():
    found = {(m, p): _roles_guarding(r) for m, p, r in _routes()}
    for action in AGENT_ACTIONS:
        assert action in found, f"{action} no longer exists: update this list"
        assert found[action] == {"agent"}, f"{action} is guarded by {found[action] or 'nothing'}, not an agent grant"


def test_no_staff_looking_write_action_is_left_unguarded():
    open_ones = [f"{m} {p}" for m, p, r in _routes()
                 if m in ("POST", "PUT", "PATCH", "DELETE") and p.rstrip("/").split("/")[-1] in STAFF_ACTIONS and not _roles_guarding(r)]
    assert not open_ones, f"staff actions with no role guard: {open_ones}"


@pytest.mark.asyncio
async def test_an_admin_cannot_sign_in_with_google_either(client, db_session_factory, monkeypatch):
    """Admins use email + password only. A Google account on an admin's email must not become a back door."""
    from app.auth import service

    owner = await _owner(client, db_session_factory)           # creates ops-owner@qyka.com
    async def fake_verify(credential):
        return {"sub": "google-sub-1", "email": "ops-owner@qyka.com", "name": "Imposter"}
    monkeypatch.setattr(service, "verify_google_id_token", fake_verify)

    r = await client.post("/auth/google", json={"credential": "anything"})
    assert r.status_code == 403 and "admin login page" in r.json()["detail"]
    assert "access_token" not in r.text


@pytest.mark.asyncio
async def test_a_stolen_old_token_without_a_session_gets_nowhere_on_any_staff_area(client, db_session_factory):
    """Tokens from before sessions existed (no sid) must not work anywhere."""
    from sqlalchemy import select

    from app.auth.models import User
    from app.core.security import create_access_token

    r = await client.post("/auth/request-otp", json={"identifier": "+2348011110001"})
    await client.post("/auth/verify-otp", json={"identifier": "+2348011110001", "code": r.json()["dev_otp"], "role": "agent"})
    async with db_session_factory() as s:
        user = (await s.execute(select(User).where(User.phone == "+2348011110001"))).scalar_one()
        old_style = create_access_token(user)                   # right user, right key, but no session behind it
    for path in ("/agent/summary", "/auth/me", "/orders/mine", "/wallet"):
        assert (await client.get(path, headers={"Authorization": f"Bearer {old_style}"})).status_code == 401, path
