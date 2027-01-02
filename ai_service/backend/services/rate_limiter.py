import hashlib
import hmac
import time

from fastapi import HTTPException, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from backend.config import (
    AI_INTERACTIVE_RATE_LIMIT,
    AI_LESSON_RATE_LIMIT,
    AI_RATE_LIMIT_WINDOW_SECONDS,
    AI_SERVICE_KEY,
    REDIS_URL,
)

logger_name = "backend.services.rate_limiter"

RATE_LIMIT_SCRIPT = """
local count = redis.call("INCR", KEYS[1])
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
end
return {count, ttl}
"""

redis_client: Redis | None = None


def create_redis_client() -> Redis:
    """Create the shared asynchronous Redis client."""
    return Redis.from_url(REDIS_URL, decode_responses=True)


async def initialize_rate_limiter() -> None:
    """Connect to Redis and fail startup if the shared store is unavailable."""
    global redis_client

    client = create_redis_client()
    try:
        await client.ping()
    except Exception:
        await client.aclose()
        raise
    redis_client = client


async def close_rate_limiter() -> None:
    """Close the shared Redis connection pool."""
    global redis_client

    if redis_client is not None:
        client = redis_client
        redis_client = None
        await client.aclose()


def get_rate_limit_principal(request: Request) -> str:
    """Return a stable identity without storing bearer tokens in Redis."""
    claims = request.scope.get("state", {}).get("oauth_claims", {})
    if isinstance(claims, dict):
        principal = claims.get("client_id") or claims.get("azp")
        if isinstance(principal, str) and principal.strip():
            return principal.strip()

    # This AI service currently receives one shared client-credentials identity.
    # Use a keyed digest of the configured service key, never the raw secret.
    service_key = (AI_SERVICE_KEY or "").strip()
    if service_key:
        return hmac.new(
            service_key.encode("utf-8"),
            b"ai-service-shared-principal",
            hashlib.sha256,
        ).hexdigest()

    return "ai-service-shared-principal"


def _redis_key(principal: str, category: str, window: int) -> str:
    digest = hashlib.sha256(principal.encode("utf-8")).hexdigest()
    bucket = int(time.time()) // window
    return f"ai-rate:{category}:{digest}:{bucket}"


async def enforce_rate_limit(request: Request, category: str = "interactive") -> None:
    """Enforce a distributed fixed-window limit for an AI generation request."""
    if category == "lesson":
        limit = AI_LESSON_RATE_LIMIT
    elif category == "interactive":
        limit = AI_INTERACTIVE_RATE_LIMIT
    else:
        raise ValueError("Unknown AI rate-limit category.")

    client = redis_client
    if client is None:
        raise HTTPException(
            status_code=503,
            detail="Rate limiting service unavailable.",
        )

    principal = get_rate_limit_principal(request)
    key = _redis_key(principal, category, AI_RATE_LIMIT_WINDOW_SECONDS)

    try:
        result = await client.eval(
            RATE_LIMIT_SCRIPT,
            1,
            key,
            AI_RATE_LIMIT_WINDOW_SECONDS,
        )
    except RedisError as exc:
        import logging

        logging.getLogger(logger_name).error("Redis rate-limit operation failed: %s", exc)
        raise HTTPException(
            status_code=503,
            detail="Rate limiting service unavailable.",
        ) from exc

    count, ttl = int(result[0]), int(result[1])
    if count > limit:
        retry_after = max(1, ttl)
        raise HTTPException(
            status_code=429,
            detail="AI request rate limit exceeded.",
            headers={"Retry-After": str(retry_after)},
        )
