"""Shared Redis client for the AI service's grounding and derivation caches.

``grounding_cache.py`` and ``derivation/cache.py`` each want a lazily
constructed, module-global ``redis.asyncio`` client against the same Redis
instance. Duplicating the URL-resolution and lazy-construction logic in both
places means any future change to connection policy (TLS, timeouts, pool
size, retry) has to be found and applied twice, and a partial fix is
invisible until it fails. This module owns the URL and the client singleton
for those two callers.

It is not yet the *only* such module: ``app/baseline/anchor_cache.py`` and
``app/services/rag_job_store.py`` still carry their own character-identical
``_redis_url()``/``_client()`` copies with their own separate connection
pools. That consolidation is out of scope here -- ``rag_job_store`` in
particular has its own ``close_store_redis`` wired into ``main.py``'s
lifespan, and merging it needs its own review.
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
