"""Where a pack was bought and what it cost

Revision ID: 0019
Revises: 0018

Two optional columns. Downgrading drops them.
"""
import sqlalchemy as sa
from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("medication_supplies", sa.Column("seller", sa.Text(), nullable=True))
    op.add_column("medication_supplies", sa.Column("price_paid_inr", sa.Numeric(10, 2), nullable=True))
    op.create_check_constraint(op.f("ck_medication_supplies_price_nonneg"), "medication_supplies",
                               "price_paid_inr IS NULL OR price_paid_inr >= 0")


def downgrade() -> None:
    op.drop_constraint(op.f("ck_medication_supplies_price_nonneg"), "medication_supplies",
                       type_="check")
    op.drop_column("medication_supplies", "price_paid_inr")
    op.drop_column("medication_supplies", "seller")
