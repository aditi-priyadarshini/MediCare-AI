"""Monthly AI cost per company, and the ceiling that stops it (spec 05 §8.2).

LLM_PRICES_USD_PER_MILLION  "gemini=0.30/2.50,gemini-2=0.10/0.40"  input/output, per chain member
LLM_MONTHLY_LIMIT_USD       "gemini=20,groq=5"                     per company, all its models

Prices change and differ per account, so none are built in. A limit without a price refuses to
start: it could never be reached. Months are UTC. Requests that run at the same moment can pass
the limit together, so the last few may go slightly over it.
"""

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.assistant.models import AiUsage

log = logging.getLogger(__name__)
WARN_AT = Decimal("0.7")


def _amount(name: str, text: str) -> Decimal:
    try:
        value = Decimal(text.strip())
    except InvalidOperation:
        value = Decimal(-1)
    if not value.is_finite() or value < 0:
        raise ValueError(f"{name}: '{text.strip()}' is not an amount in US dollars")
    return value


def _pairs(setting: str, text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for part in filter(None, (p.strip() for p in text.split(","))):
        name, sep, value = part.partition("=")
        name = name.strip().lower()
        if not sep or not name or name in out:
            raise ValueError(f"{setting} must look like name=value,name=value with each name once")
        out[name] = value
    return out


@dataclass(frozen=True)
class Rules:
    company: dict[str, str]  # chain member -> company
    prices: dict[str, tuple[Decimal, Decimal]]
    limits: dict[str, Decimal]


def rules(settings, specs: Sequence) -> Rules:
    """Raises ValueError, so the app refuses to start, on anything that would not take effect."""
    company = {s.name: s.company for s in specs}
    prices = {}
    for name, text in _pairs(
        "LLM_PRICES_USD_PER_MILLION", settings.llm_prices_usd_per_million
    ).items():
        parts = text.split("/")
        if len(parts) != 2:
            raise ValueError(f"LLM_PRICES_USD_PER_MILLION: {name} needs input/output, like 0.3/2.5")
        prices[name] = (_amount(name, parts[0]), _amount(name, parts[1]))
    limits = {
        name: _amount(name, text)
        for name, text in _pairs("LLM_MONTHLY_LIMIT_USD", settings.llm_monthly_limit_usd).items()
    }
    for name in limits:
        members = [m for m, c in company.items() if c == name]
        if not members:
            raise ValueError(f"LLM_MONTHLY_LIMIT_USD names '{name}', which is not in LLM_PROVIDER")
        for m in members:
            if m not in prices or sum(prices[m]) == 0:
                raise ValueError(f"LLM_MONTHLY_LIMIT_USD needs a price for '{m}'")
    return Rules(company, prices, limits)


@dataclass(frozen=True)
class Spent:
    cost_usd: Decimal
    limit_usd: Decimal | None

    @property
    def reached(self) -> bool:
        return self.limit_usd is not None and self.cost_usd >= self.limit_usd

    @property
    def near(self) -> bool:
        return self.limit_usd is not None and self.cost_usd >= self.limit_usd * WARN_AT


class Budget:
    """Keeps the counts in the database, so a restart or a second process does not reset them."""

    def __init__(self, sessionmaker, r: Rules, now=lambda: datetime.now(UTC)):
        self._sessions, self._rules, self._now = sessionmaker, r, now

    def _month(self) -> date:
        return self._now().date().replace(day=1)

    def _company(self, member: str) -> str:
        return self._rules.company.get(member, member)

    def spent(self, member: str) -> Spent:
        company = self._company(member)
        with self._sessions() as db:
            cost = db.scalar(
                select(func.coalesce(func.sum(AiUsage.cost_usd), 0)).where(
                    AiUsage.month == self._month(), AiUsage.company == company
                )
            )
        return Spent(Decimal(cost), self._rules.limits.get(company))

    def allows(self, member: str) -> bool:
        if self._company(member) not in self._rules.limits:
            return True
        try:
            return not self.spent(member).reached
        except Exception:  # noqa: BLE001 - an unknown total must not become unlimited spending
            log.exception("ai_spend_unreadable provider=%s", member)
            return False

    def add(self, member: str, tokens_in: int, tokens_out: int, estimated: bool) -> None:
        price_in, price_out = self._rules.prices.get(member, (Decimal(0), Decimal(0)))
        row = {
            "calls": 1,
            "estimated_calls": int(estimated),
            "input_tokens": tokens_in,
            "output_tokens": tokens_out,
            "cost_usd": (tokens_in * price_in + tokens_out * price_out) / 1_000_000,
        }
        stmt = insert(AiUsage).values(
            month=self._month(), provider=member, company=self._company(member), **row
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=[AiUsage.month, AiUsage.provider],
            set_={k: getattr(AiUsage, k) + stmt.excluded[k] for k in row},
        )
        try:
            with self._sessions() as db:
                db.execute(stmt)
                db.commit()
        except Exception:  # noqa: BLE001 - the answer is already paid for; do not lose it
            log.exception("ai_spend_not_recorded provider=%s", member)
