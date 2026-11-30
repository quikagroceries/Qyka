"""Super admins above owners, and two-factor sign-in for every admin: password,
then a code from an authenticator app (set up at first sign-in), recovery
codes for a lost phone, a lock after repeated wrong codes, and a super admin's
reset."""

import time

import pytest
from sqlalchemy import select

from app.admin import service as admin_service
from app.admin import two_factor
from app.auth.models import User
from app.core.config import settings
from app.core.enums import AdminLevel, UserRole, UserStatus
from app.core.security import hash_password
from tests.conftest import add_user
from tests.test_admin import _ADMIN_PASSWORD

EMAIL = "twofa@qyka.com"


@pytest.fixture(autouse=True)
def _required(monkeypatch):
    monkeypatch.setattr(settings, "admin_2fa_required", True)


async def _admin(db_session_factory, email=EMAIL, level=AdminLevel.OWNER):
    async with db_session_factory() as s:
        await add_user(s, UserRole.ADMIN, customer=False, email=email, password_hash=hash_password(_ADMIN_PASSWORD),
                       admin_level=level, status=UserStatus.ACTIVE, is_email_verified=True)
        await s.commit()


async def _password(client, email=EMAIL):
    r = await client.post("/admin/login", json={"email": email, "password": _ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()


def _next_code(secret):
    """A code the app would show next (one step ahead is still accepted), so it's never a just-used one."""
    return two_factor._code_at(secret, int(time.time() // two_factor.STEP_SECONDS) + 1)


async def _set_up(client, db_session_factory, email=EMAIL, level=AdminLevel.OWNER):
    """An admin with 2FA on. Returns (headers, secret, recovery codes)."""
    await _admin(db_session_factory, email, level)
    step = await _password(client, email)
    r = await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": two_factor.code_now(step["secret"])})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, step["secret"], r.json()["recovery_codes"]


@pytest.mark.asyncio
async def test_first_sign_in_sets_up_the_authenticator_app(client, db_session_factory):
    await _admin(db_session_factory)
    step = await _password(client)
    # No session yet: just the secret for the app, and a challenge.
    assert step["two_factor"] == "setup" and "access_token" not in step
    assert step["otpauth_url"].startswith("otpauth://totp/Qyka%20Admin%3Atwofa%40qyka.com?secret=" + step["secret"])
    # The challenge is not a session.
    assert (await client.get("/admin/hubs", headers={"Authorization": f"Bearer {step['challenge']}"})).status_code == 401

    r = await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": "000000" if two_factor.code_now(step["secret"]) != "000000" else "111111"})
    assert r.status_code == 400
    r = await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": two_factor.code_now(step["secret"])})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["access_token"] and len(body["recovery_codes"]) == 10
    h = {"Authorization": f"Bearer {body['access_token']}"}
    assert (await client.get("/admin/me/2fa", headers=h)).json() == {"enabled": True, "required": True, "recovery_codes_left": 10}
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.email == EMAIL))).scalar_one()
        assert u.totp_secret_encrypted and step["secret"] not in u.totp_secret_encrypted   # encrypted at rest
        assert all(c not in (u.totp_recovery or "") for c in body["recovery_codes"])       # only hashes kept


@pytest.mark.asyncio
async def test_later_sign_ins_need_a_fresh_code_or_a_recovery_code(client, db_session_factory):
    _, secret, recovery = await _set_up(client, db_session_factory)

    step = await _password(client)
    assert step == {"token_type": "bearer", "two_factor": "code", "challenge": step["challenge"]}
    code = _next_code(secret)
    assert (await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": code})).status_code == 200
    # The same code can't be used twice.
    step = await _password(client)
    assert (await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": code})).status_code == 400

    # A recovery code works once.
    step = await _password(client)
    r = await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": recovery[0].upper()})
    assert r.status_code == 200, r.text
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert (await client.get("/admin/me/2fa", headers=h)).json()["recovery_codes_left"] == 9
    step = await _password(client)
    assert (await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": recovery[0]})).status_code == 400


@pytest.mark.asyncio
async def test_wrong_codes_lock_two_factor_for_a_while(client, db_session_factory):
    _, secret, _ = await _set_up(client, db_session_factory)
    step = await _password(client)
    wrong = "000000"
    for _ in range(two_factor.MAX_FAILURES):
        assert (await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": wrong})).status_code == 400
    # Locked: even the right code is refused for now.
    r = await client.post("/admin/login/verify", json={"challenge": step["challenge"], "code": _next_code(secret)})
    assert r.status_code == 429 and "Try again in" in r.json()["detail"]


@pytest.mark.asyncio
async def test_only_a_super_admin_resets_someone_elses_two_factor(client, db_session_factory):
    owner_h, _, _ = await _set_up(client, db_session_factory, "owner2fa@qyka.com", AdminLevel.OWNER)
    super_h, _, _ = await _set_up(client, db_session_factory, "super2fa@qyka.com", AdminLevel.SUPER)
    admins = {a["email"]: a for a in (await client.get("/admin/admins", headers=owner_h)).json()}
    assert admins["owner2fa@qyka.com"]["two_factor"] is True and admins["super2fa@qyka.com"]["level"] == "super"

    owner_id, super_id = admins["owner2fa@qyka.com"]["id"], admins["super2fa@qyka.com"]["id"]
    assert (await client.post(f"/admin/admins/{super_id}/reset-2fa", headers=owner_h)).status_code == 403
    assert (await client.post(f"/admin/admins/{super_id}/reset-2fa", headers=super_h)).status_code == 400   # not yourself
    r = await client.post(f"/admin/admins/{owner_id}/reset-2fa", headers=super_h)
    assert r.status_code == 200 and r.json()["two_factor"] is False
    # Next sign-in sets it up again.
    assert (await _password(client, "owner2fa@qyka.com"))["two_factor"] == "setup"


@pytest.mark.asyncio
async def test_two_factor_cannot_be_switched_off_while_required(client, db_session_factory):
    h, secret, _ = await _set_up(client, db_session_factory)
    r = await client.post("/admin/me/2fa/disable", headers=h, json={"password": _ADMIN_PASSWORD, "code": _next_code(secret)})
    assert r.status_code == 409
    r = await client.post("/admin/me/2fa/recovery-codes", headers=h, json={"code": _next_code(secret)})
    assert r.status_code == 200 and len(r.json()["recovery_codes"]) == 10


@pytest.mark.asyncio
async def test_the_bootstrap_account_is_a_super_admin(db_session_factory):
    async with db_session_factory() as s:
        await admin_service.bootstrap_admin(s, "boot@qyka.com", "a-long-password")
    async with db_session_factory() as s:
        u = (await s.execute(select(User).where(User.email == "boot@qyka.com"))).scalar_one()
        assert u.admin_level is AdminLevel.SUPER
