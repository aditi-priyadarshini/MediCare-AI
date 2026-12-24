"""Children without a login

Revision ID: 0026
Revises: 0025

A dependent is a user without an email address. Downgrading keeps their rows, gives them an
address that can never receive mail (.invalid) and switches the accounts off.
"""
import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

T = "dependent_profiles"


def upgrade() -> None:
    op.alter_column("users", "email", nullable=True)
    op.create_check_constraint(
        op.f("ck_users_email_unless_dependent"), "users",
        "email IS NOT NULL OR (password_hash IS NULL AND email_verified_at IS NULL "
        "AND role = 'patient')")
    op.create_table(
        T,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("relationship", sa.String(16), nullable=False),
        sa.Column("date_of_birth", sa.Date(), nullable=False),
        sa.Column("adult_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.CheckConstraint(
            "relationship IN ('parent','grandparent','sibling','legal_guardian','other')",
            name=op.f(f"ck_{T}_relationship_valid")),
        sa.CheckConstraint("adult_on > date_of_birth", name=op.f(f"ck_{T}_adult_after_birth")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f(f"fk_{T}_user_id_users")),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT",
                                name=op.f(f"fk_{T}_created_by_users")),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{T}")),
        sa.UniqueConstraint("user_id", name=op.f(f"uq_{T}_user_id")),
    )
    op.create_index(op.f(f"ix_{T}_created_by"), T, ["created_by"])


def downgrade() -> None:
    op.drop_table(T)
    op.drop_constraint(op.f("ck_users_email_unless_dependent"), "users", type_="check")
    op.execute("UPDATE users SET email = 'dependent-' || id || '@example.invalid', "
               "is_active = false WHERE email IS NULL")
    op.alter_column("users", "email", nullable=False)
