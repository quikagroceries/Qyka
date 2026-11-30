"""a super admin level above owners, and two-factor sign-in for admins

Revision ID: b8d0f2a4c6e8
Revises: a7c9e1b3d5f7
Create Date: 2026-11-30 18:00:00.000000

* adminlevel gains SUPER. The BOOTSTRAP_ADMIN_EMAIL account is made super on
  the next start (admin.service.bootstrap_admin); nobody else changes level.
* users gain the authenticator-app columns (all empty: nobody has 2FA yet).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b8d0f2a4c6e8'
down_revision: Union[str, None] = 'a7c9e1b3d5f7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE adminlevel ADD VALUE IF NOT EXISTS 'SUPER'")
    op.add_column('users', sa.Column('totp_secret_encrypted', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('totp_enabled_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('totp_recovery', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('totp_last_step', sa.Integer(), nullable=True))
    op.add_column('users', sa.Column('totp_failures', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('users', sa.Column('totp_locked_until', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    for col in ('totp_locked_until', 'totp_failures', 'totp_last_step', 'totp_recovery', 'totp_enabled_at', 'totp_secret_encrypted'):
        op.drop_column('users', col)
    # Postgres can't drop an enum value: SUPER stays, unused (demote supers to OWNER first).
    op.execute("UPDATE users SET admin_level = 'OWNER' WHERE admin_level = 'SUPER'")
