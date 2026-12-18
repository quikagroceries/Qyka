"""WhatsApp order updates: the customer's opt-in, and the messages sent

Revision ID: f7a8b9c0d1e2
Revises: e5f6a7b8c9d1
Create Date: 2026-12-18
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f7a8b9c0d1e2"
down_revision: Union[str, None] = "e5f6a7b8c9d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("whatsapp_updates", sa.Boolean(), nullable=True))
    op.add_column("users", sa.Column("whatsapp_unreachable_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        "whatsapp_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("wamid", sa.String(128), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("kind", sa.String(50), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="sent"),
        sa.Column("error_code", sa.Integer(), nullable=True),
        sa.Column("sms_fallback", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_whatsapp_messages_wamid", "whatsapp_messages", ["wamid"], unique=True)
    op.create_index("ix_whatsapp_messages_user_id", "whatsapp_messages", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_whatsapp_messages_user_id", table_name="whatsapp_messages")
    op.drop_index("ix_whatsapp_messages_wamid", table_name="whatsapp_messages")
    op.drop_table("whatsapp_messages")
    op.drop_column("users", "whatsapp_unreachable_at")
    op.drop_column("users", "whatsapp_updates")
