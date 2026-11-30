"""app launch list: who to tell when the apps are in the stores

Revision ID: d1f3b5a7c9e2
Revises: c9e1a3b5d7f9
Create Date: 2026-11-30 23:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'd1f3b5a7c9e2'
down_revision: Union[str, None] = 'c9e1a3b5d7f9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'app_waitlist',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('contact', sa.String(length=254), nullable=False),
        sa.Column('kind', sa.String(length=10), nullable=False),
        sa.Column('app', sa.String(length=10), nullable=False),
        sa.Column('platform', sa.String(length=10), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('notified_at', sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint('contact', 'app', name='uq_app_waitlist_contact_app'),
    )


def downgrade() -> None:
    op.drop_table('app_waitlist')
