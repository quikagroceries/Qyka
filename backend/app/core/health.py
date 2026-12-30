"""Is this server fit to take traffic? (GET /health/ready, what Render's health
check calls.)

Ready means: the database answers within four seconds, and - on a deployed
server - it has been migrated to exactly the version this code expects. During a
deploy the old version keeps serving until the new one reports ready, so a
build that can't reach the database, or whose migration didn't run, never
replaces a working one.

Deliberately NOT checked here: whether the background worker is alive. A stuck
worker must not take the API out of rotation; that is what the worker's
heartbeat ping and GET /admin/jobs are for.
"""

import asyncio
import contextlib
from functools import lru_cache
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

# Long enough to open a fresh encrypted connection to a database outside Render (Neon), and still inside
# Render's own 5-second limit on a health check.
_DB_TIMEOUT_SECONDS = 4

_BACKEND_ROOT = Path(__file__).resolve().parents[2]


@lru_cache(maxsize=1)
def code_revision() -> str | None:
    """The newest migration this code knows about."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    cfg = Config(str(_BACKEND_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(_BACKEND_ROOT / "alembic"))
    return ScriptDirectory.from_config(cfg).get_current_head()


async def check_ready(db: AsyncSession) -> tuple[bool, str, str | None]:
    """(ready, reason if not, database revision). Never raises."""
    try:
        await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=_DB_TIMEOUT_SECONDS)
    except Exception:  # noqa: BLE001 - any failure means "not ready"
        # An attempt cut off half-way leaves the session unusable: clear it, or the commit that ends the
        # request fails and this answers 500 instead of 503.
        with contextlib.suppress(Exception):
            await db.rollback()
        return False, "database", None
    if not settings.is_deployed:
        return True, "", None  # development and tests build their tables directly: no migration history to compare
    try:
        applied = (await asyncio.wait_for(db.execute(text("SELECT version_num FROM alembic_version")), timeout=2)).scalar_one_or_none()
    except Exception:  # noqa: BLE001
        return False, "migrations", None
    if applied != code_revision():
        return False, "migrations", applied
    return True, "", applied
