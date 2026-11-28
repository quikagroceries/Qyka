"""market change requests: an agent asks to move to another market

Revision ID: d4f6a8c0e2b3
Revises: c3e5a7b9d1f2
Create Date: 2026-11-28 20:00:00.000000

Additive only.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4f6a8c0e2b3'
down_revision: Union[str, None] = 'c3e5a7b9d1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'market_change_requests',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('from_market_id', sa.UUID(), nullable=True),
        sa.Column('to_market_id', sa.UUID(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
        sa.Column('decided_by', sa.UUID(), nullable=True),
        sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('decision_note', sa.String(length=500), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_market_change_requests_user_id'), 'market_change_requests', ['user_id'], unique=False)
    op.create_index(op.f('ix_market_change_requests_status'), 'market_change_requests', ['status'], unique=False)
    op.create_index(
        'uq_market_change_one_open_per_agent', 'market_change_requests', ['user_id'], unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    op.drop_index('uq_market_change_one_open_per_agent', table_name='market_change_requests')
    op.drop_index(op.f('ix_market_change_requests_status'), table_name='market_change_requests')
    op.drop_index(op.f('ix_market_change_requests_user_id'), table_name='market_change_requests')
    op.drop_table('market_change_requests')
