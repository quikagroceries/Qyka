"""Staying signed in: short access tokens, rotating refresh tokens, and
sessions that can be ended (sign out, sign out everywhere, a suspension, a
stolen token being replayed)."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from jose import jwt
from sqlalchemy import select

from app.auth import sessions
from app.auth.models import AuthSession, User
from app.core.config import settings
from app.core.enums import UserStatus
from app.core.security import create_access_token, decode_token
from tests.test_admin_ops import _owner

PHONE = "+2348011110001"


async def _sign_in(client, phone=PHONE, headers=None, **extra):
    r = await client.post("/auth/request-otp", json={"identifier": phone})
    body = {"identifier": phone, "code": r.json()["dev_otp"], **extra}
    r = await client.post("/auth/verify-otp", json=body, headers=headers or {})
    assert r.status_code == 200, r.text
    return r


def _bearer(token):
    return {"Authorization": f"Bearer {token}"}


async def _only_session(db_session_factory) -> AuthSession:
    async with db_session_factory() as s:
        return (await s.execute(select(AuthSession))).scalars().one()


async def _edit_session(db_session_factory, **fields):
    async with db_session_factory() as s:
        row = (await s.execute(select(AuthSession))).scalars().one()
        for k, v in fields.items():
            setattr(row, k, v)
        await s.commit()


# --- signing in -------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_signing_in_starts_a_session_and_returns_a_pair_of_tokens(client, db_session_factory):
    r = await _sign_in(client, device_label="iPhone 13 · Qyka 1.0.0")
    body = r.json()
    assert body["refresh_token"] and body["expires_in"] == 15 * 60 and body["token_type"] == "bearer"
    claims = jwt.get_unverified_claims(body["access_token"])
    assert claims["typ"] == "access" and claims["sid"] == body["session_id"] and "role" not in claims
    row = await _only_session(db_session_factory)
    assert row.refresh_hash != body["refresh_token"] and len(row.refresh_hash) == 64     # only a hash is kept
    assert row.device_label == "iPhone 13 · Qyka 1.0.0" and row.client == "mobile"
    assert (await client.get("/auth/me", headers=_bearer(body["access_token"]))).status_code == 200


# --- refreshing ----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_refresh_token_is_single_use_and_each_refresh_gives_a_working_pair(client):
    first = (await _sign_in(client)).json()
    r = await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200, r.text
    second = r.json()
    assert second["refresh_token"] != first["refresh_token"] and second["session_id"] == first["session_id"]
    assert (await client.get("/auth/me", headers=_bearer(second["access_token"]))).status_code == 200
    # and the new one rotates again
    third = (await client.post("/auth/refresh", json={"refresh_token": second["refresh_token"]})).json()
    assert (await client.get("/auth/me", headers=_bearer(third["access_token"]))).status_code == 200


@pytest.mark.asyncio
async def test_a_double_send_just_after_a_refresh_is_not_treated_as_theft(client, db_session_factory):
    first = (await _sign_in(client)).json()
    second = (await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})).json()
    r = await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})    # same token again, instantly
    assert r.status_code == 401 and "already in progress" in r.json()["detail"]
    assert (await _only_session(db_session_factory)).revoked_at is None                        # session survives
    assert (await client.post("/auth/refresh", json={"refresh_token": second["refresh_token"]})).status_code == 200


@pytest.mark.asyncio
async def test_replaying_an_old_refresh_token_later_ends_the_whole_session(client, db_session_factory):
    first = (await _sign_in(client)).json()
    second = (await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})).json()
    await _edit_session(db_session_factory, rotated_at=datetime.now(timezone.utc) - timedelta(minutes=5))

    r = await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})     # a copy someone kept
    assert r.status_code == 401
    row = await _only_session(db_session_factory)
    assert row.revoked_at is not None and row.revoked_reason == "reuse_detected"
    # the rightful holder is signed out too: current refresh AND access tokens are dead
    assert (await client.post("/auth/refresh", json={"refresh_token": second["refresh_token"]})).status_code == 401
    assert (await client.get("/auth/me", headers=_bearer(second["access_token"]))).status_code == 401


@pytest.mark.asyncio
async def test_unknown_and_missing_refresh_tokens_are_plain_401s(client):
    assert (await client.post("/auth/refresh", json={"refresh_token": "nonsense"})).status_code == 401
    assert (await client.post("/auth/refresh", json={})).status_code == 401
    assert (await client.post("/auth/refresh")).status_code == 401


@pytest.mark.asyncio
async def test_sessions_expire_both_by_inactivity_and_by_age(client, db_session_factory):
    long_ago = datetime.now(timezone.utc) - timedelta(days=1)

    a = (await _sign_in(client)).json()
    await _edit_session(db_session_factory, expires_at=long_ago)                    # unused for too long
    assert (await client.post("/auth/refresh", json={"refresh_token": a["refresh_token"]})).status_code == 401
    assert (await client.get("/auth/me", headers=_bearer(a["access_token"]))).status_code == 401

    async with db_session_factory() as s:
        for row in (await s.execute(select(AuthSession))).scalars():
            await s.delete(row)
        await s.commit()
    b = (await _sign_in(client, "+2348022220002")).json()
    await _edit_session(db_session_factory, absolute_expires_at=long_ago)           # too old, however active
    assert (await client.post("/auth/refresh", json={"refresh_token": b["refresh_token"]})).status_code == 401


@pytest.mark.asyncio
async def test_using_a_session_slides_its_expiry_but_never_past_the_absolute_cap(client, db_session_factory):
    first = (await _sign_in(client)).json()
    row = await _only_session(db_session_factory)
    soon = datetime.now(timezone.utc) + timedelta(days=1)
    await _edit_session(db_session_factory, expires_at=soon, absolute_expires_at=datetime.now(timezone.utc) + timedelta(days=10))
    await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    row = await _only_session(db_session_factory)
    expires = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=timezone.utc)
    cap = row.absolute_expires_at if row.absolute_expires_at.tzinfo else row.absolute_expires_at.replace(tzinfo=timezone.utc)
    assert expires > soon + timedelta(days=5) and expires <= cap                    # slid forward, stopped at the cap


@pytest.mark.asyncio
async def test_refreshing_is_rate_limited(client):
    token = (await _sign_in(client)).json()["refresh_token"]
    for _ in range(sessions.REFRESHES_PER_HOUR):
        r = await client.post("/auth/refresh", json={"refresh_token": token})
        assert r.status_code == 200
        token = r.json()["refresh_token"]
    assert (await client.post("/auth/refresh", json={"refresh_token": token})).status_code == 429


# --- ending sessions -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_signing_out_ends_that_session_at_once_and_twice_is_fine(client):
    tokens = (await _sign_in(client)).json()
    h = _bearer(tokens["access_token"])
    assert (await client.post("/auth/logout", headers=h)).status_code == 204
    assert (await client.get("/auth/me", headers=h)).status_code == 401                          # the access token dies now
    assert (await client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})).status_code == 401
    assert (await client.post("/auth/logout", headers=h)).status_code == 204                      # already out: still fine
    assert (await client.post("/auth/logout")).status_code == 204                                  # not even signed in: fine


@pytest.mark.asyncio
async def test_signing_out_everywhere_ends_every_device(client):
    phone_a = (await _sign_in(client, device_label="Phone")).json()
    phone_b = (await _sign_in(client, device_label="Tablet")).json()
    other = (await _sign_in(client, "+2348022220002")).json()
    assert (await client.post("/auth/logout-all", headers=_bearer(phone_a["access_token"]))).status_code == 204
    for t in (phone_a, phone_b):
        assert (await client.get("/auth/me", headers=_bearer(t["access_token"]))).status_code == 401
    assert (await client.get("/auth/me", headers=_bearer(other["access_token"]))).status_code == 200   # someone else unaffected


@pytest.mark.asyncio
async def test_you_can_see_and_end_your_own_devices_only(client):
    phone = (await _sign_in(client, device_label="Phone")).json()
    tablet = (await _sign_in(client, device_label="Tablet")).json()
    stranger = (await _sign_in(client, "+2348022220002", device_label="Stranger's phone")).json()

    listed = (await client.get("/auth/sessions", headers=_bearer(phone["access_token"]))).json()
    assert {d["device_label"] for d in listed} == {"Phone", "Tablet"}
    assert [d["device_label"] for d in listed if d["current"]] == ["Phone"]

    assert (await client.delete(f"/auth/sessions/{stranger['session_id']}", headers=_bearer(phone["access_token"]))).status_code == 404
    assert (await client.delete(f"/auth/sessions/{tablet['session_id']}", headers=_bearer(phone["access_token"]))).status_code == 204
    assert (await client.get("/auth/me", headers=_bearer(tablet["access_token"]))).status_code == 401
    assert (await client.get("/auth/me", headers=_bearer(phone["access_token"]))).status_code == 200
    assert (await client.get("/auth/me", headers=_bearer(stranger["access_token"]))).status_code == 200


@pytest.mark.asyncio
async def test_suspending_an_account_ends_its_sessions_and_blocks_refresh(client, db_session_factory):
    tokens = (await _sign_in(client)).json()
    owner = await _owner(client, db_session_factory)
    me = (await client.get("/auth/me", headers=_bearer(tokens["access_token"]))).json()
    assert (await client.post(f"/admin/users/{me['id']}/suspend", headers=owner)).status_code == 200
    assert (await client.get("/auth/me", headers=_bearer(tokens["access_token"]))).status_code == 401
    assert (await client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})).status_code == 401
    row = await _only_session(db_session_factory)
    assert row.revoked_reason == "suspended"


@pytest.mark.asyncio
async def test_a_user_suspended_without_ending_sessions_still_cannot_refresh(client, db_session_factory):
    tokens = (await _sign_in(client)).json()
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        u.status = UserStatus.SUSPENDED
        await s.commit()
    r = await client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 403 and "suspended" in r.json()["detail"]


# --- what a token is allowed to be ---------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_signed_token_without_a_session_is_not_enough(client, db_session_factory):
    await _sign_in(client)
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.phone == PHONE))).scalar_one()
        forged = create_access_token(u)           # right user, right key - but no session behind it
    assert (await client.get("/auth/me", headers=_bearer(forged))).status_code == 401


@pytest.mark.asyncio
async def test_tokens_that_are_not_access_tokens_are_refused(client):
    tokens = (await _sign_in(client)).json()
    claims = jwt.get_unverified_claims(tokens["access_token"])
    wrong = jwt.encode({**claims, "typ": "refresh"}, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    assert (await client.get("/auth/me", headers=_bearer(wrong))).status_code == 401
    stolen_sid = jwt.encode({"sub": str(uuid.uuid4()), "sid": claims["sid"], "typ": "access",
                             "exp": claims["exp"]}, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    assert (await client.get("/auth/me", headers=_bearer(stolen_sid))).status_code == 401   # someone else's session id


@pytest.mark.asyncio
async def test_admins_keep_their_one_hour_session_less_token(client, db_session_factory):
    owner = await _owner(client, db_session_factory)
    token = owner["Authorization"].split()[1]
    claims = jwt.get_unverified_claims(token)
    assert claims.get("adm") is True and "sid" not in claims
    assert (await client.get("/admin/users", headers=owner)).status_code == 200
    # a customer cannot pass off a sessionless token as an admin's
    customer = (await _sign_in(client)).json()
    cclaims = jwt.get_unverified_claims(customer["access_token"])
    forged = jwt.encode({k: v for k, v in cclaims.items() if k != "sid"} | {"adm": True},
                        settings.jwt_secret, algorithm=settings.jwt_algorithm)
    r = await client.get("/admin/users", headers=_bearer(forged))
    assert r.status_code == 403                                                  # signed in as a person, but no admin grant


@pytest.mark.asyncio
async def test_the_signing_key_can_be_rotated_without_signing_everyone_out(client, monkeypatch):
    tokens = (await _sign_in(client)).json()
    old = settings.jwt_secret
    monkeypatch.setattr(settings, "jwt_secret", "a-brand-new-signing-secret-of-decent-length")
    assert (await client.get("/auth/me", headers=_bearer(tokens["access_token"]))).status_code == 401   # old key gone
    monkeypatch.setattr(settings, "jwt_previous_secrets", f"unrelated-key,{old}")
    assert (await client.get("/auth/me", headers=_bearer(tokens["access_token"]))).status_code == 200   # still honoured
    fresh = (await client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})).json()
    assert jwt.get_unverified_header(fresh["access_token"])["kid"] != jwt.get_unverified_header(tokens["access_token"])["kid"]
    assert decode_token(fresh["access_token"])["sid"] == tokens["session_id"]


# --- the web: refresh token in an httpOnly cookie -----------------------------------------------------------


@pytest.mark.asyncio
async def test_the_web_keeps_its_refresh_token_in_a_cookie_the_page_cannot_read(client, monkeypatch):
    monkeypatch.setattr(settings, "web_refresh_cookie", True)
    r = await _sign_in(client, headers={"X-Qyka-Client": "web"})
    assert "refresh_token" not in r.json() or r.json()["refresh_token"] is None            # not in the body
    cookie = r.headers["set-cookie"].lower()
    assert "qyka_refresh=" in cookie and "httponly" in cookie and "path=/auth" in cookie and "samesite=lax" in cookie
    access = r.json()["access_token"]

    # refreshing by cookie needs the custom header (a hostile page can't add it)
    assert (await client.post("/auth/refresh")).status_code == 403
    r2 = await client.post("/auth/refresh", headers={"X-Qyka-Client": "web"})
    assert r2.status_code == 200 and "qyka_refresh=" in r2.headers["set-cookie"].lower()
    assert r2.json()["access_token"] != access

    out = await client.post("/auth/logout", headers=_bearer(r2.json()["access_token"]))
    assert out.status_code == 204 and "qyka_refresh=" in out.headers["set-cookie"].lower()   # cleared
    assert (await client.post("/auth/refresh", headers={"X-Qyka-Client": "web"})).status_code == 401


@pytest.mark.asyncio
async def test_without_cookie_mode_the_web_gets_the_token_in_the_body_like_mobile(client):
    r = await _sign_in(client, headers={"X-Qyka-Client": "web"})
    assert r.json()["refresh_token"] and "set-cookie" not in r.headers


# --- housekeeping -----------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_old_ended_sessions_are_pruned_and_live_ones_kept(client, db_session_factory):
    await _sign_in(client)
    await _sign_in(client, "+2348022220002")
    now = datetime.now(timezone.utc)
    async with db_session_factory() as s:
        rows = (await s.execute(select(AuthSession).order_by(AuthSession.created_at))).scalars().all()
        rows[0].revoked_at = now - timedelta(days=45)          # ended long ago
        rows[1].revoked_at = now - timedelta(days=2)           # ended recently
        s.add(AuthSession(user_id=rows[0].user_id, refresh_hash="x" * 64, expires_at=now + timedelta(days=5),
                          absolute_expires_at=now + timedelta(days=5)))   # live
        await s.commit()
    async with db_session_factory() as s:
        assert await sessions.prune(s, older_than_days=30) == 1
        await s.commit()
        assert len((await s.execute(select(AuthSession))).scalars().all()) == 2
