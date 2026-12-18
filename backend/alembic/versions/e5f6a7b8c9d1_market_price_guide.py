"""market price guide: what everyday items usually cost at each market

Revision ID: e5f6a7b8c9d1
Revises: d4e5f6a7b8c0
Create Date: 2026-12-18 17:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'e5f6a7b8c9d1'
down_revision: Union[str, None] = 'd4e5f6a7b8c0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'market_prices',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('market_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('markets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('item', sa.String(length=80), nullable=False),
        sa.Column('unit', sa.String(length=60), nullable=True),
        sa.Column('category', sa.String(length=20), nullable=False),
        sa.Column('price_low', sa.Numeric(12, 2), nullable=False),
        sa.Column('price_high', sa.Numeric(12, 2), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_by_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('updated_by_role', sa.String(length=10), nullable=False),
    )
    op.create_index('ix_market_prices_market_id', 'market_prices', ['market_id'])


def downgrade() -> None:
    op.drop_index('ix_market_prices_market_id', table_name='market_prices')
    op.drop_table('market_prices')
