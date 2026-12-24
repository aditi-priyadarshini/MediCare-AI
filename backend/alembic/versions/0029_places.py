"""Hospitals and clinics beside pharmacies, and where an entry came from

Revision ID: 0029
Revises: 0028
"""

import sqlalchemy as sa
from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("pharmacies", sa.Column("kind", sa.String(length=16), server_default="pharmacy", nullable=False))
    op.add_column("pharmacies", sa.Column("external_ref", sa.String(length=64), nullable=True))
    op.create_check_constraint(op.f("ck_pharmacies_kind_valid"), "pharmacies", "kind IN ('pharmacy','hospital','clinic')")
    op.create_unique_constraint(op.f("uq_pharmacies_external_ref"), "pharmacies", ["external_ref"])


def downgrade() -> None:
    # Older code knows only pharmacies: hospitals would show up as such.
    op.execute("UPDATE pharmacies SET status = 'retired' WHERE kind <> 'pharmacy'")
    op.drop_constraint(op.f("uq_pharmacies_external_ref"), "pharmacies", type_="unique")
    op.drop_constraint(op.f("ck_pharmacies_kind_valid"), "pharmacies", type_="check")
    op.drop_column("pharmacies", "external_ref")
    op.drop_column("pharmacies", "kind")
