import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import pytest
from fastapi import HTTPException
from redis.exceptions import RedisError
from starlette.requests import Request

from backend.services import rate_limiter


def make_request(state=None):
    return Request(
        {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": "/",
            "raw_path": b"/",
            "query_string": b"",
            "headers": [],
            "client": ("testclient", 123),
            "server": ("testserver", 80),
            "state": state or {},
        }
    )


class FakeRedis:
    def __init__(self, result=(1, 60), error=None):
        self.result = result
        self.error = error
        self.calls = []

    async def eval(self, script, number_of_keys, key, window):
        self.calls.append((script, number_of_keys, key, window))
        if self.error:
            raise self.error
        return self.result


@pytest.fixture(autouse=True)
def reset_rate_limiter(monkeypatch):
    monkeypatch.setattr(rate_limiter, "redis_client", None)
    monkeypatch.setattr(rate_limiter, "AI_INTERACTIVE_RATE_LIMIT", 30)
    monkeypatch.setattr(rate_limiter, "AI_LESSON_RATE_LIMIT", 5)
    monkeypatch.setattr(rate_limiter, "AI_RATE_LIMIT_WINDOW_SECONDS", 60)
    monkeypatch.setattr(rate_limiter, "AI_SERVICE_KEY", "test-service-secret")


@pytest.mark.asyncio
async def test_missing_redis_client_fails_closed():
    with pytest.raises(HTTPException) as exc:
        await rate_limiter.enforce_rate_limit(make_request())

    assert exc.value.status_code == 503


@pytest.mark.asyncio
async def test_redis_error_fails_closed(monkeypatch):
    fake = FakeRedis(error=RedisError("Redis unavailable"))
    monkeypatch.setattr(rate_limiter, "redis_client", fake)

    with pytest.raises(HTTPException) as exc:
        await rate_limiter.enforce_rate_limit(make_request())

    assert exc.value.status_code == 503


@pytest.mark.asyncio
async def test_request_within_interactive_limit_is_allowed(monkeypatch):
    fake = FakeRedis(result=(30, 42))
    monkeypatch.setattr(rate_limiter, "redis_client", fake)

    await rate_limiter.enforce_rate_limit(make_request())

    assert len(fake.calls) == 1
    assert fake.calls[0][1] == 1
    assert fake.calls[0][3] == 60
    assert ":interactive:" in fake.calls[0][2]


@pytest.mark.asyncio
async def test_request_over_interactive_limit_returns_429(monkeypatch):
    fake = FakeRedis(result=(31, 42))
    monkeypatch.setattr(rate_limiter, "redis_client", fake)

    with pytest.raises(HTTPException) as exc:
        await rate_limiter.enforce_rate_limit(make_request())

    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "42"


@pytest.mark.asyncio
async def test_lesson_category_uses_separate_limit(monkeypatch):
    fake = FakeRedis(result=(5, 25))
    monkeypatch.setattr(rate_limiter, "redis_client", fake)

    await rate_limiter.enforce_rate_limit(
        make_request(),
        category="lesson",
    )

    assert ":lesson:" in fake.calls[0][2]


@pytest.mark.asyncio
async def test_lesson_category_returns_429_over_its_limit(monkeypatch):
    fake = FakeRedis(result=(6, 25))
    monkeypatch.setattr(rate_limiter, "redis_client", fake)

    with pytest.raises(HTTPException) as exc:
        await rate_limiter.enforce_rate_limit(
            make_request(),
            category="lesson",
        )

    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "25"


def test_client_id_is_used_as_principal():
    request = make_request(
        {
            "oauth_claims": {
                "client_id": "trusted-client",
                "azp": "another-client",
            }
        }
    )

    assert rate_limiter.get_rate_limit_principal(request) == "trusted-client"


def test_azp_is_used_when_client_id_is_missing():
    request = make_request({"oauth_claims": {"azp": "trusted-azp"}})

    assert rate_limiter.get_rate_limit_principal(request) == "trusted-azp"


def test_service_key_fallback_does_not_expose_secret():
    request = make_request()

    principal = rate_limiter.get_rate_limit_principal(request)

    assert principal != "test-service-secret"
    assert "test-service-secret" not in principal


def test_redis_key_does_not_expose_principal():
    principal = "sensitive-bearer-token"
    key = rate_limiter._redis_key(principal, "interactive", 60)

    assert principal not in key
    assert "sensitive-bearer-token" not in key
    assert key.startswith("ai-rate:interactive:")


@pytest.mark.asyncio
async def test_unknown_category_is_rejected():
    with pytest.raises(ValueError, match="Unknown AI rate-limit category"):
        await rate_limiter.enforce_rate_limit(
            make_request(),
            category="unknown",
        )


def test_redis_script_uses_atomic_increment_and_expiry():
    script = rate_limiter.RATE_LIMIT_SCRIPT

    assert 'redis.call("INCR"' in script
    assert 'redis.call("TTL"' in script
    assert 'redis.call("EXPIRE"' in script
