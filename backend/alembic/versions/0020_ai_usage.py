"""What each AI provider was used for, per month

Revision ID: 0020
Revises: 0019

Counts and cost only: no person, no question. Downgrading drops the counts.
"""
import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_usage",
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("provider", sa.String(48), nullable=False),
        sa.Column("company", sa.String(48), nullable=False),
        sa.Column("calls", sa.Integer(), nullable=False),
        sa.Column("estimated_calls", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.BigInteger(), nullable=False),
        sa.Column("output_tokens", sa.BigInteger(), nullable=False),
        sa.Column("cost_usd", sa.Numeric(14, 6), nullable=False),
        sa.PrimaryKeyConstraint("month", "provider", name=op.f("pk_ai_usage")),
    )


def downgrade() -> None:
    op.drop_table("ai_usage")
