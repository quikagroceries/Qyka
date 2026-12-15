"""receipt photos: where each was taken, as checked by the server (flagged to admins, never blocking a payment)

Revision ID: c6e8a0b2d4f6
Revises: b5d7f9a1c3e2
"""
import sqlalchemy as sa
from alembic import op

revision = "c6e8a0b2d4f6"
down_revision = "b5d7f9a1c3e2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("vendor_transfers", sa.Column("photo_check", sa.String(16), nullable=True))
    op.add_column("vendor_transfers", sa.Column("photo_latitude", sa.Float(), nullable=True))
    op.add_column("vendor_transfers", sa.Column("photo_longitude", sa.Float(), nullable=True))
    op.add_column("vendor_transfers", sa.Column("photo_accuracy_m", sa.Float(), nullable=True))


def downgrade() -> None:
    for col in ("photo_accuracy_m", "photo_longitude", "photo_latitude", "photo_check"):
        op.drop_column("vendor_transfers", col)
