from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

_pool = (
    # pool_pre_ping: a connection the database dropped while idle (a restart, a
    # failover) is replaced instead of failing a request; pool_recycle retires
    # connections before a proxy or the server would. (SQLite has no pool to size.)
    {"pool_pre_ping": True, "pool_recycle": 1800, "pool_size": settings.db_pool_size, "max_overflow": settings.db_max_overflow}
    if settings.database_url.startswith("postgresql")
    else {}
)
engine = create_async_engine(settings.database_url, echo=settings.debug, **_pool)
AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False
)


class Base(DeclarativeBase):
    """Base class for all ORM models."""


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
