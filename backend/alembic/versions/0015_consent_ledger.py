"""Consent ledger: which text, from where, for whom; and no changes to past answers

Revision ID: 0015
Revises: 0014

Additive. Existing rows keep NULL in the new columns: which exact text was on screen back then is
not known. A trigger makes the ledger append-only in the database, like the audit log.
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_consents", sa.Column("consent_text_hash", sa.String(64), nullable=True))
    op.add_column("user_consents", sa.Column("source", sa.String(16), nullable=True))
    op.add_column("user_consents", sa.Column("scope", postgresql.JSONB(), nullable=True))
    op.add_column("user_consents", sa.Column("patient_profile_id", sa.Uuid(), nullable=True))
    op.add_column("user_consents", sa.Column("actor_user_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_user_consents_patient_profile_id_patient_profiles",
        "user_consents",
        "patient_profiles",
        ["patient_profile_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_foreign_key(
        "fk_user_consents_actor_user_id_users",
        "user_consents",
        "users",
        ["actor_user_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_user_consents_source_valid"),
        "user_consents",
        "source IN ('web','android','voice','admin')",
    )
    op.execute(
        """
        CREATE FUNCTION user_consents_append_only() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'user_consents is append-only (% not allowed)', TG_OP
                USING ERRCODE = 'restrict_violation';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        "CREATE TRIGGER user_consents_no_change BEFORE UPDATE OR DELETE ON user_consents "
        "FOR EACH ROW EXECUTE FUNCTION user_consents_append_only()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS user_consents_no_change ON user_consents")
    op.execute("DROP FUNCTION IF EXISTS user_consents_append_only()")
    op.drop_constraint(op.f("ck_user_consents_source_valid"), "user_consents", type_="check")
    for name in ("actor_user_id", "patient_profile_id", "scope", "source", "consent_text_hash"):
        op.drop_column("user_consents", name)
