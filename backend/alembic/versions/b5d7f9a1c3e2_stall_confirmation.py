"""stalls keep their payout account, a live photo, and a status: only a stall the Hub shopkeeper has confirmed can be paid

Revision ID: b5d7f9a1c3e2
Revises: a4c6e8f0b2d1
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "b5d7f9a1c3e2"
down_revision = "a4c6e8f0b2d1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("sellers", sa.Column("account_number", sa.String(20), nullable=True))
    op.add_column("sellers", sa.Column("bank_code", sa.String(10), nullable=True))
    op.add_column("sellers", sa.Column("account_name", sa.String(120), nullable=True))
    # Stalls that already exist stay as they were ("confirmed", still listed for customers); with no payout
    # account they can't be paid until registered again. New ones start "pending" (set by the app).
    op.add_column("sellers", sa.Column("status", sa.String(16), nullable=False, server_default="confirmed"))
    op.create_index("ix_sellers_status", "sellers", ["status"])
    op.add_column("sellers", sa.Column("photo_ref", sa.Text(), nullable=True))
    op.add_column("sellers", sa.Column("created_by", UUID(as_uuid=True), nullable=True))
    op.create_index("ix_sellers_created_by", "sellers", ["created_by"])
    op.add_column("sellers", sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True))
    op.add_column("sellers", sa.Column("decided_by", UUID(as_uuid=True), nullable=True))
    op.add_column("sellers", sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("sellers", sa.Column("decision_note", sa.Text(), nullable=True))
    # When admins were told it was still waiting for the hub (once, after 10 minutes).
    op.add_column("sellers", sa.Column("escalated_at", sa.DateTime(timezone=True), nullable=True))
    # A stall outside the market's walked edges, suggested to admins: "included" (it grew the market) or "ignored".
    op.add_column("sellers", sa.Column("edge_review", sa.String(16), nullable=True))


def downgrade() -> None:
    for col in ("edge_review", "escalated_at", "decision_note", "decided_at", "decided_by", "created_at"):
        op.drop_column("sellers", col)
    op.drop_index("ix_sellers_created_by", table_name="sellers")
    op.drop_column("sellers", "created_by")
    op.drop_column("sellers", "photo_ref")
    op.drop_index("ix_sellers_status", table_name="sellers")
    for col in ("status", "account_name", "bank_code", "account_number"):
        op.drop_column("sellers", col)
