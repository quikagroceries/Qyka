"""guarantor calls: the phone calls our team makes to confirm each guarantor

Revision ID: e5a7b9c1d3f4
Revises: d4f6a8c0e2b3
Create Date: 2026-11-28 21:00:00.000000

Additive only.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5a7b9c1d3f4'
down_revision: Union[str, None] = 'd4f6a8c0e2b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'guarantor_calls',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('application_id', sa.UUID(), nullable=False),
        sa.Column('slot', sa.Integer(), nullable=False),
        sa.Column('phone', sa.String(length=20), nullable=True),
        sa.Column('outcome', sa.String(length=16), nullable=False),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('called_by', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_guarantor_calls_application_id'), 'guarantor_calls', ['application_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_guarantor_calls_application_id'), table_name='guarantor_calls')
    op.drop_table('guarantor_calls')
