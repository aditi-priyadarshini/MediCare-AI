"""Sliding-window rate limiters behind one small interface: allow(key, limit, window) and reset().

InMemoryRateLimiter counts per process, which is only correct with a single process. With
REDIS_URL set, RedisRateLimiter shares the counts between every backend process and the worker.
"""

import logging
import threading
import time
import uuid
from collections import deque
from typing import Protocol

from fastapi import Request

from app.core.errors import AppError

log = logging.getLogger("app.ratelimit")


class RateLimiter(Protocol):
    def allow(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]: ...

    def reset(self) -> None: ...


class InMemoryRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        """Record a hit. Returns (allowed, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and q[0] <= now - window_seconds:
                q.popleft()
            if len(q) >= limit:
                return False, max(1, int(window_seconds - (now - q[0])))
            q.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


# Atomic sliding window on a sorted set (score = hit time in ms). Returns {allowed, retry_ms}.
_SLIDING_WINDOW = """
local key, now, window, limit, member = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2]),
    tonumber(ARGV[3]), ARGV[4]
if limit <= 0 then return {0, window} end
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
if redis.call('ZCARD', key) >= limit then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    return {0, tonumber(oldest[2]) + window - now}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, 0}
"""


class RedisRateLimiter:
    """Shared limits in Redis. If Redis is unreachable, falls back to per-process limits (and
    logs it) rather than failing open with no limit or locking every user out."""

    prefix = "ratelimit:"

    def __init__(self, url: str, client=None) -> None:
        import redis  # imported here so the in-memory path needs no Redis client installed

        self._redis = client or redis.Redis.from_url(
            url, socket_timeout=0.5, socket_connect_timeout=0.5
        )
        self._script = self._redis.register_script(_SLIDING_WINDOW)
        self._fallback = InMemoryRateLimiter()
        self._errors = (redis.RedisError, OSError)

    def allow(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        now_ms = int(time.time() * 1000)
        window_ms = window_seconds * 1000
        try:
            allowed, retry_ms = self._script(
                keys=[self.prefix + key],
                args=[now_ms, window_ms, limit, f"{now_ms}-{uuid.uuid4().hex}"],
            )
        except self._errors:
            log.warning("redis unavailable; using in-process rate limits", exc_info=True)
            return self._fallback.allow(key, limit, window_seconds)
        if allowed:
            return True, 0
        return False, max(1, -(-int(retry_ms) // 1000))  # round up to whole seconds

    def ping(self) -> bool:
        try:
            return bool(self._redis.ping())
        except self._errors:
            return False

    def reset(self) -> None:
        self._fallback.reset()
        for key in self._redis.scan_iter(match=self.prefix + "*"):
            self._redis.delete(key)


def build_limiter(redis_url: str | None) -> RateLimiter:
    return RedisRateLimiter(redis_url) if redis_url else InMemoryRateLimiter()


def client_ip(request: Request) -> str:
    # Uvicorn (--proxy-headers) puts the forwarded address here, but only when the request comes
    # from a proxy listed in FORWARDED_ALLOW_IPS. Without it, everyone shares the proxy's address.
    return request.client.host if request.client else "unknown"


def enforce(request: Request, scope: str, ident: str, limit: int, window_seconds: int) -> None:
    if not request.app.state.settings.rate_limit_enabled:
        return
    allowed, retry_after = request.app.state.limiter.allow(
        f"{scope}:{ident}", limit, window_seconds
    )
    if not allowed:
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many attempts. Please wait and try again.",
            headers={"Retry-After": str(retry_after)},
        )


def rate_limit_ip(scope: str, limit: int, window_seconds: int):
    def dependency(request: Request) -> None:
        enforce(request, scope, client_ip(request), limit, window_seconds)

    return dependency
