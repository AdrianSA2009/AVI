"""gesture library, submissions and samples; activity_logs.kind gets 'admin'

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

CATEGORIES = "category IN ('huruf', 'kata', 'imbuhan')"


def upgrade() -> None:
    op.create_table(
        "gestures",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("category", sa.String(10), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(CATEGORIES, name="gestures_category_check"),
        sa.UniqueConstraint("label", "category", name="gestures_label_category_key"),
    )
    op.create_table(
        "gesture_submissions",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("meaning", sa.String(100), nullable=False),
        sa.Column("category", sa.String(10), nullable=False),
        sa.Column("note", sa.String(500), nullable=False, server_default=""),
        sa.Column("file_name", sa.String(64), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("reject_reason", sa.String(500)),
        sa.Column("reviewed_by", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(CATEGORIES, name="gesture_submissions_category_check"),
        sa.CheckConstraint("status IN ('pending', 'approved', 'rejected')", name="gesture_submissions_status_check"),
    )
    op.create_index("ix_gesture_submissions_status_id", "gesture_submissions", ["status", "id"])
    op.create_index("ix_gesture_submissions_user_id", "gesture_submissions", ["user_id"])
    op.create_table(
        "gesture_samples",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("gesture_id", sa.Integer, sa.ForeignKey("gestures.id", ondelete="CASCADE"), nullable=False),
        sa.Column("submission_id", sa.Integer, sa.ForeignKey("gesture_submissions.id", ondelete="SET NULL")),
        sa.Column("file_name", sa.String(64), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_gesture_samples_gesture_id", "gesture_samples", ["gesture_id"])
    op.drop_constraint("activity_logs_kind_check", "activity_logs", type_="check")
    op.create_check_constraint("activity_logs_kind_check", "activity_logs", "kind IN ('recognition', 'auth', 'admin')")


def downgrade() -> None:
    op.execute("DELETE FROM activity_logs WHERE kind = 'admin'")
    op.drop_constraint("activity_logs_kind_check", "activity_logs", type_="check")
    op.create_check_constraint("activity_logs_kind_check", "activity_logs", "kind IN ('recognition', 'auth')")
    op.drop_table("gesture_samples")
    op.drop_table("gesture_submissions")
    op.drop_table("gestures")
