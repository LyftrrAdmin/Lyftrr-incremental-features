"""One shared Redis client for the AI service.

``grounding_cache.py`` and ``derivation/cache.py`` each want a lazily
constructed, module-global ``redis.asyncio`` client against the same Redis
instance. Duplicating the URL-resolution and lazy-construction logic in both
places means any future change to connection policy (TLS, timeouts, pool
size, retry) has to be found and applied twice, and a partial fix is
invisible until it fails. This module is the one place that owns the URL and
the client singleton; both callers get it from here.
"""

from __future__ import annotations

import os
from typing import Optional

import redis.asyncio as aioredis

from .config import get_settings

_redis: Optional[aioredis.Redis] = None


def get_redis_url() -> str:
    raw = (os.environ.get("REDIS_URL") or "").strip()
    if raw:
        return raw
    return get_settings().redis_url.strip() or "redis://localhost:6379/0"


async def get_shared_client() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(get_redis_url(), decode_responses=True)
    return _redis
