"""The consent ledger: exact texts, versions, and who may receive records (spec 05 §15.4)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.assistant.provider import LLMResult, outside_companies
from app.audit.models import AuditLog
from app.calls.service import has_call_consent
from app.exports.content import collect
from app.identity.models import User
from app.main import create_app
from app.medications.worker import _has_email_consent
from app.patients import consent_texts as texts
from app.patients.models import UserConsent
from app.patients.schemas import REQUIRED_CONSENTS
from app.patients.service import ALL_CONSENTS

# The start of the hash of every text that was ever released. If this fails, a released text was
# edited: undo that and add a new version instead. Add lines here only for new versions.
RELEASED = {
    "terms_of_service 2026-11-14 en": "a763324640f46cce",
    "terms_of_service 2026-11-14 hi": "36f9b29e7445e468",
    "terms_of_service 2026-11-14 or": "1ea1cecbb0dc0ec9",
    "privacy_policy 2026-11-14 en": "0c4ce93fcf1843cc",
    "privacy_policy 2026-11-14 hi": "f477c5427c7b08f9",
    "privacy_policy 2026-11-14 or": "cf90c6b7dbc5cbfe",
    "health_data_processing 2026-11-14 en": "958753088c6f9365",
    "health_data_processing 2026-11-14 hi": "2eccbed7b0533b10",
    "health_data_processing 2026-11-14 or": "3a16cc09dd0cf215",
    "ai_context 2026-11-14 en": "4a95def7b4203a06",
    "ai_context 2026-11-14 hi": "7f9a3b23758e17d9",
    "ai_context 2026-11-14 or": "0a61ae74f672ca49",
    "ai_external_provider 2026-12-23 en": "445e5d44832d470a",
    "ai_external_provider 2026-12-23 hi": "5661679b6b509592",
    "ai_external_provider 2026-12-23 or": "8ead51110333fd0d",
    "reminder_email 2026-11-14 en": "d0c51823281c8877",
    "reminder_email 2026-11-14 hi": "3b9b1babd4990f08",
    "reminder_email 2026-11-14 or": "8bdabf2b2ecb19d1",
    "reminder_call 2026-11-14 en": "efa0bf5f173e315c",
    "reminder_call 2026-11-14 hi": "71b5a242b433a239",
    "reminder_call 2026-11-14 or": "5f723113ea3e4e28",
    "caregiver_grant 2026-12-23 en": "05c0d9e9fc2bcf64",
    "caregiver_grant 2026-12-23 hi": "7c7565b92a2e2465",
    "caregiver_grant 2026-12-23 or": "154c0ff6703158b3",
    "caregiver_grant 2026-12-23.2 en": "5a8d43425f89c8a2",
    "caregiver_grant 2026-12-23.2 hi": "3de77c1d45f05c18",
    "caregiver_grant 2026-12-23.2 or": "aaddb8cb246f2b8d",
    "caregiver_grant 2026-12-24 en": "f03b4c982d2513ca",
    "caregiver_grant 2026-12-24 hi": "da1b20124471b2b5",
    "caregiver_grant 2026-12-24 or": "72e5a50603535cfc",
    "guardian_declaration 2026-12-24 en": "464ad33802efb677",
    "guardian_declaration 2026-12-24 hi": "c4b6813477d9aba7",
    "guardian_declaration 2026-12-24 or": "d986a95ea9781a8d",
}


def _uid(db, actor):
    return db.scalar(select(User.id).where(User.email == actor.email))


def _list(actor, language="en"):
    resp = actor.get(f"/consents?language={language}")
    assert resp.status_code == 200, resp.text
    return {c["consent_type"]: c for c in resp.json()}


def _agree(actor, ctype, language="en"):
    shown = _list(actor, language)[ctype]["text"]
    resp = actor.put(f"/consents/{ctype}", json={"granted": True, "text_hash": shown["hash"]})
    assert resp.status_code == 200, resp.text
    return shown


def _new_version(monkeypatch, ctype, version="2099-01-01"):
    changed = {lang: (f"New {lang} wording", "Something changed.") for lang in texts.LANGUAGES}
    old = texts.CATALOGUE[ctype]
    monkeypatch.setitem(texts.CATALOGUE, ctype, (*old, texts.Version(version, changed)))


# ------------------------------------------------------------------------------------ texts
def test_released_texts_are_never_edited():
    now = {
        f"{ctype} {v.version} {lang}": texts._render(v, lang, ()).hash[:16]
        for ctype, versions in texts.CATALOGUE.items()
        for v in versions
        for lang in texts.LANGUAGES
    }
    assert now == RELEASED


def test_every_type_has_every_language_and_rising_versions():
    assert set(texts.CATALOGUE) == {*ALL_CONSENTS, *texts.PER_PERSON}  # asked per person
    for versions in texts.CATALOGUE.values():
        names = [v.version for v in versions]
        assert names == sorted(set(names))
        for v in versions:
            assert set(v.texts) == set(texts.LANGUAGES)
            assert all(label.strip() for label, _ in v.texts.values())


# ----------------------------------------------------------------------------------- ledger
@pytest.mark.parametrize("language", texts.LANGUAGES)
def test_the_ledger_says_exactly_what_was_read(alice, db, language):
    shown = _agree(alice, "ai_context", language)
    assert shown["language"] == language
    row = db.scalar(select(UserConsent))
    found = texts.find_text(row.consent_type, row.policy_version, row.consent_text_hash)
    assert (found.language, found.label, found.description) == (
        language,
        shown["label"],
        shown["description"],
    )
    assert row.source == "web"
    audit = db.scalar(select(AuditLog).where(AuditLog.action == "consent.granted"))
    assert audit.event_metadata["text_hash"] == shown["hash"]


def test_the_app_is_recorded_as_the_source(alice, db):
    alice.put(
        "/consents/ai_context", json={"granted": True}, headers={"X-Client-Platform": "android"}
    )
    assert db.scalar(select(UserConsent.source)) == "android"


def test_an_older_app_can_still_answer_but_only_for_the_first_text(alice, db, monkeypatch):
    alice.put("/consents/ai_context", json={"granted": True})
    assert _list(alice)["ai_context"]["granted"] is True
    row = db.scalar(select(UserConsent))
    assert (row.policy_version, row.consent_text_hash) == ("2026-11-14", None)
    _new_version(monkeypatch, "ai_context")
    alice.put("/consents/ai_context", json={"granted": True})  # it still shows the old text
    assert _list(alice)["ai_context"]["granted"] is False


def test_agreeing_to_a_text_that_is_not_current_is_refused(alice, db, monkeypatch):
    old = _list(alice)["ai_context"]["text"]["hash"]
    _new_version(monkeypatch, "ai_context")
    resp = alice.put("/consents/ai_context", json={"granted": True, "text_hash": old})
    assert resp.status_code == 409 and resp.json()["error"]["code"] == "CONSENT_TEXT_CHANGED"
    # Saying no never depends on what was on screen.
    resp = alice.put("/consents/ai_context", json={"granted": False, "text_hash": old})
    assert resp.status_code == 200
    assert [r.granted for r in db.scalars(select(UserConsent))] == [False]


@pytest.mark.parametrize(
    "change",
    ["UPDATE user_consents SET granted = false", "DELETE FROM user_consents"],
)
def test_the_database_refuses_changes_to_past_answers(alice, db, change):
    alice.put("/consents/ai_context", json={"granted": True})
    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text(change))
    db.rollback()


def test_the_data_export_has_the_words(alice, db):
    shown = _agree(alice, "ai_context")
    (row,) = collect(db, _uid(db, alice))["user_consents"]
    assert row["text"] == f"{shown['label']}\n{shown['description']}"


# --------------------------------------------------------------------------------- versions
def test_new_required_text_asks_again_without_forgetting_the_rest(alice, monkeypatch):
    for ctype in REQUIRED_CONSENTS:
        _agree(alice, ctype)
    profile = alice.get("/profile").json()
    assert profile["onboarding_completed"] is True and profile["consents_to_review"] == []
    _new_version(monkeypatch, "privacy_policy")
    profile = alice.get("/profile").json()
    assert profile["onboarding_completed"] is False
    assert profile["consents_to_review"] == ["privacy_policy"]
    now = _list(alice)["privacy_policy"]
    assert now["needs_review"] and not now["granted"]
    assert now["text"]["label"] == "New en wording"
    _agree(alice, "privacy_policy")
    assert alice.get("/profile").json()["onboarding_completed"] is True


@pytest.mark.parametrize(
    "ctype,check", [("reminder_email", _has_email_consent), ("reminder_call", has_call_consent)]
)
def test_background_work_uses_the_same_rule(app, alice, db, monkeypatch, ctype, check):
    # The call consent is listed only while calls are on.
    app.state.settings = app.state.settings.model_copy(update={"calls_enabled": True})
    uid = _uid(db, alice)
    assert check(db, uid) is False
    _agree(alice, ctype)
    assert check(db, uid) is True
    _new_version(monkeypatch, ctype)
    assert check(db, uid) is False


def test_saying_no_ends_the_review(alice, monkeypatch):
    _agree(alice, "reminder_email")
    _new_version(monkeypatch, "reminder_email")
    assert alice.get("/profile").json()["consents_to_review"] == ["reminder_email"]
    alice.put("/consents/reminder_email", json={"granted": False})
    assert alice.get("/profile").json()["consents_to_review"] == []


# ----------------------------------------------------------------------- outside AI companies
class Recorder:
    name, model, configured = "recorder", "m", True

    def __init__(self):
        self.sent: list[str] = []

    def complete(self, *, system, user, max_tokens, images=None):
        self.sent.append(user)
        return LLMResult("Ask your pharmacist.", self.model, self.name)


@pytest.fixture
def ai(settings, outbox, google):
    """An app that uses two outside companies, with that consent switched on."""
    apps = []

    def make(**changes):
        base = {
            "llm_provider": "gemini,groq",
            "gemini_api_key": "x",
            "groq_api_key": "x",
            "gemini_model": "a,b",
            "groq_model": "c",
            "assistant_open_mode": True,
            "feature_ai_company_consent": True,
        }
        llm = Recorder()
        app = create_app(
            settings.model_copy(update=base | changes), email=outbox, google=google, llm=llm
        )
        apps.append(app)
        return app, llm

    yield make
    for app in apps:
        app.state.engine.dispose()


def _on(app, actor):
    """The same signed-in person, talking to another app instance."""
    client = TestClient(app, headers={"Origin": "http://localhost:3000"})
    client.cookies.update(actor.client.cookies)
    actor.client, actor.app = client, app
    return actor


def test_companies_are_named_once_and_local_models_do_not_count(ai, settings):
    assert ai()[0].state.ai_companies == ("gemini", "groq")
    assert ai(feature_ai_company_consent=False)[0].state.ai_companies == ()
    local = settings.model_copy(
        update={
            "llm_provider": "mine",
            "llm_custom_providers": [
                {"name": "mine", "model": "m", "base_url": "http://localhost:11434/v1"}
            ],
        }
    )
    assert outside_companies(local) == ()


def test_the_consent_is_not_offered_while_the_feature_is_off(alice):
    assert "ai_external_provider" not in _list(alice)
    resp = alice.put("/consents/ai_external_provider", json={"granted": True})
    assert resp.status_code == 404 and resp.json()["error"]["code"] == "FEATURE_DISABLED"


AI_CALLS = [
    ("/safety/ai/ask", {"data": {"mode": "my_medicines"}}),
    ("/safety/ai/ask", {"data": {"mode": "general", "question": "Hello?"}}),
    ("/safety/ai-pairs", {"json": {}}),
    ("/safety/ai-review", {"json": {}}),
    ("/safety/ai-alternatives", {"json": {}}),
    ("/safety/explain", {"json": {}}),
]


def test_no_record_reaches_an_outside_company_without_that_consent(ai, alice):
    app, llm = ai()
    _on(app, alice)
    for name in ("Zebrametformin", "Zebraspirin"):
        alice.post(
            "/medications", json={"display_name": name, "dose_text": "1", "units_per_dose": 1}
        )
    alice.post("/conditions", json={"display_name": "Zebraasthma"})
    alice.put("/consents/ai_context", json={"granted": True})
    assert alice.get("/profile").json()["consents_to_review"] == ["ai_external_provider"]

    def use_everything():
        llm.sent.clear()
        chat = alice.post("/assistant/sessions", json={}).json()
        answers = [
            alice.post(f"/assistant/sessions/{chat['id']}/messages", json={"content": "Hello?"})
        ]
        for path, kwargs in AI_CALLS:
            answers.append(alice.post(path, **kwargs))
        assert all(a.status_code < 500 for a in answers), [a.text for a in answers]
        assert not [a.text for a in answers if a.status_code in (404, 422)]
        return [s for s in llm.sent if "zebra" in s.lower()]

    assert use_everything() == []
    _agree(alice, "ai_external_provider")
    assert len(use_everything()) >= 4  # the check above really looks where records would be


def test_switching_records_on_names_the_missing_consent(ai, alice):
    app, _ = ai(assistant_open_mode=False)
    _on(app, alice)
    alice.put("/consents/ai_context", json={"granted": True})
    resp = alice.post("/assistant/sessions", json={"context": {"medicines": True}})
    assert resp.status_code == 403
    error = resp.json()["error"]
    assert error["code"] == "CONSENT_REQUIRED"
    assert error["details"] == [{"consent_type": "ai_external_provider"}]


def test_a_further_company_asks_again_and_fewer_do_not(ai, alice, db):
    _on(ai()[0], alice)
    shown = _agree(alice, "ai_external_provider")
    assert "Google (Gemini), Groq" in shown["label"]
    assert db.scalar(select(UserConsent.scope)) == {"companies": ["gemini", "groq"]}
    _on(ai(llm_provider="groq")[0], alice)
    assert _list(alice)["ai_external_provider"]["granted"] is True
    more = {"llm_provider": "gemini,groq,openai", "openai_api_key": "x", "openai_model": "m"}
    _on(ai(**more)[0], alice)
    now = _list(alice)["ai_external_provider"]
    assert now["needs_review"] and not now["granted"] and "OpenAI" in now["text"]["label"]


def test_the_company_consent_always_needs_the_text(ai, alice):
    _on(ai()[0], alice)
    assert alice.put("/consents/ai_external_provider", json={"granted": True}).status_code == 422
    assert alice.put("/consents/ai_external_provider", json={"granted": False}).status_code == 200
