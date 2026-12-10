"""waitlist: add name, city, role
Revision ID: c476b0ed89b0
Revises: e2a4c6e8f0b1
Create Date: 2026-12-10 11:35:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'c476b0ed89b0'
down_revision: Union[str, None] = 'e2a4c6e8f0b1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('app_waitlist', sa.Column('name', sa.String(80), nullable=True))
    op.add_column('app_waitlist', sa.Column('city', sa.String(60), nullable=True))
    op.add_column('app_waitlist', sa.Column('role', sa.String(10), nullable=True))


def downgrade() -> None:
    op.drop_column('app_waitlist', 'role')
    op.drop_column('app_waitlist', 'city')
    op.drop_column('app_waitlist', 'name')
