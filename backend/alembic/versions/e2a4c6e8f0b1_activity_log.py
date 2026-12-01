"""activity log: everything agents, riders, hubs and customers do, and where riders/agents were on a job

Revision ID: e2a4c6e8f0b1
Revises: d1f3b5a7c9e2
Create Date: 2026-12-01 12:00:00.000000

Both tables start empty: the log begins now. Kept 12 months (job "prune_activity").
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'e2a4c6e8f0b1'
down_revision: Union[str, None] = 'd1f3b5a7c9e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

U = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        'activity_events',
        sa.Column('id', U, primary_key=True),
        sa.Column('at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('kind', sa.String(60), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('actor_id', U, nullable=True),
        sa.Column('actor_role', sa.String(20), nullable=True),
        sa.Column('order_id', U, nullable=True),
        sa.Column('market_id', U, nullable=True),
        sa.Column('hub_id', U, nullable=True),
        sa.Column('customer_id', U, nullable=True),
        sa.Column('agent_id', U, nullable=True),
        sa.Column('rider_id', U, nullable=True),
        sa.Column('latitude', sa.Float(), nullable=True),
        sa.Column('longitude', sa.Float(), nullable=True),
        sa.Column('detail', sa.JSON(), nullable=True),
    )
    for col in ('kind', 'actor_id', 'order_id', 'hub_id', 'customer_id', 'agent_id', 'rider_id'):
        op.create_index(f'ix_activity_events_{col}', 'activity_events', [col])
    op.create_index('ix_activity_events_at', 'activity_events', ['at'])
    op.create_table(
        'location_pings',
        sa.Column('id', U, primary_key=True),
        sa.Column('user_id', U, nullable=False),
        sa.Column('role', sa.String(20), nullable=False),
        sa.Column('order_id', U, nullable=True),
        sa.Column('at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('accuracy_m', sa.Float(), nullable=True),
    )
    op.create_index('ix_location_pings_user_at', 'location_pings', ['user_id', 'at'])
    op.create_index('ix_location_pings_order_id', 'location_pings', ['order_id'])


def downgrade() -> None:
    op.drop_table('location_pings')
    op.drop_table('activity_events')
