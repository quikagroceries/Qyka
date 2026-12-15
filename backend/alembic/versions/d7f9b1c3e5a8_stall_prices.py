"""stall price lists: what each stall sells and for how much, kept by the vendor (or an agent or the Hub)

Revision ID: d7f9b1c3e5a8
Revises: c6e8a0b2d4f6
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "d7f9b1c3e5a8"
down_revision = "c6e8a0b2d4f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "stall_prices",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), nullable=False),
        sa.Column("item", sa.String(120), nullable=False),
        sa.Column("unit", sa.String(60), nullable=True),
        sa.Column("price", sa.Numeric(12, 2), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("updated_by", UUID(as_uuid=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_stall_prices_seller_id", "stall_prices", ["seller_id"])


def downgrade() -> None:
    op.drop_index("ix_stall_prices_seller_id", table_name="stall_prices")
    op.drop_table("stall_prices")
