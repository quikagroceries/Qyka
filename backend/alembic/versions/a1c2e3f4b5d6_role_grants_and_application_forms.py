"""role grants, private KYC uploads, full application forms

Revision ID: a1c2e3f4b5d6
Revises: e7f8a9b0c1d2
Create Date: 2026-11-28 00:00:00.000000

users.role stays as the DB column (the Python attribute is now active_role,
so any leftover `user.role` fails loudly) - no Postgres rename is needed and
a rolling deploy's old code keeps working against it.

PRE-LAUNCH ONLY: dropping users.has_customer_side here is a breaking change.
After launch, migrations must be backwards compatible (expand, deploy,
contract) - do not copy this pattern.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from app.core.role_backfill import backfill_grants, restore_old_roles


revision: str = 'a1c2e3f4b5d6'
down_revision: Union[str, None] = 'e7f8a9b0c1d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # New enum values can't be used in the transaction that adds them, so
    # they go in outside it (same as the shopkeeper migration).
    with op.get_context().autocommit_block():
        for value in ('DRAFT', 'CHANGES_REQUESTED', 'WITHDRAWN'):
            op.execute(f"ALTER TYPE applicationstatus ADD VALUE IF NOT EXISTS '{value}'")

    op.create_table(
        'role_grants',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('role', postgresql.ENUM(name='userrole', create_type=False), nullable=False),
        sa.Column('status', sa.Enum('ACTIVE', 'SUSPENDED', 'REVOKED', name='grantstatus'),
                  server_default='ACTIVE', nullable=False),
        sa.Column('application_id', sa.UUID(), nullable=True),
        sa.Column('granted_by', sa.UUID(), nullable=True),
        sa.Column('granted_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('suspended_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('suspended_by', sa.UUID(), nullable=True),
        sa.Column('suspension_reason', sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'role', name='uq_role_grants_user_role'),
    )
    op.create_index(op.f('ix_role_grants_user_id'), 'role_grants', ['user_id'], unique=False)

    op.create_table(
        'kyc_uploads',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('purpose', sa.Enum(
            'ID_DOCUMENT', 'SELFIE', 'ADDRESS_PROOF', 'GUARANTOR_ADDRESS_PROOF',
            'DRIVERS_LICENCE', 'VEHICLE_PAPERS', 'VEHICLE_PHOTO', name='kycpurpose'), nullable=False),
        sa.Column('public_id', sa.String(length=200), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('confirmed_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_kyc_uploads_user_id'), 'kyc_uploads', ['user_id'], unique=False)

    op.add_column('agent_applications', sa.Column('form_encrypted', sa.Text(), nullable=True))
    op.add_column('agent_applications', sa.Column('form_version', sa.Integer(), server_default='1', nullable=False))
    op.add_column('agent_applications', sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('agent_applications', sa.Column(
        'updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.add_column('agent_applications', sa.Column('review_note', sa.Text(), nullable=True))
    # Applications already waiting were submitted when they were created.
    op.execute("UPDATE agent_applications SET submitted_at = created_at")

    backfill_grants(op.get_bind())
    op.drop_column('users', 'has_customer_side')


def downgrade() -> None:
    op.add_column('users', sa.Column('has_customer_side', sa.Boolean(), server_default=sa.true(), nullable=False))
    restore_old_roles(op.get_bind())
    op.drop_column('agent_applications', 'review_note')
    op.drop_column('agent_applications', 'updated_at')
    op.drop_column('agent_applications', 'submitted_at')
    op.drop_column('agent_applications', 'form_version')
    op.drop_column('agent_applications', 'form_encrypted')
    op.drop_index(op.f('ix_kyc_uploads_user_id'), table_name='kyc_uploads')
    op.drop_table('kyc_uploads')
    op.execute('DROP TYPE IF EXISTS kycpurpose')
    op.drop_index(op.f('ix_role_grants_user_id'), table_name='role_grants')
    op.drop_table('role_grants')
    op.execute('DROP TYPE IF EXISTS grantstatus')
    # Postgres can't drop enum values: DRAFT / CHANGES_REQUESTED / WITHDRAWN
    # stay in applicationstatus after a downgrade, unused.
