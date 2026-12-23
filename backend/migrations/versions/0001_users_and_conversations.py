"""users, conversations, conversation_members

Baseline. Databases created earlier by create_all already have these tables, so each one is
created only when missing; those databases are simply stamped at this revision.

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())

    if "users" not in existing:
        op.create_table(
            "users",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String(100), nullable=False),
            sa.Column("email", sa.String(254), nullable=False, unique=True),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column("role", sa.String(10), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.CheckConstraint("role IN ('sign', 'general', 'admin')", name="users_role_check"),
        )

    if "conversations" not in existing:
        op.create_table(
            "conversations",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("code", sa.String(6), nullable=False, unique=True),
            sa.Column("status", sa.String(10), nullable=False),
            sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("status IN ('waiting', 'active', 'ended')", name="conversations_status_check"),
        )

    if "conversation_members" not in existing:
        op.create_table(
            "conversation_members",
            sa.Column("conversation_id", sa.Integer, sa.ForeignKey("conversations.id"), primary_key=True),
            sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), primary_key=True),
            sa.Column("role", sa.String(10), nullable=False),
            sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.CheckConstraint("role IN ('sign', 'general')", name="conversation_members_role_check"),
        )


def downgrade() -> None:
    op.drop_table("conversation_members")
    op.drop_table("conversations")
    op.drop_table("users")
