"""Caregivers may change medicines: log entry 'changed' and a notification kind

Revision ID: 0018
Revises: 0017

Only widens two checks. Downgrading deletes the 'family_change' notifications; log entries stay,
because that log is append-only, so the older check is restored for new rows only.
"""
import sqlalchemy as sa
from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

_KINDS = "'dose_due','refill_soon','out_of_stock','expiring_soon','expired'"


def _check(table: str, name: str, rule: str, **kw) -> None:
    op.drop_constraint(op.f(name), table, type_="check")
    op.create_check_constraint(op.f(name), table, rule, **kw)


def upgrade() -> None:
    _check("caregiver_access_logs", "ck_caregiver_access_logs_action_valid",
           "action IN ('viewed','blocked','changed')")
    _check("notifications", "ck_notifications_kind_valid", f"kind IN ({_KINDS},'family_change')")


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM notifications WHERE kind = 'family_change'"))
    _check("notifications", "ck_notifications_kind_valid", f"kind IN ({_KINDS})")
    _check("caregiver_access_logs", "ck_caregiver_access_logs_action_valid",
           "action IN ('viewed','blocked')", postgresql_not_valid=True)
