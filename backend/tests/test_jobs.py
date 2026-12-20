"""The background worker, and the money behaviour that makes it safe to turn on.

Until now nothing ran order expiry (it only ran when an owner called an
endpoint). Once it runs every minute, a customer whose bank payment is in
flight when the window closes must not lose out: Paystack is asked first, an
unresolved payment gets a grace period, and money that arrives after
cancellation goes back to the customer's wallet - not into the company float."""

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.auth import sessions as auth_sessions
from app.auth.models import AuthSession, OtpCode, User
from app.core.config import settings
from app.core.enums import OrderStatus, TransactionStatus
from app.float import service as float_service
from app.jobs import registry, runner, worker
from app.jobs.models import JobRun
from app.jobs.registry import Job
from app.kyc import service as kyc_service
from app.kyc.models import KycUpload
from app.notifications.models import Notification
from app.orders.models import Order
from app.payments import service as pay_service
from app.payments.models import Transaction
from app.wallet import service as wallet_service
from tests.conftest import ON_POSTGRES
from tests.test_admin_ops import _owner, _support
from tests.test_payments import PHONE_CUST, _drive_order_to_awaiting_payment


# --- helpers ---------------------------------------------------------------------------


async def _awaiting_with_checkout(client, db_session_factory, monkeypatch):
    """An order awaiting payment whose customer has started a bank checkout (a
    PENDING transaction), as they would just before the window closes."""
    async def fake_init(*, email, amount_naira, reference, callback_url=None):
        return {"authorization_url": f"https://paystack.test/{reference}", "reference": reference}
    monkeypatch.setattr("app.payments.paystack.initialize_transaction", fake_init)
    settings.paystack_secret_key = "sk_test_dummy"

    oid, token, final, market_id = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    h = {"Authorization": f"Bearer {token}"}
    r = await client.post(f"/payments/orders/{oid}/checkout", headers=h, json={"origin": "http://localhost:5173"})
    assert r.status_code == 200, r.text
    # `total` is what the bank payment covers: the balance left after the up-front payment.
    return oid, h, r.json()["reference"], Decimal(final["grand_total"]) - Decimal(final["deposit_amount"]), market_id


async def _window_closed(db_session_factory, oid, minutes_ago):
    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        o.payment_window_expires_at = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
        await s.commit()


def _paystack_says(monkeypatch, status):
    calls = []

    async def fake_verify(reference):
        calls.append(reference)
        if isinstance(status, Exception):
            raise status
        return {"status": status, "reference": reference}
    monkeypatch.setattr("app.payments.paystack.verify_transaction", fake_verify)
    return calls


async def _expire(db_session_factory) -> int:
    async with db_session_factory() as s:
        n = await pay_service.expire_stale_orders(s)
        await s.commit()
    return n


async def _order(db_session_factory, oid) -> Order:
    async with db_session_factory() as s:
        return (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()


async def _customer(db_session_factory) -> User:
    async with db_session_factory() as s:
        return (await s.execute(select(User).where(User.phone == PHONE_CUST))).scalar_one()


async def _wallet(db_session_factory, user_id) -> Decimal:
    async with db_session_factory() as s:
        return await wallet_service.get_balance(s, user_id)


async def _notes(db_session_factory, kind):
    async with db_session_factory() as s:
        return list((await s.execute(select(Notification).where(Notification.kind == kind))).scalars())


# --- order expiry: carefully ----------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_lapsed_unpaid_order_is_cancelled_and_the_customer_told(client, db_session_factory, monkeypatch):
    oid, token, final, market_id = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    await _window_closed(db_session_factory, oid, 1)
    assert await _expire(db_session_factory) == 1
    assert (await _order(db_session_factory, oid)).status is OrderStatus.CANCELLED_UNPAID
    cust = await _customer(db_session_factory)
    assert cust.must_prepay is True and cust.non_payment_count == 1
    assert len(await _notes(db_session_factory, "order_cancelled")) == 1


@pytest.mark.asyncio
async def test_an_order_still_inside_its_window_is_left_alone(client, db_session_factory, monkeypatch):
    oid, *_ = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    assert await _expire(db_session_factory) == 0
    assert (await _order(db_session_factory, oid)).status is OrderStatus.AWAITING_PAYMENT


@pytest.mark.asyncio
async def test_a_payment_that_succeeded_just_as_the_window_closed_confirms_the_order_instead(client, db_session_factory, monkeypatch):
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    calls = _paystack_says(monkeypatch, "success")
    async with db_session_factory() as s:
        pool_before = await float_service.get_pool_balance(s, market_id)
    await _window_closed(db_session_factory, oid, 1)

    assert await _expire(db_session_factory) == 0                    # nothing cancelled
    assert calls == [ref]                                            # Paystack was asked
    o = await _order(db_session_factory, oid)
    assert o.status is OrderStatus.PAID
    async with db_session_factory() as s:
        assert await float_service.get_pool_balance(s, market_id) - pool_before == total
    cust = await _customer(db_session_factory)
    assert cust.must_prepay is False and cust.non_payment_count == 0  # no black mark for someone who paid
    assert await _notes(db_session_factory, "order_cancelled") == []


@pytest.mark.asyncio
@pytest.mark.parametrize("paystack", ["ongoing", "abandoned", RuntimeError("Paystack unreachable")])
async def test_an_unresolved_payment_gets_a_grace_period_before_cancelling(client, db_session_factory, monkeypatch, paystack):
    oid, *_ = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    _paystack_says(monkeypatch, paystack)
    await _window_closed(db_session_factory, oid, 3)                  # closed 3 minutes ago; grace is 15
    assert await _expire(db_session_factory) == 0
    assert (await _order(db_session_factory, oid)).status is OrderStatus.AWAITING_PAYMENT

    await _window_closed(db_session_factory, oid, 20)                 # now well past the grace period
    assert await _expire(db_session_factory) == 1
    assert (await _order(db_session_factory, oid)).status is OrderStatus.CANCELLED_UNPAID


@pytest.mark.asyncio
async def test_without_a_payment_in_flight_there_is_no_grace_to_wait_for(client, db_session_factory, monkeypatch):
    oid, *_ = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    calls = _paystack_says(monkeypatch, "success")
    await _window_closed(db_session_factory, oid, 1)
    assert await _expire(db_session_factory) == 1 and calls == []     # nothing to ask Paystack about


@pytest.mark.asyncio
async def test_expiry_does_nothing_to_an_order_that_was_paid_meanwhile(client, db_session_factory, monkeypatch):
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    async with db_session_factory() as s:
        await pay_service.confirm_payment(s, ref)                     # the webhook lands first
        await s.commit()
    await _window_closed(db_session_factory, oid, 60)
    assert await _expire(db_session_factory) == 0
    assert (await _order(db_session_factory, oid)).status is OrderStatus.PAID


# --- money that arrives after cancellation goes back to the customer ------------------------


@pytest.mark.asyncio
async def test_a_payment_after_cancellation_is_refunded_to_the_wallet_not_kept(client, db_session_factory, monkeypatch):
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    _paystack_says(monkeypatch, "abandoned")
    await _window_closed(db_session_factory, oid, 60)
    assert await _expire(db_session_factory) == 1                     # cancelled, customer flagged
    cust = await _customer(db_session_factory)
    assert cust.must_prepay is True and cust.non_payment_count == 1
    async with db_session_factory() as s:
        pool_before = await float_service.get_pool_balance(s, market_id)
    wallet_before = await _wallet(db_session_factory, cust.id)

    async with db_session_factory() as s:                             # ...then their payment lands after all
        await pay_service.confirm_payment(s, ref)
        await s.commit()

    assert await _wallet(db_session_factory, cust.id) - wallet_before == total      # theirs, in full
    async with db_session_factory() as s:
        assert await float_service.get_pool_balance(s, market_id) == pool_before    # NOT the company's
    assert (await _order(db_session_factory, oid)).status is OrderStatus.CANCELLED_UNPAID   # never resurrected
    cust = await _customer(db_session_factory)
    assert cust.must_prepay is False and cust.non_payment_count == 0                # the black mark taken back
    assert len(await _notes(db_session_factory, "payment_refunded")) == 1
    async with db_session_factory() as s:
        txn = (await s.execute(select(Transaction).where(Transaction.paystack_reference == ref))).scalar_one()
        assert txn.status is TransactionStatus.SUCCESS and txn.split_breakdown == {"late_payment": "refunded_to_wallet"}


@pytest.mark.asyncio
async def test_the_same_late_payment_reported_twice_refunds_once(client, db_session_factory, monkeypatch):
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    _paystack_says(monkeypatch, "abandoned")
    await _window_closed(db_session_factory, oid, 60)
    await _expire(db_session_factory)
    cust = await _customer(db_session_factory)
    wallet_before = await _wallet(db_session_factory, cust.id)
    for _ in range(3):                                                # Paystack retries its webhook
        async with db_session_factory() as s:
            await pay_service.confirm_payment(s, ref)
            await s.commit()
    assert await _wallet(db_session_factory, cust.id) - wallet_before == total


@pytest.mark.asyncio
async def test_a_penalty_that_was_not_this_orders_is_left_in_place(client, db_session_factory, monkeypatch):
    """Two non-payments on record; a late payment clears only the one it caused."""
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    _paystack_says(monkeypatch, "abandoned")
    async with db_session_factory() as s:
        cust = (await s.execute(select(User).where(User.phone == PHONE_CUST))).scalar_one()
        cust.non_payment_count = 1
        await s.commit()
    await _window_closed(db_session_factory, oid, 60)
    await _expire(db_session_factory)
    assert (await _customer(db_session_factory)).non_payment_count == 2
    async with db_session_factory() as s:
        await pay_service.confirm_payment(s, ref)
        await s.commit()
    cust = await _customer(db_session_factory)
    assert cust.non_payment_count == 1 and cust.must_prepay is True


@pytest.mark.asyncio
async def test_a_deposit_that_arrives_after_the_order_was_cancelled_goes_back_too(client, db_session_factory, monkeypatch):
    """The same flaw as above for a deposit that was in flight when the customer cancelled."""
    async def fake_init(*, email, amount_naira, reference, callback_url=None):
        return {"authorization_url": f"https://paystack.test/{reference}", "reference": reference}
    monkeypatch.setattr("app.payments.paystack.initialize_transaction", fake_init)
    settings.paystack_secret_key = "sk_test_dummy"
    oid, token, final, market_id = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    h = {"Authorization": f"Bearer {token}"}

    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        o.deposit_paid_at = None                                      # as if the deposit hadn't landed yet
        o.status = OrderStatus.CANCELLED                              # and the customer cancelled meanwhile
        deposit = o.deposit_amount
        txn = Transaction(order_id=o.id, paystack_reference="deposit_late_1", amount=deposit, status=TransactionStatus.PENDING)
        s.add(txn)
        await s.commit()
    cust = await _customer(db_session_factory)
    wallet_before = await _wallet(db_session_factory, cust.id)
    async with db_session_factory() as s:
        pool_before = await float_service.get_pool_balance(s, market_id)

    async with db_session_factory() as s:
        await pay_service.confirm_deposit_payment(s, "deposit_late_1")
        await s.commit()

    assert await _wallet(db_session_factory, cust.id) - wallet_before == deposit
    async with db_session_factory() as s:
        assert await float_service.get_pool_balance(s, market_id) == pool_before
    assert (await _order(db_session_factory, oid)).deposit_paid_at is None


@pytest.mark.asyncio
async def test_a_deposit_for_a_live_order_still_goes_to_the_float(client, db_session_factory, monkeypatch):
    """The refund rule must not touch the normal case."""
    oid, token, final, market_id = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    async with db_session_factory() as s:
        o = (await s.execute(select(Order).where(Order.id == uuid.UUID(oid)))).scalar_one()
        o.deposit_paid_at = None
        s.add(Transaction(order_id=o.id, paystack_reference="deposit_ok_1", amount=o.deposit_amount, status=TransactionStatus.PENDING))
        deposit = o.deposit_amount
        await s.commit()
    async with db_session_factory() as s:
        before = await float_service.get_pool_balance(s, market_id)
        await pay_service.confirm_deposit_payment(s, "deposit_ok_1")
        await s.commit()
        assert await float_service.get_pool_balance(s, market_id) - before == deposit
    assert (await _order(db_session_factory, oid)).deposit_paid_at is not None


def test_the_grace_period_is_an_owner_setting_with_a_sensible_default():
    from app.platform_settings.registry import SPECS

    spec = next(s for s in SPECS if s.key == "payment_grace_minutes")
    assert spec.default == 15 and spec.min == 0 and spec.kind == "int"


# --- the job runner -----------------------------------------------------------------------------


@pytest.fixture
def fake_jobs(monkeypatch):
    calls = []

    async def good(db):
        calls.append("good")
        return 3

    async def bad(db):
        calls.append("bad")
        raise RuntimeError("boom")

    jobs = {"good": Job("good", timedelta(seconds=60), "works", good), "bad": Job("bad", timedelta(seconds=60), "fails", bad)}
    monkeypatch.setattr(registry, "BY_NAME", jobs)
    return jobs, calls


@pytest.mark.asyncio
async def test_a_run_is_recorded_and_a_failing_job_leaves_its_trace(db_session_factory, fake_jobs):
    ok = await runner.run_job("good", factory=db_session_factory)
    bad = await runner.run_job("bad", factory=db_session_factory)
    assert (ok.ok, ok.processed) == (True, 3) and bad.ok is False and "boom" in bad.error
    again = await runner.run_job("good", factory=db_session_factory)          # a failure doesn't stop the next job
    assert again.ok is True
    async with db_session_factory() as s:
        runs = (await s.execute(select(JobRun).order_by(JobRun.started_at))).scalars().all()
        assert [(r.job, r.ok, r.processed) for r in runs] == [("good", True, 3), ("bad", False, 0), ("good", True, 3)]
        assert "RuntimeError: boom" in next(r.error for r in runs if not r.ok)


@pytest.mark.asyncio
async def test_a_failing_job_rolls_back_its_own_work(db_session_factory, monkeypatch):
    async def half_then_fail(db):
        db.add(OtpCode(identifier="+2348000000000", code="123456", expires_at=datetime.now(timezone.utc)))
        await db.flush()
        raise RuntimeError("died halfway")

    monkeypatch.setattr(registry, "BY_NAME", {"half": Job("half", timedelta(seconds=60), "x", half_then_fail)})
    result = await runner.run_job("half", factory=db_session_factory)
    assert result.ok is False
    async with db_session_factory() as s:
        assert (await s.execute(select(OtpCode))).scalars().all() == []


@pytest.mark.asyncio
async def test_a_job_someone_else_is_running_is_skipped(db_session_factory, fake_jobs, monkeypatch):
    jobs, calls = fake_jobs

    async def busy(db, name):
        return False
    monkeypatch.setattr("app.core.locks.try_xact_lock", busy)
    assert await runner.run_job("good", factory=db_session_factory) is None
    assert calls == []
    async with db_session_factory() as s:
        assert (await s.execute(select(JobRun))).scalars().all() == []     # nothing done, nothing recorded


def test_lock_keys_are_stable_distinct_and_fit_a_postgres_bigint():
    from app.core.locks import lock_key

    keys = {lock_key(f"job:{j.name}") for j in registry.JOBS}
    assert len(keys) == len(registry.JOBS) and lock_key("job:x") == lock_key("job:x")
    assert all(0 <= k < 2**63 for k in keys)


@pytest.mark.asyncio
async def test_the_real_expiry_job_runs_through_the_runner(client, db_session_factory, monkeypatch):
    oid, *_ = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    await _window_closed(db_session_factory, oid, 1)
    result = await runner.run_job("expire_stale_orders", factory=db_session_factory)
    assert (result.ok, result.processed) == (True, 1)
    assert (await _order(db_session_factory, oid)).status is OrderStatus.CANCELLED_UNPAID


# --- the worker loop ---------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_worker_runs_each_job_only_when_it_is_due():
    ran = []

    async def fake_run(name):
        ran.append(name)

    jobs = [Job("fast", timedelta(seconds=60), "", None), Job("slow", timedelta(hours=1), "", None)]
    due: dict = {}
    assert await worker.run_due(due, 1000.0, jobs=jobs, run=fake_run) == ["fast", "slow"]      # everything runs at start
    assert await worker.run_due(due, 1030.0, jobs=jobs, run=fake_run) == []                    # nothing is due yet
    assert await worker.run_due(due, 1061.0, jobs=jobs, run=fake_run) == ["fast"]              # the 60s job again
    assert await worker.run_due(due, 1000.0 + 3601, jobs=jobs, run=fake_run) == ["fast", "slow"]
    assert ran == ["fast", "slow", "fast", "fast", "slow"]


@pytest.mark.asyncio
async def test_a_stopping_worker_starts_nothing_new():
    ran = []

    async def fake_run(name):
        ran.append(name)

    jobs = [Job("a", timedelta(seconds=60), "", None), Job("b", timedelta(seconds=60), "", None)]
    stop = {"now": False}

    async def run_then_stop(name):
        ran.append(name)
        stop["now"] = True                        # SIGTERM arrives while the first job is running

    await worker.run_due({}, 0.0, jobs=jobs, run=run_then_stop, should_stop=lambda: stop["now"])
    assert ran == ["a"]                           # it finished that one, and began no other


# --- clean-up jobs ----------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_old_sign_in_codes_are_deleted_and_recent_ones_kept(db_session_factory):
    now = datetime.now(timezone.utc)
    async with db_session_factory() as s:
        for name, hours_ago in (("old", 25), ("recent", 23), ("live", -1)):       # expired 25h ago, 23h ago, in an hour
            s.add(OtpCode(identifier=name, code="111111", expires_at=now - timedelta(hours=hours_ago)))
        await s.commit()
    async with db_session_factory() as s:
        from app.auth import service as auth_service

        assert await auth_service.prune_otp_codes(s) == 1
        await s.commit()
        assert {c.identifier for c in (await s.execute(select(OtpCode))).scalars()} == {"recent", "live"}


@pytest.mark.asyncio
async def test_job_history_older_than_two_weeks_is_forgotten(db_session_factory):
    now = datetime.now(timezone.utc)
    async with db_session_factory() as s:
        for name, days in (("old", 15), ("kept", 13)):
            s.add(JobRun(job=name, started_at=now - timedelta(days=days), ok=True, processed=0))
        await s.commit()
    async with db_session_factory() as s:
        assert await runner.prune_runs(s) == 1
        await s.commit()
        assert [r.job for r in (await s.execute(select(JobRun))).scalars()] == ["kept"]


@pytest.mark.asyncio
async def test_unfinished_identity_uploads_are_removed_with_their_cloudinary_asset(db_session_factory, monkeypatch):
    import httpx

    monkeypatch.setattr(settings, "cloudinary_api_key", "key")
    monkeypatch.setattr(settings, "cloudinary_api_secret", "secret")
    deleted = []

    def handler(request: httpx.Request) -> httpx.Response:
        deleted.append(request.url.params.get("public_ids[]"))
        return httpx.Response(200, json={"deleted": {}})
    monkeypatch.setattr(kyc_service, "_transport", httpx.MockTransport(handler))

    now = datetime.now(timezone.utc)
    uid = uuid.uuid4()
    async with db_session_factory() as s:
        s.add(KycUpload(user_id=uid, purpose="selfie", public_id="kyc/stale", created_at=now - timedelta(hours=30)))                            # abandoned
        s.add(KycUpload(user_id=uid, purpose="selfie", public_id="kyc/fresh", created_at=now - timedelta(hours=2)))                             # still in progress
        s.add(KycUpload(user_id=uid, purpose="selfie", public_id="kyc/done", created_at=now - timedelta(hours=30), confirmed_at=now))           # finished long ago
        await s.commit()
    async with db_session_factory() as s:
        assert await kyc_service.prune_unconfirmed(s) == 1
        await s.commit()
        assert {u.public_id for u in (await s.execute(select(KycUpload))).scalars()} == {"kyc/fresh", "kyc/done"}
    assert deleted == ["kyc/stale"]


@pytest.mark.asyncio
async def test_an_upload_whose_asset_cannot_be_removed_is_kept_for_next_time(db_session_factory, monkeypatch):
    import httpx

    monkeypatch.setattr(settings, "cloudinary_api_key", "key")
    monkeypatch.setattr(settings, "cloudinary_api_secret", "secret")
    monkeypatch.setattr(kyc_service, "_transport", httpx.MockTransport(lambda r: httpx.Response(500)))
    async with db_session_factory() as s:
        s.add(KycUpload(user_id=uuid.uuid4(), purpose="selfie", public_id="kyc/stale", created_at=datetime.now(timezone.utc) - timedelta(hours=30)))
        await s.commit()
    async with db_session_factory() as s:
        assert await kyc_service.prune_unconfirmed(s) == 0
        await s.commit()
        assert len((await s.execute(select(KycUpload))).scalars().all()) == 1


# --- the admin view of the worker --------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_owner_sees_what_each_job_last_did_and_which_are_overdue(client, db_session_factory):
    owner = await _owner(client, db_session_factory)
    first = (await client.get("/admin/jobs", headers=owner)).json()
    assert {j["job"] for j in first} == {j.name for j in registry.JOBS}
    assert all(j["last_run"] is None and j["overdue"] is True for j in first)      # never run: the worker isn't up

    await runner.run_job("prune_otp_codes", factory=db_session_factory)
    row = next(j for j in (await client.get("/admin/jobs", headers=owner)).json() if j["job"] == "prune_otp_codes")
    assert row["last_run"]["ok"] is True and row["overdue"] is False and row["last_success_at"]
    assert row["every_seconds"] == 3600


@pytest.mark.asyncio
async def test_only_an_owner_may_look(client, db_session_factory):
    support = await _support(client, db_session_factory)
    assert (await client.get("/admin/jobs", headers=support)).status_code == 403


@pytest.mark.asyncio
async def test_the_manual_expiry_button_still_works(client, db_session_factory, monkeypatch):
    oid, token, final, market_id = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    await _window_closed(db_session_factory, oid, 1)
    owner = await _owner(client, db_session_factory)
    r = await client.post("/payments/expire-stale", headers=owner)
    assert r.status_code == 200 and r.json() == {"cancelled": 1}


@pytest.mark.asyncio
async def test_old_ended_sessions_are_pruned_by_the_registered_job(db_session_factory):
    now = datetime.now(timezone.utc)
    async with db_session_factory() as s:
        s.add(AuthSession(user_id=uuid.uuid4(), refresh_hash="a" * 64, expires_at=now, absolute_expires_at=now,
                          revoked_at=now - timedelta(days=45)))
        await s.commit()
    result = await runner.run_job("prune_auth_sessions", factory=db_session_factory)
    assert (result.ok, result.processed) == (True, 1)
    assert auth_sessions.prune is registry.BY_NAME["prune_auth_sessions"].fn


# --- real concurrency (needs Postgres: TEST_DATABASE_URL) ----------------------------------------------------

postgres_only = pytest.mark.skipif(not ON_POSTGRES, reason="needs real Postgres row/advisory locks (set TEST_DATABASE_URL)")


@postgres_only
@pytest.mark.asyncio
async def test_two_workers_never_cancel_the_same_order_twice(client, db_session_factory, monkeypatch):
    import asyncio

    oid, *_ = await _drive_order_to_awaiting_payment(client, db_session_factory, monkeypatch)
    await _window_closed(db_session_factory, oid, 1)

    results = await asyncio.gather(*[runner.run_job("expire_stale_orders", factory=db_session_factory) for _ in range(4)])

    ran = [r for r in results if r is not None]                      # the others found the job locked and stood aside
    assert sum(r.processed for r in ran) == 1
    assert (await _order(db_session_factory, oid)).status is OrderStatus.CANCELLED_UNPAID
    assert (await _customer(db_session_factory)).non_payment_count == 1          # penalised once, not four times
    assert len(await _notes(db_session_factory, "order_cancelled")) == 1


@postgres_only
@pytest.mark.asyncio
async def test_expiry_leaves_an_order_alone_while_a_payment_is_being_processed(client, db_session_factory, monkeypatch):
    """A payment holds the order's row lock while it settles. Expiry must not
    wait for it, and must not cancel the order out from under it."""
    oid, h, ref, total, market_id = await _awaiting_with_checkout(client, db_session_factory, monkeypatch)
    _paystack_says(monkeypatch, "abandoned")
    await _window_closed(db_session_factory, oid, 60)

    async with db_session_factory() as paying:                        # the payment's transaction, still open
        await paying.execute(select(Order).where(Order.id == uuid.UUID(oid)).with_for_update())
        assert await _expire(db_session_factory) == 0                 # expiry skips the locked row instead of waiting
        assert (await _order(db_session_factory, oid)).status is OrderStatus.AWAITING_PAYMENT
        await pay_service.confirm_payment(paying, ref)                # the payment completes
        await paying.commit()

    assert (await _order(db_session_factory, oid)).status is OrderStatus.PAID
    assert await _expire(db_session_factory) == 0                     # and expiry afterwards has nothing to cancel
