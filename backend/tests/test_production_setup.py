"""What has to be true before this is put on the internet: no development shortcuts
on a deployed server, a health check that tells the truth, logs that never carry
personal data, and error reports scrubbed before they leave."""

import io
import json
import logging

import pytest
from sqlalchemy import text

from app.core import health, logging as app_logging, monitoring, scrub
from app.core.config import settings
from app.core.database import get_db
from app.main import app

PHONE = "+2348011110001"


# --- no development shortcuts on a server anyone can reach ---------------------------------


def _dev_routes():
    return [(m, r.path) for r in app.routes if getattr(r, "path", "").startswith("/dev") for m in sorted(r.methods or ()) if m not in ("HEAD", "OPTIONS")]


def test_there_are_dev_routes_to_lock_down():
    assert ("POST", "/dev/seed") in _dev_routes()   # the one that hands out an admin token


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["production", "staging"])
async def test_every_dev_route_is_closed_on_a_deployed_server(client, monkeypatch, environment):
    monkeypatch.setattr(settings, "environment", environment)
    for method, path in _dev_routes():
        r = await client.request(method, path.replace("{", "x").replace("}", ""))
        assert r.status_code == 404, f"{method} {path} answered {r.status_code} on {environment}"


@pytest.mark.asyncio
async def test_the_dev_seed_works_on_a_developers_machine(client):
    assert (await client.post("/dev/seed")).status_code == 200


@pytest.mark.asyncio
async def test_choosing_your_own_role_at_sign_up_is_refused_on_staging_too(client, monkeypatch):
    monkeypatch.setattr(settings, "environment", "staging")
    r = await client.post("/auth/request-otp", json={"identifier": PHONE})
    code = r.json()["dev_otp"]                         # staging still returns codes (it runs without a texting provider)
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE, "code": code, "role": "agent"})
    token = r.json()["access_token"]
    me = (await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})).json()
    assert me["active_role"] == "customer" and [g["role"] for g in me["roles"]] == ["customer"]


# --- the health checks -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_liveness_touches_nothing_and_readiness_checks_the_database(client):
    assert (await client.get("/health")).json()["status"] == "ok"
    r = await client.get("/health/ready")
    assert r.status_code == 200 and r.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_a_deployed_server_is_only_ready_when_migrated_to_this_codes_version(client, db_session_factory, monkeypatch):
    monkeypatch.setattr(settings, "environment", "staging")
    r = await client.get("/health/ready")                                      # no migration history at all
    assert r.status_code == 503 and r.json() == {"status": "unavailable", "reason": "migrations"}

    async with db_session_factory() as s:
        await s.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
        await s.execute(text("INSERT INTO alembic_version VALUES ('0000stale')"))
        await s.commit()
    r = await client.get("/health/ready")                                      # migrated, but to an older version
    assert r.status_code == 503 and r.json()["reason"] == "migrations"

    async with db_session_factory() as s:
        await s.execute(text("UPDATE alembic_version SET version_num = :v"), {"v": health.code_revision()})
        await s.commit()
    r = await client.get("/health/ready")                                      # up to date
    assert r.status_code == 200 and r.json()["revision"] == health.code_revision()


@pytest.mark.asyncio
async def test_an_unreachable_database_means_not_ready(client):
    class Broken:
        async def execute(self, *a, **k):
            raise ConnectionError("db down")

    async def broken_db():
        yield Broken()
    app.dependency_overrides[get_db] = broken_db
    r = await client.get("/health/ready")
    assert r.status_code == 503 and r.json() == {"status": "unavailable", "reason": "database"}
    assert "db down" not in r.text                                              # nothing about the failure leaks


@pytest.mark.asyncio
async def test_a_database_too_slow_to_answer_means_not_ready_and_the_session_is_cleared(client, monkeypatch):
    import asyncio
    cleared = []

    class Slow:
        async def execute(self, *a, **k):
            await asyncio.sleep(5)

        async def rollback(self):
            cleared.append(True)

    async def slow_db():
        yield Slow()
    monkeypatch.setattr(health, "_DB_TIMEOUT_SECONDS", 0.05)
    app.dependency_overrides[get_db] = slow_db
    r = await client.get("/health/ready")
    assert r.status_code == 503 and r.json() == {"status": "unavailable", "reason": "database"}
    assert cleared == [True]


def test_there_is_exactly_one_migration_head():
    """Two heads would make `alembic upgrade head` refuse to run - and fail every deploy."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    cfg = Config(str(health._BACKEND_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(health._BACKEND_ROOT / "alembic"))
    assert len(ScriptDirectory.from_config(cfg).get_heads()) == 1


# --- logs ------------------------------------------------------------------------------------------


@pytest.fixture
def request_log():
    """Capture the request logger's output as the JSON lines Render would receive."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(app_logging.JsonFormatter())
    logger = logging.getLogger("app.request")
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    yield lambda: [json.loads(line) for line in stream.getvalue().splitlines() if line]
    logger.removeHandler(handler)


@pytest.mark.asyncio
async def test_each_request_is_one_json_line_with_an_id_and_nothing_personal(client, request_log):
    r = await client.get("/markets?q=Ada%20Obi%2008011112222")
    line = request_log()[-1]
    assert line["msg"] == "request" and line["method"] == "GET" and line["status"] == 200
    assert line["path"] == "/markets"                                           # the query string is never logged
    assert "Ada" not in json.dumps(line) and "0801" not in json.dumps(line)
    assert line["request_id"] == r.headers["X-Request-ID"] and isinstance(line["duration_ms"], int)


@pytest.mark.asyncio
async def test_a_sane_request_id_is_kept_and_a_strange_one_replaced(client):
    assert (await client.get("/markets", headers={"X-Request-ID": "abc-123-def-456"})).headers["X-Request-ID"] == "abc-123-def-456"
    replaced = (await client.get("/markets", headers={"X-Request-ID": "x\nInjected: header"})).headers["X-Request-ID"]
    assert replaced != "x\nInjected: header" and len(replaced) == 32


@pytest.mark.asyncio
async def test_health_checks_do_not_fill_the_logs(client, request_log):
    await client.get("/health")
    await client.get("/health/ready")
    assert request_log() == []


@pytest.mark.asyncio
async def test_a_signed_in_request_logs_who_by_id_only(client, request_log):
    r = await client.post("/auth/request-otp", json={"identifier": PHONE})
    r = await client.post("/auth/verify-otp", json={"identifier": PHONE, "code": r.json()["dev_otp"]})
    token = r.json()["access_token"]
    me = (await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})).json()
    line = next(l for l in request_log() if l["path"] == "/auth/me")
    assert line["user_id"] == me["id"]
    blob = json.dumps(request_log())
    assert PHONE not in blob and token not in blob and "08011110001" not in blob


def test_logs_are_json_when_deployed_and_plain_on_a_laptop(monkeypatch):
    monkeypatch.setattr(settings, "log_format", "")
    for environment, expect_json in (("development", False), ("staging", True), ("production", True)):
        monkeypatch.setattr(settings, "environment", environment)
        app_logging.configure_logging()
        formatter = logging.getLogger().handlers[0].formatter
        assert isinstance(formatter, app_logging.JsonFormatter) is expect_json, environment
    monkeypatch.setattr(settings, "environment", "development")
    app_logging.configure_logging()


# --- scrubbing personal data ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text, gone",
    [
        ("call +2348011112222 now", "8011112222"),
        ("call 08011112222 now", "8011112222"),
        ("call 0801 111 2222 now", "111 2222"),
        ("call +234 801 111 2222 now", "111 2222"),
        ("ada@example.com sent it", "ada@example.com"),
        ("nin 12345678901 here", "12345678901"),
        ("account 0123456789 at GTBank", "0123456789"),
        ("card 4111111111111111", "4111111111111111"),
        ("Authorization: Bearer abc.def.ghi-123_456", "abc.def"),
        ("token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJlLWhlcmU", "eyJhbGci"),
        ("refresh Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3OA", "Zm9vYmFy"),
    ],
)
def test_personal_data_is_removed_from_text(text, gone):
    assert gone not in scrub.scrub_text(text)


def test_ordinary_words_and_ids_survive_scrubbing():
    msg = "order 3f2b8a1c-9d4e-4b7a-8c1d-2e5f6a7b8c9d moved to shopping at Balogun Market"
    assert scrub.scrub_text(msg) == msg


def test_sensitive_keys_are_dropped_whatever_they_hold():
    out = scrub.scrub_obj({"authorization": "x", "password": "p", "nin": "1", "otp": "123456", "status_code": 500,
                           "nested": [{"api_key": "k", "market": "Wuse"}]})
    assert out["authorization"] == out["password"] == out["nin"] == out["otp"] == "[redacted]"
    assert out["status_code"] == 500 and out["nested"][0] == {"api_key": "[redacted]", "market": "Wuse"}


def test_an_error_report_loses_bodies_cookies_headers_and_the_users_details():
    event = {
        "message": "failed for ada@example.com on 08011112222",
        "request": {"url": "https://api/x", "query_string": "phone=08011112222", "cookies": {"qyka_refresh": "abc"},
                    "data": {"nin": "12345678901", "full_name": "Ada Obi"},
                    "headers": {"Authorization": "Bearer abc", "Cookie": "qyka_refresh=abc", "User-Agent": "okhttp"}},
        "user": {"id": "u-1", "email": "ada@example.com", "ip_address": "1.2.3.4", "username": "ada"},
        "exception": {"values": [{"type": "ValueError", "value": "bad nin 12345678901"}]},
        "breadcrumbs": [{"message": "GET /orders for +2348011112222"}],
    }
    clean = scrub.scrub_event(event)
    assert clean["user"] == {"id": "u-1"}
    assert "data" not in clean["request"] and "cookies" not in clean["request"] and "query_string" not in clean["request"]
    assert clean["request"]["headers"] == {"User-Agent": "okhttp"}
    blob = json.dumps(clean)
    for secret in ("ada@example.com", "08011112222", "8011112222", "12345678901", "Ada Obi", "1.2.3.4"):
        assert secret not in blob, secret


# --- error tracking -----------------------------------------------------------------------------------------


def test_error_tracking_is_off_without_a_dsn(monkeypatch):
    monkeypatch.setattr(settings, "sentry_dsn", "")
    monkeypatch.setattr(monitoring, "_started", False)
    assert monitoring.init_sentry("api") is False


def test_error_tracking_starts_with_scrubbing_and_no_personal_data_by_default(monkeypatch):
    import sentry_sdk

    seen = {}
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: seen.update(kw))
    monkeypatch.setattr(sentry_sdk, "set_tag", lambda *a, **k: None)
    monkeypatch.setattr(settings, "sentry_dsn", "https://key@example.ingest.sentry.io/1")
    monkeypatch.setattr(monitoring, "_started", False)
    assert monitoring.init_sentry("worker") is True
    assert seen["send_default_pii"] is False and seen["before_send"] is scrub.scrub_event
    assert seen["max_request_body_size"] == "never" and seen["environment"] == settings.environment
    monkeypatch.setattr(monitoring, "_started", False)


def test_a_failed_job_is_reported_with_its_name_when_tracking_is_on(monkeypatch):
    import sentry_sdk

    tags, captured = {}, []

    class Scope:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def set_tag(self, k, v): tags[k] = v
    monkeypatch.setattr(sentry_sdk, "new_scope", lambda: Scope())
    monkeypatch.setattr(sentry_sdk, "capture_exception", lambda e: captured.append(e))
    monkeypatch.setattr(monitoring, "_started", True)
    err = RuntimeError("boom")
    monitoring.capture_job_failure("expire_stale_orders", err)
    assert tags == {"job": "expire_stale_orders"} and captured == [err]
    monkeypatch.setattr(monitoring, "_started", False)
    monitoring.capture_job_failure("x", err)                 # without tracking: nothing happens
    assert captured == [err]
