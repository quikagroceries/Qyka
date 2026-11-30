"""shopkeepers apply in Qyka Hub; a new hub goes live after its setup checklist

Revision ID: a7c9e1b3d5f7
Revises: f6b8c0d2e4a5
Create Date: 2026-11-30 12:00:00.000000

* kycpurpose gains STALL_PHOTO (a hub applicant's stall, front and inside).
* hubs.setup_completed_at: until it's set the hub takes no drop-offs. Every
  hub that already exists is working today, so it is backfilled as set up.
* hubs.invite_sent_at: when our team last sent the WhatsApp invite.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c9e1b3d5f7'
down_revision: Union[str, None] = 'f6b8c0d2e4a5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ADD VALUE can't run inside a transaction block on older Postgres.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE kycpurpose ADD VALUE IF NOT EXISTS 'STALL_PHOTO'")
    op.add_column('hubs', sa.Column('setup_completed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('hubs', sa.Column('invite_sent_at', sa.DateTime(timezone=True), nullable=True))
    op.execute('UPDATE hubs SET setup_completed_at = created_at')


def downgrade() -> None:
    op.drop_column('hubs', 'invite_sent_at')
    op.drop_column('hubs', 'setup_completed_at')
    # Postgres can't drop one value from an enum; STALL_PHOTO stays, unused.
