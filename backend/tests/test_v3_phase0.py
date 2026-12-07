"""V3 phase 0 (spec 05 §16): safe AI default, Redis-backed rate limits, feature flags and
synthetic-account marking."""

import logging
import os
import uuid

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update

from app.core.config import Settings
from app.core.errors import install_error_handlers
from app.core.features import FEATURES, require_feature
from app.core.ratelimit import InMemoryRateLimiter, RedisRateLimiter, build_limiter
from app.identity.models import User

TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")


# --------------------------------------------------------------------------- AI default


def test_open_mode_is_off_by_default():
    assert Settings(_env_file=None).assistant_open_mode is False


# --------------------------------------------------------------------------- rate limits


def _redis_or_skip() -> RedisRateLimiter:
    limiter = RedisRateLimiter(TEST_REDIS_URL)
    try:
        limiter._redis.ping()
    except Exception:
        pytest.skip(f"no Redis at {TEST_REDIS_URL}")
    return limiter


def test_limiter_choice_follows_redis_url():
    assert isinstance(build_limiter(None), InMemoryRateLimiter)
    assert isinstance(build_limiter(TEST_REDIS_URL), RedisRateLimiter)


def test_redis_limiter_allows_up_to_the_limit_then_blocks():
    limiter = _redis_or_skip()
    key = f"test:{uuid.uuid4().hex}"
    assert [limiter.allow(key, 3, 60)[0] for _ in range(3)] == [True, True, True]
    allowed, retry_after = limiter.allow(key, 3, 60)
    assert allowed is False and 1 <= retry_after <= 60


def test_redis_limits_are_shared_between_processes():
    """Two limiter instances stand in for two backend processes."""
    one, two = _redis_or_skip(), _redis_or_skip()
    key = f"test:{uuid.uuid4().hex}"
    assert one.allow(key, 2, 60)[0] and two.allow(key, 2, 60)[0]
    assert one.allow(key, 2, 60)[0] is False


def test_redis_limiter_keys_are_independent():
    limiter = _redis_or_skip()
    a, b = f"test:{uuid.uuid4().hex}", f"test:{uuid.uuid4().hex}"
    assert limiter.allow(a, 1, 60)[0] and limiter.allow(b, 1, 60)[0]


def test_zero_limit_always_blocks():
    limiter = _redis_or_skip()
    assert limiter.allow(f"test:{uuid.uuid4().hex}", 0, 60)[0] is False


def test_unreachable_redis_falls_back_to_in_process_limits():
    limiter = RedisRateLimiter("redis://127.0.0.1:1/0")  # nothing listens on port 1
    key = f"test:{uuid.uuid4().hex}"
    assert limiter.allow(key, 1, 60)[0] is True
    assert limiter.allow(key, 1, 60)[0] is False  # still limited, not failing open


def test_production_without_redis_starts_but_warns():
    """Not fatal yet, so a server whose compose file has no Redis service keeps running."""
    from app.main import create_app

    prod = Settings(
        _env_file=None,
        environment="production",
        secret_key="z" * 40,
        cookie_secure=True,
        email_backend="smtp",
        database_url=os.environ.get(
            "TEST_DATABASE_URL",
            "postgresql+psycopg://medicare:medicare@localhost:5432/medicare_test",
        ),
        frontend_origins="https://app.example.com",
    )
    records: list[logging.LogRecord] = []
    handler = logging.Handler()
    handler.emit = records.append
    logger = logging.getLogger("app.ratelimit")
    logger.addHandler(handler)  # on the named logger: create_app reconfigures the root logger
    try:
        app = create_app(prod)
    finally:
        logger.removeHandler(handler)
    try:
        assert isinstance(app.state.limiter, InMemoryRateLimiter)
        assert any("REDIS_URL is not set" in r.getMessage() for r in records)
    finally:
        app.state.engine.dispose()


# --------------------------------------------------------------------------- feature flags


def test_features_are_off_by_default_and_listed(alice):
    r = alice.get("/meta/features")
    assert r.status_code == 200
    assert r.json() == {"features": {name: False for name in FEATURES}}


def test_features_endpoint_reflects_settings(settings, outbox, google):
    from app.main import create_app

    app = create_app(
        settings.model_copy(update={"feature_family": True}), email=outbox, google=google
    )
    try:
        flags = TestClient(app).get("/api/v1/meta/features").json()["features"]
        assert flags["family"] is True and flags["timeline"] is False
    finally:
        app.state.engine.dispose()


def _guarded_app(settings: Settings) -> TestClient:
    app = FastAPI()
    app.state.settings = settings
    install_error_handlers(app)

    @app.get("/thing", dependencies=[Depends(require_feature("family"))])
    def thing():
        return {"ok": True}

    return TestClient(app)


def test_disabled_feature_answers_feature_disabled(settings):
    r = _guarded_app(settings).get("/thing")
    assert r.status_code == 404 and r.json()["error"]["code"] == "FEATURE_DISABLED"


def test_enabled_feature_is_served(settings):
    r = _guarded_app(settings.model_copy(update={"feature_family": True})).get("/thing")
    assert r.status_code == 200


def test_unknown_feature_name_is_a_programming_error():
    with pytest.raises(ValueError):
        require_feature("teleportation")


# --------------------------------------------------------------------------- synthetic accounts


def test_new_accounts_are_not_synthetic(alice):
    assert alice.get("/auth/me").json()["user"]["is_synthetic"] is False


def test_synthetic_accounts_are_flagged_and_left_out_of_admin_counts(make_actor, alice, db):
    boss = make_actor("boss@example.com")
    db.execute(update(User).where(User.email == boss.email).values(role="admin"))
    demo = make_actor("demo.patient@example.com")
    db.execute(update(User).where(User.email == demo.email).values(is_synthetic=True))
    db.commit()

    assert demo.get("/auth/me").json()["user"]["is_synthetic"] is True
    assert boss.get("/admin/overview").json()["users"] == 2  # boss + alice, not the demo
