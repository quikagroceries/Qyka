"""The background worker: `python -m app.jobs.worker`.

One process, one loop. Every few seconds it looks at which jobs are due and
runs them, one after another. It is safe to run two copies at once (each job
takes an advisory lock, see runner.py) - a deploy overlapping the old worker is
fine. On SIGTERM (what Render sends when it replaces or stops it) it finishes
the job it is in the middle of and exits.
"""

import asyncio
import logging
import signal
import time
from collections.abc import Awaitable, Callable

import httpx

from app.core.config import settings
from app.core.logging import configure_logging
from app.core.monitoring import init_sentry
from app.jobs.registry import JOBS, Job
from app.jobs.runner import JobResult, run_job

logger = logging.getLogger(__name__)

TICK_SECONDS = 5
HEARTBEAT_EVERY_SECONDS = 60


async def run_due(
    next_due: dict[str, float],
    now: float,
    *,
    jobs: list[Job] | None = None,
    run: Callable[[str], Awaitable[JobResult | None]] = run_job,
    should_stop: Callable[[], bool] = lambda: False,
) -> list[str]:
    """Run every job that is due at `now` and schedule its next run. Returns
    the names that ran. (Separate from the loop so tests can drive it with a
    fake clock and a fake runner.)"""
    ran: list[str] = []
    for job in jobs if jobs is not None else JOBS:
        if should_stop():
            break  # finish what we've started, start nothing new
        if next_due.get(job.name, 0.0) > now:
            continue
        next_due[job.name] = now + job.every.total_seconds()
        await run(job.name)
        ran.append(job.name)
    return ran


async def _heartbeat() -> None:
    """Tell the outside monitor (if one is set up) that the worker is alive."""
    if not settings.jobs_heartbeat_url:
        return
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            await client.get(settings.jobs_heartbeat_url)
    except httpx.HTTPError:
        logger.warning("heartbeat ping failed")


async def main() -> None:
    configure_logging()
    init_sentry("worker")
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    await run_loop(stop)


async def run_loop(stop: asyncio.Event) -> None:
    """Run the jobs until told to stop. (Also used by in_api.py.)"""
    logger.info("worker started with %d jobs", len(JOBS))
    next_due: dict[str, float] = {}
    last_beat = 0.0
    while not stop.is_set():
        now = time.monotonic()
        await run_due(next_due, now, should_stop=stop.is_set)
        if now - last_beat >= HEARTBEAT_EVERY_SECONDS:
            last_beat = now
            await _heartbeat()
        try:
            await asyncio.wait_for(stop.wait(), timeout=TICK_SECONDS)
        except asyncio.TimeoutError:
            pass
    logger.info("worker stopped")


if __name__ == "__main__":
    asyncio.run(main())
