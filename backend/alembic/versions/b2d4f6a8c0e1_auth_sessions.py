"""auth sessions: refresh tokens and per-device sign-ins

Revision ID: b2d4f6a8c0e1
Revises: a1c2e3f4b5d6
Create Date: 2026-11-28 12:00:00.000000

Additive only. Tokens issued before this change have no session and stop
working when this ships (everyone signs in again once) - fine before launch.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b2d4f6a8c0e1'
down_revision: Union[str, None] = 'a1c2e3f4b5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'auth_sessions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('refresh_hash', sa.String(length=64), nullable=False),
        sa.Column('previous_hash', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('last_used_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('rotated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('absolute_expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revoked_reason', sa.String(length=30), nullable=True),
        sa.Column('device_label', sa.String(length=120), nullable=True),
        sa.Column('client', sa.String(length=10), nullable=False, server_default='mobile'),
        sa.Column('refresh_window_started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('refresh_count', sa.Integer(), nullable=False, server_default='0'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_auth_sessions_user_id'), 'auth_sessions', ['user_id'], unique=False)
    op.create_index(op.f('ix_auth_sessions_refresh_hash'), 'auth_sessions', ['refresh_hash'], unique=True)
    op.create_index(op.f('ix_auth_sessions_previous_hash'), 'auth_sessions', ['previous_hash'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_auth_sessions_previous_hash'), table_name='auth_sessions')
    op.drop_index(op.f('ix_auth_sessions_refresh_hash'), table_name='auth_sessions')
    op.drop_index(op.f('ix_auth_sessions_user_id'), table_name='auth_sessions')
    op.drop_table('auth_sessions')
