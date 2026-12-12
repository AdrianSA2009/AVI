"""conversations.mode (code or random pairing)

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("conversations", sa.Column("mode", sa.String(10), nullable=False, server_default="code"))
    op.create_check_constraint("conversations_mode_check", "conversations", "mode IN ('code', 'random')")


def downgrade() -> None:
    op.drop_constraint("conversations_mode_check", "conversations", type_="check")
    op.drop_column("conversations", "mode")
