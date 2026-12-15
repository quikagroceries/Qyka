"""live tracking: the rider's latest position and Google's live route on an order out for delivery

Revision ID: e3b7c1d9f2a4
Revises: d8f1a3b5c7e9
"""
import sqlalchemy as sa
from alembic import op

revision = "e3b7c1d9f2a4"
down_revision = "d8f1a3b5c7e9"
branch_labels = None
depends_on = None

_COLUMNS = [
    ("rider_latitude", sa.Float()),
    ("rider_longitude", sa.Float()),
    ("rider_heading", sa.Float()),
    ("rider_seen_at", sa.DateTime(timezone=True)),
    ("route_polyline", sa.Text()),
    ("route_eta_at", sa.DateTime(timezone=True)),
    ("route_distance_m", sa.Integer()),
    ("route_computed_at", sa.DateTime(timezone=True)),
]


def upgrade() -> None:
    for name, type_ in _COLUMNS:
        op.add_column("orders", sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    for name, _ in reversed(_COLUMNS):
        op.drop_column("orders", name)
