"""Running one job, safely.

Each run gets its own database session and transaction, takes the job's
advisory lock (so two workers never run the same job at once), and is recorded
in job_runs whether it worked or not. A job that raises rolls back its own
work and reports the failure; it never takes the worker down with it.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core import locks
from app.core.database import AsyncSessionLocal
from app.core.monitoring import capture_job_failure
from app.jobs.models import JobRun

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class JobResult:
    job: str
    ok: bool
    processed: int
    error: str | None = None


async def run_job(name: str, *, factory: async_sessionmaker[AsyncSession] | None = None) -> JobResult | None:
    """Run the named job once. Returns None when another worker is already
    running it (nothing was done, nothing is recorded)."""
    from app.jobs.registry import BY_NAME  # late: the registry imports services that import this module's neighbours

    job = BY_NAME[name]
    factory = factory or AsyncSessionLocal
    started = datetime.now(timezone.utc)
    ok, processed, error = True, 0, None

    async with factory() as db:
        try:
            if not await locks.try_xact_lock(db, f"job:{name}"):
                return None
            processed = int(await job.fn(db) or 0)
            await db.commit()
        except Exception as exc:  # noqa: BLE001 - a failing job must never stop the worker
            await db.rollback()
            ok, error = False, f"{type(exc).__name__}: {exc}"[:2000]
            logger.exception("job %s failed", name, extra={"job": name})
            capture_job_failure(name, exc)

    # Recorded on its own so a failed job still leaves its trace.
    async with factory() as db:
        db.add(JobRun(job=name, started_at=started, finished_at=datetime.now(timezone.utc), ok=ok, processed=processed, error=error))
        await db.commit()
    if processed:
        logger.info("job %s: %s handled", name, processed)
    return JobResult(job=name, ok=ok, processed=processed, error=error)


async def prune_runs(db: AsyncSession, *, older_than_days: int = 14) -> int:
    """Forget job_runs older than two weeks."""
    from datetime import timedelta

    from sqlalchemy import delete

    result = await db.execute(
        delete(JobRun).where(JobRun.started_at < datetime.now(timezone.utc) - timedelta(days=older_than_days))
    )
    return result.rowcount or 0
