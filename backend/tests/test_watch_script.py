"""deploy/watch.sh, with stand-ins for docker, df and curl: who is told what, and when."""

import os
import re
import subprocess
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.audit.models import WorkerHeartbeat

SCRIPT = Path(__file__).resolve().parents[2] / "deploy" / "watch.sh"
FAKES = {
    "sudo": 'exec "$@"',
    "docker": """case "$1" in
  ps) echo "${4##*=}" ;;
  inspect) if [ "${!#}" = backend ]; then echo "$BACKEND"; else echo healthy; fi ;;
  exec) [ "$WORKER_AGE" = down ] && exit 1; echo "$WORKER_AGE" ;;
esac""",
    "df": 'echo "Use%"; echo " $DISK%"',
    # Remembers each call: the address last, the text before it.
    "curl": """[ "${!#}" = "$SITE_DOWN" ] && exit 22
while [ $# -gt 1 ]; do [ "$1" = --data-binary ] && text=$2; shift; done
[ -n "$text" ] && echo "$1 $text" >> "$CALLS"
exit 0""",
}
PING = "https://ping.example/abc"


@pytest.fixture
def watch(tmp_path):
    fakes = tmp_path / "bin"
    fakes.mkdir()
    for name, body in FAKES.items():
        (fakes / name).write_text(f"#!/usr/bin/env bash\n{body}\n")
        (fakes / name).chmod(0o755)
    calls = tmp_path / "calls"

    def run(**env):
        calls.write_text("")
        out = subprocess.run(  # noqa: S603
            ["bash", str(SCRIPT)],  # noqa: S607
            env={
                "PATH": f"{fakes}:{os.environ['PATH']}",
                "ALERT_PING_URL": PING,
                "WATCH_RETRY_SECONDS": "0",
                "CALLS": str(calls),
                "BACKEND": "healthy",
                "WORKER_AGE": "1",
                "DISK": "40",
                **env,
            },
            capture_output=True,
            text=True,
            timeout=30,
        )
        return out.returncode, calls.read_text().strip()

    return run


def test_all_well_calls_the_plain_address_once(watch):
    assert watch() == (0, f"{PING} All is well.")


@pytest.mark.parametrize(
    ("env", "said"),
    [
        ({"BACKEND": "unhealthy"}, "The backend is not healthy."),
        ({"WORKER_AGE": "10"}, "No reminder round has succeeded for 10 minutes."),
        ({"WORKER_AGE": ""}, "Cannot tell whether reminders are being sent."),  # never ran
        ({"WORKER_AGE": "down"}, "Cannot tell whether reminders are being sent."),
        ({"DISK": "80"}, "The disk is 80% full."),
        (
            {"WATCH_URL": "https://app.example", "SITE_DOWN": "https://app.example"},
            "The website does not answer.",
        ),
    ],
)
def test_each_problem_is_reported_as_a_failure(watch, env, said):
    assert watch(**env) == (1, f"{PING}/fail {said}")


def test_several_problems_go_in_one_message(watch):
    code, calls = watch(BACKEND="starting", DISK="95")
    assert code == 1
    assert calls == f"{PING}/fail The backend is not healthy.\nThe disk is 95% full."


def test_only_a_recent_and_finished_backup_counts(watch, tmp_path):
    backups = tmp_path / "backups"
    missing = f"{PING}/fail No backup has finished in the last 26 hours."
    (backups / ".partial-20261224T021500Z").mkdir(parents=True)
    (backups / ".partial-20261224T021500Z" / "SHA256SUMS").touch()
    assert watch(BACKUP_DIR=str(backups)) == (1, missing)
    done = backups / "20261224T021500Z"
    done.mkdir()
    (done / "SHA256SUMS").touch()
    assert watch(BACKUP_DIR=str(backups))[0] == 0
    old = (done / "SHA256SUMS").stat().st_mtime - 27 * 3600
    os.utime(done / "SHA256SUMS", (old, old))
    assert watch(BACKUP_DIR=str(backups)) == (1, missing)


def test_it_refuses_to_run_when_nobody_would_be_told(watch):
    code, calls = watch(ALERT_PING_URL="")
    assert code != 0 and calls == ""


def test_the_query_reads_the_age_of_the_last_good_round(db):
    query = re.search(r'"(SELECT floor.*)"', SCRIPT.read_text())[1]
    connection = db.connection()
    assert connection.exec_driver_sql(query).scalar() is None
    now = datetime.now(UTC)
    db.add(
        WorkerHeartbeat(
            name="reminders",
            last_tick_at=now - timedelta(minutes=12, seconds=30),  # not on the edge of a minute
            last_error_at=now,
        )
    )
    db.flush()
    assert connection.exec_driver_sql(query).scalar() == 12
