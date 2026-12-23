"""The monthly ceiling: counted from what the provider reports, kept in the database, and final."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.assistant import provider as P
from app.assistant.models import AiUsage
from app.assistant.spend import Budget, Rules
from app.main import create_app
from tests.test_llm_providers import KEY, Scripted, ask, cfg, http, promote  # noqa: F401

PRICE = (Decimal(1), Decimal(10))  # USD per million tokens


def budget(app, limit="0.01", now=None):
    r = Rules(
        {"gemini": "gemini", "gemini-2": "gemini", "groq": "groq"},
        dict.fromkeys(("gemini", "gemini-2"), PRICE),
        {"gemini": Decimal(limit)} if limit else {},
    )
    return Budget(app.state.sessionmaker, r, **({"now": now} if now else {}))


class Paid(Scripted):
    def complete(self, **kw):
        r = super().complete(**kw)
        return P.LLMResult(r.text, r.model, r.provider, usage=P.Usage(1000, 400))  # $0.005


def test_a_spent_company_is_skipped_with_all_its_models_and_survives_a_restart(app, db):
    a, a2, b = Paid("gemini"), Paid("gemini-2"), Paid("groq")
    chain = P.FailoverProvider([a, a2, b])
    chain.budget = budget(app)
    assert [ask(chain).provider for _ in range(3)] == ["gemini", "gemini", "groq"]
    again = P.FailoverProvider([a, a2, b])
    again.budget = budget(app)
    r = ask(again)
    assert r.provider == "groq" and r.attempted == ("groq",)  # gemini never saw this one
    assert (a.calls, a2.calls) == (2, 0)
    row = db.get(AiUsage, (datetime.now(UTC).date().replace(day=1), "gemini"))
    assert (row.calls, row.input_tokens, row.output_tokens) == (2, 2000, 800)
    assert row.cost_usd == Decimal("0.01")
    assert again.test("gemini")[0] is False and a.calls == 2


def test_nobody_left_means_no_answer_and_nothing_sent_until_next_month(app):
    a, day = Paid("gemini"), [datetime(2026, 11, 30, 23, tzinfo=UTC)]
    chain = P.FailoverProvider([a])
    chain.budget = budget(app, "0.004", now=lambda: day[0])
    ask(chain)
    with pytest.raises(P.LLMUnavailable, match="monthly limit") as err:
        ask(chain)
    assert err.value.attempted == () and a.calls == 1
    day[0] = datetime(2026, 12, 1, tzinfo=UTC)
    assert ask(chain).provider == "gemini"


def test_without_a_limit_it_only_counts(app, db):
    chain = P.FailoverProvider([Paid("groq")])
    chain.budget = budget(app, None)
    ask(chain)
    row = db.scalars(select(AiUsage)).one()
    assert (row.provider, row.calls, row.cost_usd) == ("groq", 1, 0)


def test_an_unreadable_total_stops_a_limited_provider_only(app):
    def broken():
        raise RuntimeError("database is away")

    b = budget(app)
    b._sessions = broken
    assert not b.allows("gemini") and b.allows("groq")
    b.add("gemini", 1, 1, False)  # an answer that is already there is not lost


@pytest.mark.parametrize(
    ("member", "reply", "expected"),
    [
        (
            P.AnthropicProvider(KEY, "m"),
            {"content": [{"type": "text", "text": "Hi"}],
             "usage": {"input_tokens": 12, "output_tokens": 3, "cache_read_input_tokens": 5}},
            P.Usage(17, 3),
        ),
        (
            P.OpenAICompatibleProvider("groq", "https://api.groq.com/openai/v1", KEY, "m"),
            {"choices": [{"message": {"content": "Hi"}}],
             "usage": {"prompt_tokens": 12, "completion_tokens": 3, "total_tokens": 15}},
            P.Usage(12, 3),
        ),
        (
            P.GeminiProvider("gemini", KEY, "m"),
            {"candidates": [{"content": {"parts": [{"text": "Hi"}]}}],
             "usageMetadata": {"promptTokenCount": 12, "candidatesTokenCount": 3,
                               "thoughtsTokenCount": 40}},
            P.Usage(12, 43),
        ),
        (
            P.OpenAICompatibleProvider("x", "https://example.com/v1", KEY, "m"),
            {"choices": [{"message": {"content": "Hi"}}]},
            P.Usage(3, 100, estimated=True),
        ),
    ],
)  # fmt: skip
def test_tokens_are_read_from_each_kind_of_reply(http, member, reply, expected):  # noqa: F811
    http.queue.append(reply)
    assert ask(member).usage == expected


def test_a_useless_reply_is_billed_too(http, app, db):  # noqa: F811
    http.queue.append({"candidates": [], "usageMetadata": {"promptTokenCount": 50}})
    chain = P.FailoverProvider([P.GeminiProvider("gemini", KEY, "m")])
    chain.budget = budget(app)
    with pytest.raises(P.LLMUnavailable):
        ask(chain)
    assert db.scalars(select(AiUsage)).one().input_tokens == 50


@pytest.mark.parametrize(
    ("limit", "prices", "message"),
    [
        ("gemini=5", "", "needs a price for 'gemini'"),
        ("gemini=5", "gemini=1/2", "needs a price for 'gemini-2'"),
        ("gemini=5", "gemini=0/0,gemini-2=1/2", "needs a price for 'gemini'"),
        ("groq=5", "groq=1/2", "not in LLM_PROVIDER"),
        ("gemini", "", "must look like"),
        ("gemini=-1", "gemini=1/2,gemini-2=1/2", "not an amount"),
        ("", "gemini=3", "input/output"),
        ("", "gemini=a/b", "not an amount"),
    ],
)
def test_a_limit_that_could_not_work_refuses_to_start(limit, prices, message):
    kw = dict(llm_provider="gemini", gemini_api_key=KEY, gemini_model="a,b")
    with pytest.raises(ValueError, match=message):
        cfg(**kw, llm_monthly_limit_usd=limit, llm_prices_usd_per_million=prices)
    cfg(
        **kw,
        llm_monthly_limit_usd="gemini=5",
        llm_prices_usd_per_million="gemini=1/2, gemini-2=1/2",
    )


def test_the_administrator_sees_it(app, make_actor, db):
    chain = P.FailoverProvider([Paid("gemini"), Paid("groq")])
    chain.budget = budget(app, "0.006")
    app.state.llm = chain
    ask(chain)
    boss = make_actor("spend-boss@example.com")
    promote(db, boss)
    status = {c["id"]: c for c in boss.get("/admin/system").json()["checks"]}["ai"]
    assert status["state"] == "warning" and "Over 70%" in status["detail"]
    ask(chain)
    rows = boss.get("/admin/llm/providers").json()["providers"]
    assert [(r["spent_usd"], r["limit_usd"], r["limit_reached"]) for r in rows] == [
        (0.01, 0.006, True),
        (0, None, False),
    ]


def test_the_app_itself_applies_the_configured_limit(settings, outbox):
    on = settings.model_copy(
        update=dict(
            llm_provider="gemini",
            gemini_api_key=KEY,
            llm_monthly_limit_usd="gemini=1",
            llm_prices_usd_per_million="gemini=1/2",
        )
    )
    app = create_app(on, email=outbox)
    try:
        budget = app.state.llm.budget
        assert budget.allows("gemini")
        budget.add("gemini", 1_000_000, 0, False)
        assert not budget.allows("gemini")
    finally:
        app.state.engine.dispose()
