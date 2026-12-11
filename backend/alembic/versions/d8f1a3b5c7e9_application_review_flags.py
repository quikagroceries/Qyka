"""application review flags: the exact parts an admin sent back

Revision ID: d8f1a3b5c7e9
Revises: c5a8d2e6f914
"""
import sqlalchemy as sa
from alembic import op

revision = "d8f1a3b5c7e9"
down_revision = "c5a8d2e6f914"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("agent_applications", sa.Column("review_flags", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("agent_applications", "review_flags")
