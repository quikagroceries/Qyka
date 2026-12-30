"""OTP rate-limiting (request-side abuse + verify-side brute force) and the
fail-closed JWT secret check.
"""

import pytest

from app.core.config import Settings

PHONE = "+2348010000099"


@pytest.mark.asyncio
async def test_otp_request_rate_limited(client):
    from app.core.config import settings

    for _ in range(settings.otp_max_requests_per_hour):
        r = await client.post("/auth/request-otp", json={"identifier": PHONE})
        assert r.status_code == 200, r.text

    # One more than the cap must be rejected.
    r = await client.post("/auth/request-otp", json={"identifier": PHONE})
    assert r.status_code == 429, r.text


@pytest.mark.asyncio
async def test_otp_verify_locks_after_max_wrong_attempts(client):
    from app.core.config import settings

    r = await client.post("/auth/request-otp", json={"identifier": PHONE})
    code = r.json()["dev_otp"]

    for _ in range(settings.otp_max_verify_attempts):
        r = await client.post(
            "/auth/verify-otp", json={"identifier": PHONE, "code": "000000"}
        )
        assert r.status_code == 400

    # The code is now locked — even the CORRECT code must fail, forcing the
    # customer to request a fresh one.
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE, "code": code})
    assert r.status_code == 400, "code should be locked after too many wrong guesses"


@pytest.mark.asyncio
async def test_otp_verify_succeeds_within_attempt_budget(client):
    """Sanity check: a few wrong guesses followed by the right one still works."""
    r = await client.post("/auth/request-otp", json={"identifier": "+2348010000098"})
    code = r.json()["dev_otp"]

    await client.post(
        "/auth/verify-otp", json={"identifier": "+2348010000098", "code": "000000"}
    )
    r = await client.post(
        "/auth/verify-otp", json={"identifier": "+2348010000098", "code": code}
    )
    assert r.status_code == 200, r.text


def _deployed(environment="production", **over):
    """A complete, safe configuration for a deployed server; tests then break one thing at a time."""
    cfg = dict(
        environment=environment,
        jwt_secret="a-real-randomly-generated-secret-of-decent-length",
        database_url="postgresql+asyncpg://user:pw@db.internal:5432/qyka",
        allowed_origins="https://qyka.example.com",
        debug=False, docs_enabled=False,
        kyc_encryption_key="k", cloudinary_api_key="key", cloudinary_api_secret="secret",
        paystack_secret_key="sk_live_realkey", sms_api_key="termii", email_api_key="resend",
    )
    cfg.update(over)
    return Settings(_env_file=None, **cfg)


def test_a_complete_production_configuration_starts():
    s = _deployed()
    assert s.is_production and s.is_deployed and s.deployment_problems() == []


@pytest.mark.parametrize(
    "given, used",
    [
        ("postgres://u:p@h/d", "postgresql+asyncpg://u:p@h/d"),
        ("postgresql://u:p@h/d?sslmode=require&channel_binding=require", "postgresql+asyncpg://u:p@h/d?ssl=require"),
        ("postgresql://u:p@h/d?channel_binding=require", "postgresql+asyncpg://u:p@h/d"),
        ("postgresql+asyncpg://u:p@h/d?ssl=require", "postgresql+asyncpg://u:p@h/d?ssl=require"),
        ("sqlite+aiosqlite:///:memory:", "sqlite+aiosqlite:///:memory:"),
    ],
)
def test_database_urls_are_put_in_the_form_the_driver_understands(given, used):
    assert Settings(_env_file=None, database_url=given).database_url == used


def test_settings_refuses_default_secret_in_production():
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        _deployed(jwt_secret="change-me-in-production")


@pytest.mark.parametrize(
    "override, complaint",
    [
        (dict(jwt_secret="short"), "at least 32 characters"),
        (dict(jwt_previous_secrets="old-but-short"), "at least 32 characters"),
        (dict(database_url="postgresql+asyncpg://quika:quika@db:5432/quika"), "DATABASE_URL"),
        (dict(allowed_origins=""), "ALLOWED_ORIGINS"),
        (dict(allowed_origins="*"), "ALLOWED_ORIGINS"),
        (dict(allowed_origins="http://qyka.example.com"), "https://"),
        (dict(allowed_origins="https://qyka.example.com,https://localhost:3000"), "no localhost"),
        (dict(debug=True), "DEBUG"),
        (dict(docs_enabled=True), "DOCS_ENABLED"),
        (dict(kyc_encryption_key=""), "KYC_ENCRYPTION_KEY"),
        (dict(cloudinary_api_secret=""), "CLOUDINARY_API_SECRET"),
        (dict(paystack_secret_key="sk_test_abc"), "live key"),
        (dict(sms_api_key=""), "SMS_API_KEY"),
        (dict(email_api_key=""), "EMAIL_API_KEY"),
    ],
)
def test_each_unsafe_setting_stops_production_from_starting(override, complaint):
    with pytest.raises(RuntimeError) as e:
        _deployed(**override)
    assert complaint in str(e.value)


def test_a_misconfigured_production_lists_every_problem_at_once(monkeypatch):
    # Real keys in the developer's .env (which Docker passes in as environment variables) mustn't hide a problem.
    for name in ("JWT_SECRET", "DATABASE_URL", "ALLOWED_ORIGINS", "DEBUG", "KYC_ENCRYPTION_KEY", "CLOUDINARY_API_KEY",
                 "CLOUDINARY_API_SECRET", "PAYSTACK_SECRET_KEY", "SMS_API_KEY", "EMAIL_API_KEY", "DOCS_ENABLED"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(RuntimeError) as e:
        Settings(environment="production", _env_file=None)
    text = str(e.value)
    for needle in ("JWT_SECRET", "DATABASE_URL", "ALLOWED_ORIGINS", "DEBUG", "KYC_ENCRYPTION_KEY", "CLOUDINARY_API_KEY",
                   "CLOUDINARY_API_SECRET", "PAYSTACK_SECRET_KEY", "SMS_API_KEY", "EMAIL_API_KEY", "DOCS_ENABLED"):
        assert needle in text, needle


def test_staging_is_held_to_the_same_standard_except_live_money_and_texting():
    # test keys, no SMS or email provider, docs on: all fine for staging...
    s = _deployed("staging", paystack_secret_key="sk_test_abc", sms_api_key="", email_api_key="", docs_enabled=True)
    assert s.is_deployed and not s.is_production
    # ...but not a default secret, an open CORS list, missing identity-document keys, or DEBUG.
    for bad in (dict(jwt_secret="change-me-in-production"), dict(allowed_origins="*"), dict(kyc_encryption_key=""), dict(debug=True)):
        with pytest.raises(RuntimeError):
            _deployed("staging", **bad)


def test_development_and_tests_may_run_on_defaults():
    s = Settings(environment="development", _env_file=None)
    assert not s.is_deployed and s.deployment_problems() == []


def test_settings_allows_default_secret_outside_production():
    s = Settings(environment="development", _env_file=None)
    assert s.jwt_secret == "change-me-in-production"
