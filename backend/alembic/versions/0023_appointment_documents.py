"""Which stored records belong to an appointment

Revision ID: 0023
Revises: 0022

Downgrading drops the links. The records themselves are not touched.
"""
import sqlalchemy as sa
from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

T = "appointment_documents"


def upgrade() -> None:
    op.create_table(
        T,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("appointment_id", sa.Uuid(), nullable=False),
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="CASCADE",
                                name=op.f(f"fk_{T}_appointment_id_appointments")),
        sa.ForeignKeyConstraint(["record_id"], ["health_records.id"], ondelete="CASCADE",
                                name=op.f(f"fk_{T}_record_id_health_records")),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f(f"fk_{T}_patient_user_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{T}")),
        sa.UniqueConstraint("appointment_id", "record_id", name=op.f(f"uq_{T}_pair")),
    )
    op.create_index(op.f(f"ix_{T}_record_id"), T, ["record_id"])
    op.create_index(op.f(f"ix_{T}_patient_user_id"), T, ["patient_user_id"])


def downgrade() -> None:
    op.drop_table(T)
