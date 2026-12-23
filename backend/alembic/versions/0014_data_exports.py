"""Data exports: one row per requested copy of a person's data

Revision ID: 0014
Revises: 0013

Additive. Downgrading drops the list of exports; ZIP files still on disk (STORAGE_DIR/exports)
must then be deleted by hand.
"""
import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    at = sa.DateTime(timezone=True)
    op.create_table(
        "data_exports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("completed_at", at, nullable=True),
        sa.Column("expires_at", at, nullable=True),
        sa.Column("file_key", sa.String(32), nullable=True),
        sa.Column("file_size", sa.BigInteger(), nullable=True),
        sa.Column("error", sa.String(80), nullable=True),
        sa.Column("link_hash", sa.String(64), nullable=True),
        sa.Column("link_expires_at", at, nullable=True),
        sa.Column("last_downloaded_at", at, nullable=True),
        sa.Column("created_at", at, server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", at, server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending','running','ready','failed','expired')",
            name="ck_data_exports_status_valid",
        ),
        sa.CheckConstraint(
            "(status = 'ready') = (file_key IS NOT NULL)", name="ck_data_exports_ready_has_file"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_data_exports_user_id_users", ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_data_exports"),
    )
    op.create_index("ix_data_exports_user_created", "data_exports", ["user_id", "created_at"])
    op.create_index(
        "uq_data_exports_one_in_progress",
        "data_exports",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending','running')"),
    )


def downgrade() -> None:
    op.drop_table("data_exports")
