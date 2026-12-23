"""Reminders for appointments and for the patient's own notes

Revision ID: 0022
Revises: 0021

Downgrading deletes the 'appointment' notifications and the chosen reminder days.
"""
import sqlalchemy as sa
from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None

_KINDS = "'dose_due','refill_soon','out_of_stock','expiring_soon','expired','family_change'"
_CK = "ck_notifications_kind_valid"


def upgrade() -> None:
    op.add_column("appointment_notes", sa.Column("remind_on", sa.Date(), nullable=True))
    op.create_index(op.f("ix_appointment_notes_remind_on"), "appointment_notes", ["remind_on"])
    op.drop_constraint(op.f(_CK), "notifications", type_="check")
    op.create_check_constraint(op.f(_CK), "notifications", f"kind IN ({_KINDS},'appointment')")


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM notifications WHERE kind = 'appointment'"))
    op.drop_constraint(op.f(_CK), "notifications", type_="check")
    op.create_check_constraint(op.f(_CK), "notifications", f"kind IN ({_KINDS})")
    op.drop_index(op.f("ix_appointment_notes_remind_on"), "appointment_notes")
    op.drop_column("appointment_notes", "remind_on")
