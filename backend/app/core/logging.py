"""Structured JSON logging with request IDs.

Policy: never log request/response bodies, query strings, passwords, OTPs, tokens, medicine
names, lab values, report contents or chat messages. Log route templates and metadata only.

Three things enforce it: only the fields in _EXTRA_FIELDS are written, exceptions are reduced to
their type, and secrets that still reach a message are masked. Clinical words cannot be recognised
by a filter, so tests/test_observability.py checks real requests instead.
"""

import json
import logging
import re
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_ctx: ContextVar[str | None] = ContextVar("request_id", default=None)

_EXTRA_FIELDS = ("method", "path", "status", "duration_ms", "event")

# Libraries that write addresses (with query strings), statements or payloads below WARNING.
_QUIET = ("httpx", "httpcore", "urllib3", "sqlalchemy.engine", "aiortc", "aioice", "kombu", "amqp")

_KEYS = r"[\w-]*(?:password|passwd|secret|token|api[_-]?key|otp|authorization|cookie|csrf)[\w-]*"
_MASKS = (
    (re.compile(r"(?i)\b(bearer|basic)\s+[\w.~+/=-]{8,}"), r"\1 [redacted]"),
    (
        re.compile(rf"(?i)([\"']?\b{_KEYS}[\"']?\s*[=:]\s*)(\"[^\"]*\"|'[^']*'|[^\s,;&}})]+)"),
        r"\1[redacted]",
    ),
    (re.compile(r"(?i)(\w+://[^\s/:@]*:)[^\s/@]+@"), r"\1[redacted]@"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[email]"),
)


def redact(message: str) -> str:
    for pattern, replacement in _MASKS:
        message = pattern.sub(replacement, message)
    return message


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact(record.getMessage()),
            "request_id": request_id_ctx.get(),
        }
        for field in _EXTRA_FIELDS:
            if hasattr(record, field):
                value = getattr(record, field)
                payload[field] = redact(value) if isinstance(value, str) else value
        if record.exc_info and record.exc_info[0]:
            # Exception type only: messages/tracebacks can embed user data.
            payload["exc_type"] = record.exc_info[0].__name__
        return json.dumps(payload)


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    # Uvicorn's access log includes query strings; we emit our own request log instead.
    logging.getLogger("uvicorn.access").disabled = True
    for name in _QUIET:
        logging.getLogger(name).setLevel(logging.WARNING)
