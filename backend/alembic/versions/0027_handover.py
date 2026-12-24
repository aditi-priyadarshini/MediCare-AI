"""A child who came of age takes over their profile

Revision ID: 0027
Revises: 0026
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import CITEXT

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None

T = "dependent_profiles"


def upgrade() -> None:
    op.add_column(T, sa.Column("handover_email", CITEXT()))
    op.add_column(T, sa.Column("handover_told_at", sa.DateTime(timezone=True)))
    op.add_column(T, sa.Column("claimed_at", sa.DateTime(timezone=True)))
    op.create_unique_constraint(op.f(f"uq_{T}_handover_email"), T, ["handover_email"])


def downgrade() -> None:
    # Somebody who took over is an ordinary patient: the row would make them a child again.
    op.execute(f"DELETE FROM {T} WHERE claimed_at IS NOT NULL")
    op.drop_constraint(op.f(f"uq_{T}_handover_email"), T, type_="unique")
    for column in ("claimed_at", "handover_told_at", "handover_email"):
        op.drop_column(T, column)
