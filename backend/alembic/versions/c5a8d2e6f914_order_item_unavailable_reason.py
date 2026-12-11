"""order_items: when and why the agent said "not here"

Revision ID: c5a8d2e6f914
Revises: b7e2f4a9c1d3
"""
from alembic import op
import sqlalchemy as sa

revision = "c5a8d2e6f914"
down_revision = "b7e2f4a9c1d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("order_items", sa.Column("unavailable_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("order_items", sa.Column("unavailable_note", sa.String(140), nullable=True))
    # Items already waiting on a customer start their answer window now.
    op.execute("UPDATE order_items SET unavailable_at = now() WHERE availability = 'unavailable'")


def downgrade() -> None:
    op.drop_column("order_items", "unavailable_note")
    op.drop_column("order_items", "unavailable_at")
