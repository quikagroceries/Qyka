"""stalls: the Hub shopkeeper's pin of where a stall really is (more accurate than the agent's quick reading)

Revision ID: e8a0c2d4f6b9
Revises: d7f9b1c3e5a8
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "e8a0c2d4f6b9"
down_revision = "d7f9b1c3e5a8"
branch_labels = None
depends_on = None

COLUMNS = [
    ("pinned_latitude", sa.Float()),
    ("pinned_longitude", sa.Float()),
    ("pinned_accuracy_m", sa.Float()),
    ("pinned_at", sa.DateTime(timezone=True)),
    ("pinned_by", UUID(as_uuid=True)),
]


def upgrade() -> None:
    for name, kind in COLUMNS:
        op.add_column("sellers", sa.Column(name, kind, nullable=True))


def downgrade() -> None:
    for name, _ in reversed(COLUMNS):
        op.drop_column("sellers", name)
