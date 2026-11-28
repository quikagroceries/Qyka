"""chat photos carry when and where they were taken

Revision ID: f6b8c0d2e4a5
Revises: e5a7b9c1d3f4
Create Date: 2026-11-28 22:00:00.000000

Additive only: four nullable columns on messages.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6b8c0d2e4a5'
down_revision: Union[str, None] = 'e5a7b9c1d3f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('messages', sa.Column('photo_taken_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('messages', sa.Column('photo_latitude', sa.Float(), nullable=True))
    op.add_column('messages', sa.Column('photo_longitude', sa.Float(), nullable=True))
    op.add_column('messages', sa.Column('photo_accuracy_m', sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column('messages', 'photo_accuracy_m')
    op.drop_column('messages', 'photo_longitude')
    op.drop_column('messages', 'photo_latitude')
    op.drop_column('messages', 'photo_taken_at')
