"""Remove flame sensor alert columns and flame activity event type.

Revision ID: 20261201_01
Revises: 20261129_01
Create Date: 2026-12-01
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261201_01"
down_revision: Union[str, None] = "20261129_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("DELETE FROM parking_activity_events WHERE event_type = 'flame'")
    op.drop_constraint(
        "ck_parking_activity_events_type",
        "parking_activity_events",
        type_="check",
    )
    op.create_check_constraint(
        "ck_parking_activity_events_type",
        "parking_activity_events",
        "event_type IN ('entry', 'exit', 'offline', 'online', 'lighting', 'barrier', 'queue')",
    )

    op.drop_column("gateway_status", "last_flame_at")
    op.drop_column("gateway_status", "flame_raw_value")
    op.drop_column("gateway_status", "flame_device_id")
    op.drop_column("gateway_status", "flame_detected")


def downgrade() -> None:
    op.add_column(
        "gateway_status",
        sa.Column(
            "flame_detected",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column(
        "gateway_status",
        sa.Column("flame_device_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "gateway_status",
        sa.Column("flame_raw_value", sa.Float(), nullable=True),
    )
    op.add_column(
        "gateway_status",
        sa.Column("last_flame_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.drop_constraint(
        "ck_parking_activity_events_type",
        "parking_activity_events",
        type_="check",
    )
    op.create_check_constraint(
        "ck_parking_activity_events_type",
        "parking_activity_events",
        "event_type IN ('entry', 'exit', 'offline', 'online', 'lighting', 'barrier', 'queue', 'flame')",
    )
