"""Document reading: jobs, reviews, and medical certificates as a kind of record

Revision ID: 0016
Revises: 0015

Additive. Downgrading drops drafts and reviews (never confirmed results or medicines) and turns
medical certificates back into 'other', because the older check does not know them.
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

_OLD = "'lab_report','prescription','imaging','discharge_summary','vaccination'"


def _types(extra: str) -> None:
    name = op.f("ck_health_records_type_valid")
    op.drop_constraint(name, "health_records", type_="check")
    op.create_check_constraint(name, "health_records", f"record_type IN ({_OLD},{extra})")


def upgrade() -> None:
    at = sa.DateTime(timezone=True)
    stamps = lambda: (  # noqa: E731
        sa.Column("created_at", at, server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", at, server_default=sa.func.now(), nullable=False),
    )
    _types("'medical_certificate','other'")
    op.create_table(
        "document_processing_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("file_sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("method", sa.String(16), nullable=True),
        sa.Column("extracted_fields", postgresql.JSONB(), nullable=True),
        sa.Column("error_code", sa.String(40), nullable=True),
        sa.Column("completed_at", at, nullable=True),
        *stamps(),
        sa.CheckConstraint(
            "status IN ('pending','running','ready','failed','confirmed')",
            name=op.f("ck_document_processing_jobs_status_valid"),
        ),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f("fk_document_processing_jobs_patient_user_id_users")),
        sa.ForeignKeyConstraint(["record_id"], ["health_records.id"], ondelete="RESTRICT",
                                name=op.f("fk_document_processing_jobs_record_id_health_records")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_processing_jobs")),
    )
    op.create_index(op.f("ix_document_processing_jobs_patient_user_id"),
                    "document_processing_jobs", ["patient_user_id"])
    op.create_index("ix_document_processing_jobs_record", "document_processing_jobs",
                    ["record_id", "created_at"])
    op.create_index("uq_document_processing_jobs_one_in_progress", "document_processing_jobs",
                    ["record_id"], unique=True,
                    postgresql_where=sa.text("status IN ('pending','running')"))
    op.create_table(
        "document_extraction_reviews",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("reviewer_user_id", sa.Uuid(), nullable=False),
        sa.Column("corrected_fields", postgresql.JSONB(), nullable=False),
        sa.Column("review_status", sa.String(16), nullable=False),
        sa.Column("reviewed_at", at, nullable=True),
        *stamps(),
        sa.CheckConstraint("review_status IN ('draft','confirmed')",
                           name=op.f("ck_document_extraction_reviews_review_status_valid")),
        sa.ForeignKeyConstraint(
            ["job_id"], ["document_processing_jobs.id"], ondelete="RESTRICT",
            name=op.f("fk_document_extraction_reviews_job_id_document_processing_jobs")),
        sa.ForeignKeyConstraint(["reviewer_user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f("fk_document_extraction_reviews_reviewer_user_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_extraction_reviews")),
        sa.UniqueConstraint("job_id", name=op.f("uq_document_extraction_reviews_job_id")),
    )


def downgrade() -> None:
    op.drop_table("document_extraction_reviews")
    op.drop_table("document_processing_jobs")
    op.execute(
        "UPDATE health_records SET record_type = 'other' WHERE record_type = 'medical_certificate'"
    )
    _types("'other'")
