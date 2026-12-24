"""Ordinary notifications to the phone app

Revision ID: 0028
Revises: 0027
"""
import sqlalchemy as sa
from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "devices",
        sa.Column("notifications", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column("devices", sa.Column("reminders_synced_at", sa.DateTime(timezone=True)))
    op.add_column("devices", sa.Column("reminders_until", sa.DateTime(timezone=True)))
    op.add_column("notifications", sa.Column("push_sent_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    # Without the column these would count as phones that can ring.
    op.execute("UPDATE devices SET revoked_at = now() WHERE notifications AND revoked_at IS NULL")
    op.drop_column("notifications", "push_sent_at")
    for column in ("reminders_until", "reminders_synced_at", "notifications"):
        op.drop_column("devices", column)
