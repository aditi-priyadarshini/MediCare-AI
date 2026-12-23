"""Caregiver access: grants and an append-only log of who looked

Revision ID: 0017
Revises: 0016

Additive: two new tables. Downgrading drops them, with every grant and the access log.
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def _user(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint([column], ["users.id"], ondelete="RESTRICT",
                                   name=op.f(f"fk_{table}_{column}_users"))


def upgrade() -> None:
    at = sa.DateTime(timezone=True)
    grants, logs = "caregiver_grants", "caregiver_access_logs"
    op.create_table(
        grants,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("caregiver_name", sa.Text(), nullable=False),
        sa.Column("caregiver_email", sa.Text(), nullable=False),
        sa.Column("caregiver_user_id", sa.Uuid(), nullable=True),
        sa.Column("permissions", postgresql.JSONB(), nullable=False),
        sa.Column("granted_by", sa.Uuid(), nullable=False),
        sa.Column("expires_at", at, nullable=True),
        sa.Column("accepted_at", at, nullable=True),
        sa.Column("revoked_at", at, nullable=True),
        sa.Column("revoked_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", at, server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("jsonb_typeof(permissions) = 'array' AND permissions <> '[]'::jsonb",
                           name=op.f("ck_caregiver_grants_permissions_valid")),
        sa.CheckConstraint("patient_user_id <> caregiver_user_id",
                           name=op.f("ck_caregiver_grants_not_self")),
        sa.CheckConstraint("(accepted_at IS NULL) = (caregiver_user_id IS NULL)",
                           name=op.f("ck_caregiver_grants_accepted_by_someone")),
        *(_user(grants, c) for c in
          ("patient_user_id", "caregiver_user_id", "granted_by", "revoked_by")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_caregiver_grants")),
    )
    op.create_index(op.f("ix_caregiver_grants_caregiver_email"), grants, ["caregiver_email"])
    op.create_index(op.f("ix_caregiver_grants_caregiver_user_id"), grants, ["caregiver_user_id"])
    op.create_index("uq_caregiver_grants_one_open", grants,
                    ["patient_user_id", "caregiver_email"], unique=True,
                    postgresql_where=sa.text("revoked_at IS NULL"))
    op.create_table(
        logs,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=False),
        sa.Column("grant_id", sa.Uuid(), nullable=False),
        sa.Column("resource_type", sa.String(32), nullable=False),
        sa.Column("resource_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("created_at", at, server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("action IN ('viewed','blocked')",
                           name=op.f("ck_caregiver_access_logs_action_valid")),
        *(_user(logs, c) for c in ("patient_user_id", "actor_user_id")),
        sa.ForeignKeyConstraint(["grant_id"], ["caregiver_grants.id"], ondelete="RESTRICT",
                                name=op.f("fk_caregiver_access_logs_grant_id_caregiver_grants")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_caregiver_access_logs")),
    )
    op.create_index(op.f("ix_caregiver_access_logs_grant_id"), logs, ["grant_id"])
    op.create_index("ix_caregiver_access_logs_patient_created", logs,
                    ["patient_user_id", "created_at"])
    op.execute(
        """
        CREATE FUNCTION caregiver_access_logs_append_only() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'caregiver_access_logs is append-only (% not allowed)', TG_OP
                USING ERRCODE = 'restrict_violation';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        "CREATE TRIGGER caregiver_access_logs_no_change BEFORE UPDATE OR DELETE "
        "ON caregiver_access_logs FOR EACH ROW EXECUTE FUNCTION caregiver_access_logs_append_only()"
    )


def downgrade() -> None:
    op.drop_table("caregiver_access_logs")
    op.execute("DROP FUNCTION IF EXISTS caregiver_access_logs_append_only()")
    op.drop_table("caregiver_grants")
