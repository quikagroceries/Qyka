"""the shopping list as a voice note, on orders

Revision ID: a1b2c3d4e5f7
Revises: e8a0c2d4f6b9
Create Date: 2026-12-17 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1b2c3d4e5f7'
down_revision: Union[str, None] = 'e8a0c2d4f6b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('orders', sa.Column('voice_note_url', sa.Text(), nullable=True))
    op.add_column('orders', sa.Column('voice_note_seconds', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('orders', 'voice_note_seconds')
    op.drop_column('orders', 'voice_note_url')
