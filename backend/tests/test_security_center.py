"""Two-step sign-in, signed-in devices, password change and own security activity."""

import time

import pytest

from app.core.config import Settings
from app.identity import mfa
from app.identity.models import MfaCredential, MfaRecoveryCode, SessionRecord
from tests.conftest import PASSWORD, Actor

NEW_PASSWORD = "another-long-passphrase-77"


def _code(secret: str, offset: int = 0) -> str:
    return mfa.code_at(secret, int(time.time() // mfa.STEP_SECONDS) + offset)


def _enable(actor) -> tuple[str, list[str]]:
    r = actor.post("/security/mfa/setup", json={"password": PASSWORD})
    assert r.status_code == 200, r.text
    secret = r.json()["secret"]
    # The previous step, so the current one is still unused for the sign-in under test.
    r = actor.post("/security/mfa/verify", json={"code": _code(secret, -1)})
    assert r.status_code == 200, r.text
    return secret, r.json()["recovery_codes"]


def _sign_in(app, outbox, email, **extra):
    fresh = Actor(app, outbox, email)
    body = {"email": email, "password": PASSWORD, **extra}
    return fresh, fresh.post("/auth/login", json=body)


def test_totp_matches_the_rfc_6238_vectors():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # RFC 6238 appendix B key, base32
    for at, expected in ((59, "287082"), (1111111109, "081804"), (2000000000, "279037")):
        assert mfa.code_at(secret, at // 30) == expected


def test_password_alone_is_not_enough_once_enabled(app, outbox, alice):
    secret, _ = _enable(alice)
    _, r = _sign_in(app, outbox, alice.email)
    assert (r.status_code, r.json()["error"]["code"]) == (401, "MFA_REQUIRED")
    assert "mc_session" not in r.cookies
    _, r = _sign_in(app, outbox, alice.email, mfa_code="000000")
    assert r.json()["error"]["code"] == "MFA_INVALID"
    who, r = _sign_in(app, outbox, alice.email, mfa_code=_code(secret))
    assert r.status_code == 200 and who.get("/profile").status_code == 200


def test_a_wrong_password_never_reveals_that_two_step_is_on(app, outbox, alice):
    _enable(alice)
    fresh = Actor(app, outbox, alice.email)
    r = fresh.post("/auth/login", json={"email": alice.email, "password": "wrong-password-1"})
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_a_code_cannot_be_replayed(app, outbox, alice):
    secret, _ = _enable(alice)
    code = _code(secret)
    assert _sign_in(app, outbox, alice.email, mfa_code=code)[1].status_code == 200
    assert _sign_in(app, outbox, alice.email, mfa_code=code)[1].status_code == 401


def test_recovery_code_works_once(app, outbox, alice):
    _, codes = _enable(alice)
    assert len(set(codes)) == mfa.RECOVERY_CODES
    assert _sign_in(app, outbox, alice.email, mfa_code=codes[0].upper())[1].status_code == 200
    assert _sign_in(app, outbox, alice.email, mfa_code=codes[0])[1].status_code == 401
    assert alice.get("/security/mfa").json()["recovery_codes_left"] == mfa.RECOVERY_CODES - 1


def test_recovery_codes_belong_to_one_person(app, outbox, alice, bob):
    _, codes = _enable(alice)
    _enable(bob)
    assert _sign_in(app, outbox, bob.email, mfa_code=codes[0])[1].status_code == 401


def test_secrets_and_codes_are_not_stored_in_the_clear(alice, db):
    secret, codes = _enable(alice)
    assert secret not in db.query(MfaCredential).one().secret_encrypted
    stored = {r.code_hash for r in db.query(MfaRecoveryCode)}
    assert not stored & set(codes)


def test_setup_and_disable_need_the_password(alice):
    r = alice.post("/security/mfa/setup", json={"password": "not-my-password"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "REAUTH_FAILED")
    secret, _ = _enable(alice)
    wrong = {"password": "not-my-password", "code": _code(secret)}
    assert alice.post("/security/mfa/disable", json=wrong).status_code == 403
    assert alice.get("/security/mfa").json()["enabled"] is True
    right = {"password": PASSWORD, "code": _code(secret)}
    assert alice.post("/security/mfa/disable", json=right).status_code == 204
    assert alice.get("/security/mfa").json()["enabled"] is False


def test_an_unfinished_setup_changes_nothing(app, outbox, alice):
    alice.post("/security/mfa/setup", json={"password": PASSWORD})
    assert _sign_in(app, outbox, alice.email)[1].status_code == 200


def test_google_cannot_skip_the_second_step(make_actor, google):
    me = make_actor(google.identity.email)
    _enable(me)
    start = me.client.get("/api/v1/auth/google/start", follow_redirects=False)
    state = start.headers["location"].split("state=")[1]
    before = me.session_cookie
    back = me.client.get(
        f"/api/v1/auth/google/callback?code=x&state={state}", follow_redirects=False
    )
    assert back.headers["location"].endswith("/login?error=oauth_mfa")
    assert me.session_cookie == before


# ------------------------------------------------------------------------------ sessions
def test_devices_are_listed_and_can_be_signed_out(app, outbox, alice):
    other, _ = _sign_in(app, outbox, alice.email)
    rows = alice.get("/security/sessions").json()
    assert len(rows) == 2 and sum(r["current"] for r in rows) == 1
    assert "session_token_hash" not in rows[0]
    target = next(r for r in rows if not r["current"])
    assert alice.delete(f"/security/sessions/{target['id']}").status_code == 204
    assert other.get("/auth/me").status_code == 401
    assert alice.get("/auth/me").status_code == 200


def test_cannot_see_or_end_someone_elses_session(alice, bob):
    theirs = bob.get("/security/sessions").json()[0]["id"]
    assert alice.delete(f"/security/sessions/{theirs}").status_code == 404
    assert bob.get("/auth/me").status_code == 200


def test_sign_out_everywhere_else(app, outbox, alice):
    others = [_sign_in(app, outbox, alice.email)[0] for _ in range(2)]
    assert alice.post("/security/sessions/revoke-others").status_code == 204
    assert all(o.get("/auth/me").status_code == 401 for o in others)
    assert alice.get("/auth/me").status_code == 200


@pytest.mark.parametrize(
    ("agent", "extra", "name", "platform"),
    [
        ("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537", {}, "Chrome on Windows", "web"),
        ("Mozilla/5.0 (Macintosh) Version/18 Safari/605", {}, "Safari on Mac", "web"),
        ("okhttp", {"X-Client-Platform": "android"}, "MediCare AI app on Android", "android"),
        ("<script>alert(1)</script>", {}, None, "web"),
    ],
)
def test_device_names_come_from_known_words_only(alice, db, agent, extra, name, platform):
    alice.request(
        "POST",
        "/auth/login",
        json={"email": alice.email, "password": PASSWORD},
        headers={"User-Agent": agent, **extra},
    )
    row = db.query(SessionRecord).order_by(SessionRecord.created_at.desc()).first()
    assert (row.device_name, row.device_platform) == (name, platform)


# ------------------------------------------------------------------- password and activity
def test_changing_the_password_signs_out_other_devices(app, outbox, alice):
    other, _ = _sign_in(app, outbox, alice.email)
    bad = {"current_password": "nope-nope-nope", "new_password": NEW_PASSWORD}
    assert alice.post("/security/password", json=bad).status_code == 403
    weak = {"current_password": PASSWORD, "new_password": "short"}
    assert alice.post("/security/password", json=weak).json()["error"]["code"] == "WEAK_PASSWORD"
    good = {"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    assert alice.post("/security/password", json=good).status_code == 204
    assert other.get("/auth/me").status_code == 401
    assert alice.get("/auth/me").status_code == 200
    assert _sign_in(app, outbox, alice.email)[1].status_code == 401


def test_activity_shows_only_my_own_account_events(alice, bob):
    bob.post("/security/sessions/revoke-others")
    alice.post("/conditions", json={"name": "Private condition"})
    items = alice.get("/security/activity").json()["items"]
    actions = {i["action"] for i in items}
    assert "auth.register" in actions and "security.other_sessions_revoked" not in actions
    assert all(a.startswith(("auth.", "security.")) for a in actions)


# -------------------------------------------------------------------- admins and settings
def test_admins_can_be_required_to_use_two_step(app, make_actor, db):
    from app.identity.models import User

    boss = make_actor("boss@example.com")
    db.query(User).filter(User.email == boss.email).update({"role": "admin"})
    db.commit()
    assert boss.get("/admin/overview").status_code == 200
    app.state.settings.admin_mfa_required = True
    r = boss.get("/admin/overview")
    assert (r.status_code, r.json()["error"]["code"]) == (403, "MFA_SETUP_REQUIRED")
    assert boss.get("/security/mfa").json()["required"] is True
    _enable(boss)
    assert boss.get("/admin/overview").status_code == 200


def test_version_settings_must_be_versions():
    with pytest.raises(ValueError):
        Settings(android_min_version="latest")
