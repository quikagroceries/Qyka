"""waitlist: when each sign-up went out in the owners' daily digest

Revision ID: fc8735db4a72
Revises: c476b0ed89b0
Create Date: 2026-12-10 15:00:00.000000

Sign-ups from before the digest existed are marked as already reported (at the
time they joined), so the first digest holds only new people, not the whole list.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'fc8735db4a72'
down_revision: Union[str, None] = 'c476b0ed89b0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('app_waitlist', sa.Column('reported_at', sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE app_waitlist SET reported_at = created_at")


def downgrade() -> None:
    op.drop_column('app_waitlist', 'reported_at')
