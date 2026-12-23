"""Appointments: another day, the visit itself, and the patient's own notes

Revision ID: 0021
Revises: 0020

Downgrading drops the notes and the day of each visit. Appointments with one of the new states
become `cancelled`, because the older version knows no other closed state for them.
"""
import sqlalchemy as sa
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

T = "appointments"
OLD = "'request_only','sent','confirmed','declined','cancelled'"
NEW = "'rescheduled','completed','no_show'"


def _check(name: str, condition: str) -> None:
    op.create_check_constraint(op.f(f"ck_{T}_{name}"), T, condition)


def _drop(*names: str) -> None:
    for name in names:
        op.drop_constraint(op.f(f"ck_{T}_{name}"), T, type_="check")


def upgrade() -> None:
    op.add_column(T, sa.Column("visit_date", sa.Date(), nullable=True))
    op.add_column(T, sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(T, sa.Column("rescheduled_from", sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f("fk_appointments_rescheduled_from_appointments"), T, T,
                          ["rescheduled_from"], ["id"], ondelete="RESTRICT")
    op.create_unique_constraint(op.f("uq_appointments_rescheduled_from"), T, ["rescheduled_from"])
    _drop("status_valid", "status_matches_mode")
    _check("status_valid", f"status IN ({OLD},{NEW})")
    _check("status_matches_mode",
           "status IN ('cancelled','rescheduled','completed','no_show') "
           "OR (mode = 'request_only' AND status = 'request_only') "
           "OR (mode = 'provider' AND status IN ('sent','confirmed','declined'))")
    _check("outcome_needs_provider",
           "mode <> 'provider' OR status NOT IN ('completed','no_show') "
           "OR (provider_reference IS NOT NULL AND provider_responded_at IS NOT NULL)")
    _check("outcome_has_day",
           "(status IN ('completed','no_show')) "
           "= (visit_date IS NOT NULL AND completed_at IS NOT NULL)")
    op.create_table(
        "appointment_notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("appointment_id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.CheckConstraint("char_length(note) BETWEEN 1 AND 4000",
                           name=op.f("ck_appointment_notes_note_length")),
        sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="CASCADE",
                                name=op.f("fk_appointment_notes_appointment_id_appointments")),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="RESTRICT",
                                name=op.f("fk_appointment_notes_patient_user_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_appointment_notes")),
    )
    op.create_index("ix_appointment_notes_appointment", "appointment_notes",
                    ["appointment_id", "created_at"])
    op.create_index(op.f("ix_appointment_notes_patient_user_id"), "appointment_notes",
                    ["patient_user_id"])


def downgrade() -> None:
    op.drop_table("appointment_notes")
    _drop("outcome_has_day", "outcome_needs_provider", "status_matches_mode", "status_valid")
    op.execute(f"UPDATE {T} SET status = 'cancelled', "
               f"cancelled_at = coalesce(cancelled_at, completed_at, updated_at) "
               f"WHERE status IN ({NEW})")
    _check("status_valid", f"status IN ({OLD})")
    _check("status_matches_mode",
           "(mode = 'request_only' AND status IN ('request_only','cancelled')) "
           "OR (mode = 'provider' AND status IN ('sent','confirmed','declined','cancelled'))")
    for column in ("rescheduled_from", "completed_at", "visit_date"):
        op.drop_column(T, column)
