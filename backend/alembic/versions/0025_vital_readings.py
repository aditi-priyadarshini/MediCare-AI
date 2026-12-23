"""Weight, blood pressure and pulse

Revision ID: 0025
Revises: 0024

Downgrading drops the readings.
"""
import sqlalchemy as sa
from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

T = "vital_readings"


def upgrade() -> None:
    op.create_table(
        T,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("value", sa.Numeric(5, 1), nullable=False),
        sa.Column("diastolic", sa.Numeric(5, 1), nullable=True),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.CheckConstraint(
            "(kind = 'weight' AND value BETWEEN 1 AND 500 AND diastolic IS NULL) "
            "OR (kind = 'pulse' AND value BETWEEN 20 AND 300 AND diastolic IS NULL) "
            "OR (kind = 'blood_pressure' AND value BETWEEN 40 AND 300 "
            "AND diastolic IS NOT NULL AND diastolic BETWEEN 20 AND 200 AND diastolic < value)",
            name=op.f(f"ck_{T}_value_valid")),
        sa.CheckConstraint("status IN ('active','entered_in_error')",
                           name=op.f(f"ck_{T}_status_valid")),
        sa.CheckConstraint("source IN ('patient')", name=op.f(f"ck_{T}_source_valid")),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f(f"fk_{T}_patient_user_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{T}")),
    )
    op.create_index("ix_vital_readings_patient_kind", T,
                    ["patient_user_id", "kind", "measured_at"])


def downgrade() -> None:
    op.drop_table(T)
