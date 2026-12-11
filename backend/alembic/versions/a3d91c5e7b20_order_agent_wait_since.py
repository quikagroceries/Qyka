"""orders.agent_wait_since: customer asked to be told when an agent is free

Revision ID: a3d91c5e7b20
Revises: fc8735db4a72
"""
from alembic import op
import sqlalchemy as sa

revision = "a3d91c5e7b20"
down_revision = "fc8735db4a72"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("agent_wait_since", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "agent_wait_since")
