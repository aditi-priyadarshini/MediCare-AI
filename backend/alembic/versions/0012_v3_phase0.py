"""V3 phase 0: mark synthetic (demo / seed / evaluation) accounts

Revision ID: 0012
Revises: 0011

Adds ``users.is_synthetic`` (spec 05 §15.9). Existing rows default to false; the demo seed
script marks its own accounts when it is next run.
"""
import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("is_synthetic", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "is_synthetic")
