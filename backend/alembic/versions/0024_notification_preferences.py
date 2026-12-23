"""Which reminder emails a person wants, and quiet hours

Revision ID: 0024
Revises: 0023

Downgrading drops the choices: everybody who agreed to reminder emails gets all of them again.
"""
import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

T = "notification_preferences"


def upgrade() -> None:
    op.create_table(
        T,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("email_doses", sa.Boolean(), nullable=False),
        sa.Column("email_supplies", sa.Boolean(), nullable=False),
        sa.Column("email_appointments", sa.Boolean(), nullable=False),
        sa.Column("quiet_from", sa.Time(), nullable=True),
        sa.Column("quiet_to", sa.Time(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.CheckConstraint("(quiet_from IS NULL) = (quiet_to IS NULL) "
                           "AND (quiet_from IS NULL OR quiet_from <> quiet_to)",
                           name=op.f(f"ck_{T}_quiet_hours_valid")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f(f"fk_{T}_user_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{T}")),
        sa.UniqueConstraint("user_id", name=op.f(f"uq_{T}_user_id")),
    )


def downgrade() -> None:
    op.drop_table(T)
