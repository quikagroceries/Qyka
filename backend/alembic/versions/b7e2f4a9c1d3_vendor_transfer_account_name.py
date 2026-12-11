"""vendor_transfers.account_name: who the bank says received each stall payment

Revision ID: b7e2f4a9c1d3
Revises: a3d91c5e7b20
"""
from alembic import op
import sqlalchemy as sa

revision = "b7e2f4a9c1d3"
down_revision = "a3d91c5e7b20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("vendor_transfers", sa.Column("account_name", sa.String(120), nullable=True))


def downgrade() -> None:
    op.drop_column("vendor_transfers", "account_name")
