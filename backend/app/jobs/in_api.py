"""Running the background jobs inside the API, instead of in a worker of their own.

Switched on with JOBS_IN_API=1, for a small setup that doesn't pay for a separate
worker (app/jobs/worker.py). The jobs then run only while the API itself is awake:
on a host that puts an idle API to sleep they pause with it, and catch up when it
wakes. Don't rely on that once real customers are ordering.

The API runs as several processes (WEB_CONCURRENCY). One of them, whichever holds
the lock file, does the jobs; if it dies the system lets go of the file and another
process takes over. Two servers at once (a deploy overlapping the old one) are kept
apart by the database lock each job takes, as for the worker.
"""

import asyncio
import contextlib
import fcntl
import logging
import os
import tempfile
from collections.abc import AsyncIterator, Awaitable, Callable

from app.core.config import settings
from app.jobs.worker import run_loop

logger = logging.getLogger(__name__)

LOCK_PATH = os.path.join(tempfile.gettempdir(), "qyka-jobs.lock")
# How long to wait before trying again: for the lock file, or after the database couldn't be reached.
RETRY_SECONDS = 15
# How long a stopping server waits for the job it is in the middle of.
STOP_SECONDS = 20


async def _pause(stop: asyncio.Event, seconds: float) -> None:
    with contextlib.suppress(asyncio.TimeoutError):
        await asyncio.wait_for(stop.wait(), timeout=seconds)


async def _supervise(stop: asyncio.Event, loop: Callable[[asyncio.Event], Awaitable[None]], lock_path: str) -> None:
    with open(lock_path, "a") as lock:  # closing the file lets go of the lock
        while not stop.is_set():
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                await _pause(stop, RETRY_SECONDS)  # another process of this server has the jobs
        while not stop.is_set():
            try:
                await loop(stop)
            except Exception:  # noqa: BLE001 - nobody restarts this for us, as Render would a worker
                logger.exception("background jobs stopped; starting them again")
                await _pause(stop, RETRY_SECONDS)


@contextlib.asynccontextmanager
async def jobs_running(
    *, loop: Callable[[asyncio.Event], Awaitable[None]] = run_loop, lock_path: str = LOCK_PATH
) -> AsyncIterator[None]:
    """Run the jobs for as long as the API is up (nothing at all unless JOBS_IN_API is on)."""
    if not settings.jobs_in_api:
        yield
        return
    stop = asyncio.Event()
    task = asyncio.create_task(_supervise(stop, loop, lock_path), name="background-jobs")
    try:
        yield
    finally:
        stop.set()
        # wait_for cancels a job that takes too long; its transaction rolls back and it runs again next time.
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(task, timeout=STOP_SECONDS)
