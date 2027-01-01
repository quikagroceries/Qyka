"""Orders can go out with an outside courier

Revision ID: b9c0d1e2f3a5
Revises: a8b9c0d1e2f4
Create Date: 2027-01-01
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b9c0d1e2f3a5"
down_revision: Union[str, None] = "a8b9c0d1e2f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    op.add_column("orders", sa.Column("courier_name", sa.String(120), nullable=True))
    op.add_column("orders", sa.Column("courier_phone", sa.String(20), nullable=True))
    op.add_column("orders", sa.Column("courier_cost", sa.Numeric(12, 2), nullable=True))

def downgrade() -> None:
    op.drop_column("orders", "courier_cost")
    op.drop_column("orders", "courier_phone")
    op.drop_column("orders", "courier_name")
