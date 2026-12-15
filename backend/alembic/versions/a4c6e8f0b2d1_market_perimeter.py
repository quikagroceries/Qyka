"""market edges: loops walked around a market on site (pieces of its outline), and whether each new stall was inside them

Revision ID: a4c6e8f0b2d1
Revises: e3b7c1d9f2a4
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "a4c6e8f0b2d1"
down_revision = "e3b7c1d9f2a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "market_outlines",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("market_id", UUID(as_uuid=True), nullable=False),
        sa.Column("points", sa.JSON(), nullable=False),
        sa.Column("area_m2", sa.Float(), nullable=False),
        sa.Column("created_by", UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        # Set when the piece is a small area around a stall an admin included (not a walk).
        sa.Column("from_stall_id", UUID(as_uuid=True), nullable=True),
    )
    op.create_index("ix_market_outlines_market_id", "market_outlines", ["market_id"])
    # No market has been walked yet: no guessed default.
    op.add_column("markets", sa.Column("outline_count", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("markets", sa.Column("edges_updated_at", sa.DateTime(timezone=True), nullable=True))
    # Slack at the market's edge for checks, in metres: more for a market that spills onto the road on busy days.
    op.add_column("markets", sa.Column("edge_margin_m", sa.Integer(), nullable=False, server_default="15"))
    # Stalls registered before this have no check recorded (empty).
    op.add_column("sellers", sa.Column("location_check", sa.String(16), nullable=True))
    op.add_column("sellers", sa.Column("location_accuracy_m", sa.Float(), nullable=True))
    # How far outside the market's edges it was registered from, when it was ("outside": an admin reviews it).
    op.add_column("sellers", sa.Column("location_outside_m", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("sellers", "location_outside_m")
    op.drop_column("sellers", "location_accuracy_m")
    op.drop_column("sellers", "location_check")
    op.drop_column("markets", "edge_margin_m")
    op.drop_column("markets", "edges_updated_at")
    op.drop_column("markets", "outline_count")
    op.drop_index("ix_market_outlines_market_id", table_name="market_outlines")
    op.drop_table("market_outlines")
