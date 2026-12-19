"""Fixed-window rate limiting backed by Redis.

If Redis is unavailable the limiter fails open and logs a warning: an outage of
the cache must not lock every user out. Authentication still requires valid
credentials, and Argon2 makes brute force expensive regardless.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.logging import get_logger

logger = get_logger("app.rate_limit")


@dataclass(frozen=True, slots=True)
class RateLimitResult:
    allowed: bool
    remaining: int
    retry_after_seconds: int


class RateLimiter:
    def __init__(self, redis: Redis, *, prefix: str = "ratelimit") -> None:
        self._redis = redis
        self._prefix = prefix

    async def hit(self, key: str, *, limit: int, window_seconds: int) -> RateLimitResult:
        window = int(time.time()) // window_seconds
        redis_key = f"{self._prefix}:{key}:{window}"
        try:
            async with self._redis.pipeline(transaction=True) as pipe:
                pipe.incr(redis_key)
                pipe.expire(redis_key, window_seconds + 1)
                count, _ = await pipe.execute()
        except RedisError as exc:
            logger.warning("rate_limit_unavailable", error_type=type(exc).__name__)
            return RateLimitResult(allowed=True, remaining=limit, retry_after_seconds=0)

        count = int(count)
        retry_after = window_seconds - int(time.time()) % window_seconds
        return RateLimitResult(
            allowed=count <= limit,
            remaining=max(limit - count, 0),
            retry_after_seconds=retry_after if count > limit else 0,
        )
