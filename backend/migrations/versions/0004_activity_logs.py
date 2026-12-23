"""activity_logs: recognition and auth events for the admin log page

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "activity_logs",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("event", sa.String(20), nullable=False),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("label", sa.String(100)),
        sa.Column("confidence", sa.Float),
        sa.Column("latency_ms", sa.Integer),
        sa.Column("status", sa.String(12), nullable=False),
        sa.CheckConstraint("kind IN ('recognition', 'auth')", name="activity_logs_kind_check"),
        sa.CheckConstraint("status IN ('ok', 'unrecognized', 'failed')", name="activity_logs_status_check"),
    )
    op.create_index("ix_activity_logs_created_at", "activity_logs", ["created_at"])
    op.create_index("ix_activity_logs_kind_created_at", "activity_logs", ["kind", "created_at"])


def downgrade() -> None:
    op.drop_table("activity_logs")
