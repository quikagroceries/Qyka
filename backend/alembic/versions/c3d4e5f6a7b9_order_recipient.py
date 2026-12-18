"""order recipient: delivering to someone else (their name and phone)

Revision ID: c3d4e5f6a7b9
Revises: b2c3d4e5f6a8
Create Date: 2026-12-18 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3d4e5f6a7b9'
down_revision: Union[str, None] = 'b2c3d4e5f6a8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('orders', sa.Column('recipient_name', sa.String(length=80), nullable=True))
    op.add_column('orders', sa.Column('recipient_phone', sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column('orders', 'recipient_phone')
    op.drop_column('orders', 'recipient_name')
