"""Cross-process locks.

Postgres advisory locks let two copies of the job worker (a deploy overlapping
the old one, someone scaling up) agree that only one runs a given job at a
time. They are held for the rest of the transaction and released on its own at
commit or rollback, so a crashed worker can never leave one stuck.

SQLite (the tests) has no such thing and runs one process anyway, so there the
lock is a no-op that always succeeds - which means concurrency is only truly
exercised on Postgres (see concurrency_check.py at the repo root).
"""

import hashlib

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


def lock_key(name: str) -> int:
    """A stable signed 63-bit number for a lock name (Postgres wants a bigint)."""
    return int.from_bytes(hashlib.sha256(name.encode()).digest()[:8], "big") >> 1


async def try_xact_lock(db: AsyncSession, name: str) -> bool:
    """Take the named lock for the rest of this transaction if nobody holds it.
    Returns False (without waiting) when someone else does."""
    if db.get_bind().dialect.name != "postgresql":
        return True
    result = await db.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": lock_key(name)})
    return bool(result.scalar())


async def xact_lock(db: AsyncSession, name: str) -> None:
    """Take the named lock for the rest of this transaction, WAITING if someone else holds it. Used to make a
    "check, then insert" step atomic per key (two simultaneous requests for the same thing queue up and the second
    sees the first's result). A no-op on SQLite, which the tests run on."""
    if db.get_bind().dialect.name != "postgresql":
        return
    await db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": lock_key(name)})
