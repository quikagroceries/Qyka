"""The background jobs running inside the API (JOBS_IN_API)."""

import asyncio

import pytest

from app.core.config import Settings, settings
from app.jobs import in_api


class Loop:
    """Stands in for the worker's loop: counts its starts, and runs until told to stop."""

    def __init__(self, failures: int = 0):
        self.starts, self.running, self.failures = 0, 0, failures

    async def __call__(self, stop: asyncio.Event) -> None:
        self.starts += 1
        if self.starts <= self.failures:
            raise ConnectionError("the database is away")
        self.running += 1
        try:
            await stop.wait()
        finally:
            self.running -= 1


@pytest.fixture(autouse=True)
def _on_and_quick(monkeypatch):
    monkeypatch.setattr(settings, "jobs_in_api", True)
    monkeypatch.setattr(in_api, "RETRY_SECONDS", 0.01)


async def _until(check):
    for _ in range(200):
        if check():
            return
        await asyncio.sleep(0.01)
    raise AssertionError("never happened")


def test_it_is_off_unless_asked_for():
    assert Settings.model_fields["jobs_in_api"].default is False


@pytest.mark.asyncio
async def test_switched_off_nothing_runs(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "jobs_in_api", False)
    loop = Loop()
    async with in_api.jobs_running(loop=loop, lock_path=str(tmp_path / "l")):
        await asyncio.sleep(0.05)
    assert loop.starts == 0
    assert not (tmp_path / "l").exists()


@pytest.mark.asyncio
async def test_the_jobs_run_while_the_api_is_up_and_stop_with_it(tmp_path):
    loop = Loop()
    async with in_api.jobs_running(loop=loop, lock_path=str(tmp_path / "l")):
        await _until(lambda: loop.running == 1)
    assert loop.running == 0


@pytest.mark.asyncio
async def test_only_one_process_does_the_jobs_and_another_takes_over(tmp_path):
    path = str(tmp_path / "l")
    first, second = Loop(), Loop()
    one = in_api.jobs_running(loop=first, lock_path=path)
    two = in_api.jobs_running(loop=second, lock_path=path)
    await one.__aenter__()
    await _until(lambda: first.running == 1)
    await two.__aenter__()
    await asyncio.sleep(0.1)
    assert second.starts == 0
    await one.__aexit__(None, None, None)
    await _until(lambda: second.running == 1)
    await two.__aexit__(None, None, None)


@pytest.mark.asyncio
async def test_a_database_outage_does_not_stop_the_jobs_for_good(tmp_path):
    loop = Loop(failures=2)
    async with in_api.jobs_running(loop=loop, lock_path=str(tmp_path / "l")):
        await _until(lambda: loop.running == 1)
    assert loop.starts == 3


@pytest.mark.asyncio
async def test_a_stuck_job_does_not_hold_up_a_stopping_server(monkeypatch, tmp_path):
    monkeypatch.setattr(in_api, "STOP_SECONDS", 0.05)
    started, cancelled = asyncio.Event(), asyncio.Event()

    async def stuck(stop):
        started.set()
        try:
            await asyncio.sleep(60)
        except asyncio.CancelledError:
            cancelled.set()
            raise

    async with in_api.jobs_running(loop=stuck, lock_path=str(tmp_path / "l")):
        await asyncio.wait_for(started.wait(), 1)
    assert cancelled.is_set()
