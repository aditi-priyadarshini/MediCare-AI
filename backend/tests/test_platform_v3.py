"""Upload scanning, app-version gate, admin System page, account search and worker heartbeat."""

import socketserver
import struct
import threading

import pytest

from app.admin.system import REMINDER_WORKER
from app.core.scanning import ClamAvScanner, ScannerUnavailable
from app.identity.models import User
from app.scripts.run_worker import beat

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
EVIL = b"%PDF-EVIL"


class _FakeClamd(socketserver.BaseRequestHandler):
    """Speaks just enough of the real protocol to check our framing byte for byte."""

    def _exactly(self, n: int) -> bytes:
        data = b""
        while len(data) < n:
            data += self.request.recv(n - len(data))
        return data

    def handle(self):
        command = b""
        while not command.endswith(b"\0"):
            command += self.request.recv(1)
        if command == b"zPING\0":
            self.request.sendall(b"PONG\0")
            return
        assert command == b"zINSTREAM\0"
        body = b""
        while size := struct.unpack(">I", self._exactly(4))[0]:
            body += self._exactly(size)
        found = b"EVIL" in body
        self.request.sendall(b"stream: Test.Virus FOUND\0" if found else b"stream: OK\0")


@pytest.fixture
def clamd():
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), _FakeClamd) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        yield ClamAvScanner("127.0.0.1", server.server_address[1], 5)
        server.shutdown()


@pytest.fixture
def boss(make_actor, db):
    actor = make_actor("boss@example.com")
    db.query(User).filter(User.email == actor.email).update({"role": "admin"})
    db.commit()
    return actor


def _upload(actor, data: bytes):
    rec = actor.post("/records", json={"record_type": "lab_report", "title": "Report"}).json()
    files = {"file": ("r.pdf", data, "application/pdf")}
    return rec["id"], actor.post(f"/records/{rec['id']}/file", files=files)


def test_scanner_speaks_the_clamd_protocol(clamd):
    assert clamd.ping()
    assert clamd.is_clean(b"x" * 200_000)  # several chunks
    assert not clamd.is_clean(b"x" * 100_000 + b"EVIL")


def test_infected_upload_is_refused_and_not_stored(app, alice, clamd):
    app.state.scanner = clamd
    rid, r = _upload(alice, EVIL)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "MALWARE_DETECTED")
    assert alice.get(f"/records/{rid}").json()["file_name"] is None
    assert _upload(alice, PNG)[1].status_code == 200


def test_uploads_are_refused_while_the_scanner_is_down(app, alice):
    app.state.scanner = ClamAvScanner("127.0.0.1", 1, 0.2)
    with pytest.raises(ScannerUnavailable):
        app.state.scanner.is_clean(PNG)
    _, r = _upload(alice, PNG)
    assert (r.status_code, r.json()["error"]["code"]) == (503, "FILE_SCAN_UNAVAILABLE")


# --------------------------------------------------------------------------- app version
def test_old_android_app_is_asked_to_update_but_can_still_sign_in(app, alice):
    app.state.settings.android_min_version = "1.2.0"
    old = {"X-Client-Platform": "android", "X-Client-Version": "1.1.9"}
    r = alice.get("/profile", headers=old)
    assert (r.status_code, r.json()["error"]["code"]) == (426, "CLIENT_UPGRADE_REQUIRED")
    assert alice.get("/auth/me", headers=old).status_code == 200
    config = alice.get("/meta/client-config", headers=old).json()
    assert config["android"]["min_supported_version"] == "1.2.0"
    for version in ("1.2.0", "1.10.0", "2.0.0-beta"):
        ok = {"X-Client-Platform": "android", "X-Client-Version": version}
        assert alice.get("/profile", headers=ok).status_code == 200
    assert alice.get("/profile").status_code == 200  # the website sends no version


# ---------------------------------------------------------------------------- admin system
def _checks(actor) -> dict:
    r = actor.get("/admin/system")
    assert r.status_code == 200, r.text
    return {c["id"]: c for c in r.json()["checks"]}


def test_system_page_reports_facts_and_no_secrets(app, boss, clamd):
    before = _checks(boss)
    assert before["database"]["state"] == "ok"
    assert before["worker"]["state"] == "error"  # it has never run here
    assert before["file_scan"]["state"] == "warning"
    beat(app.state.sessionmaker, {"delivered": 2})
    app.state.scanner = clamd
    after = _checks(boss)
    assert after["worker"]["state"] == after["file_scan"]["state"] == "ok"
    text = boss.get("/admin/system").text
    settings = app.state.settings
    assert settings.secret_key not in text and "postgresql" not in text
    assert settings.storage_dir not in text


def test_a_failed_worker_round_is_visible(app, boss):
    beat(app.state.sessionmaker, {})
    beat(app.state.sessionmaker, error="OperationalError")
    worker = _checks(boss)["worker"]
    assert worker["state"] == "warning" and "OperationalError" in worker["detail"]
    assert REMINDER_WORKER == "reminders"


def test_system_page_is_for_admins(alice):
    assert alice.get("/admin/system").status_code == 403


def test_account_search_and_filters(boss, alice, bob, db):
    def emails(qs):
        return {u["email"] for u in boss.get(f"/admin/users?{qs}").json()["items"]}

    assert emails("q=ALICE") == {"alice@example.com"}
    assert emails("q=%25") == set()  # a wildcard is searched for literally
    assert emails("role=admin") == {"boss@example.com"}
    db.query(User).filter(User.email == bob.email).update({"is_active": False})
    db.commit()
    assert emails("status=deactivated") == {"bob@example.com"}
    assert boss.get("/admin/users?role=root").status_code == 422
    logged = boss.get("/admin/audit-logs?action=admin.users_listed").text
    assert "ALICE" not in logged  # search text is not written to the audit log


def test_forwarded_address_cannot_be_spoofed_through_the_production_proxies():
    """The value in docker-compose.prod.yml must resolve to the last address our proxies saw."""
    from pathlib import Path

    from uvicorn.middleware.proxy_headers import _TrustedHosts

    compose = (Path(__file__).parents[2] / "docker-compose.prod.yml").read_text(encoding="utf-8")
    line = next(x for x in compose.splitlines() if "FORWARDED_ALLOW_IPS:" in x)
    trusted = _TrustedHosts(line.split(":", 1)[1].strip())
    seen = trusted.get_trusted_client_address("1.2.3.4, 203.0.113.9, 172.18.0.1")
    assert str(seen[0] if isinstance(seen, tuple) else seen).startswith("203.0.113.9")
