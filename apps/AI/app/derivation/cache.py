"""Redis-backed cache for trajectory milestone derivations."""

from __future__ import annotations

import json
import logging
import os
from typing import Optional

import redis.asyncio as aioredis

from ..config import get_settings
from .schemas import MilestoneDerivation

log = logging.getLogger("app.derivation.cache")

KEY_PREFIX = "lyftrr:deriv:"

_redis: Optional[aioredis.Redis] = None


def _redis_url() -> str:
    raw = (os.environ.get("REDIS_URL") or "").strip()
    if raw:
        return raw
    return get_settings().redis_url.strip() or "redis://localhost:6379/0"


async def _client() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(_redis_url(), decode_responses=True)
    return _redis


def derivation_cache_key(
    trajectory_id: str,
    milestone_id: str,
    *,
    taxonomy_version: str,
) -> str:
    tid = trajectory_id.strip()
    mid = milestone_id.strip()
    tv = (taxonomy_version or "v1").strip()
    return f"{KEY_PREFIX}{tv}:{tid}:{mid}"


async def get_cached_derivation(
    trajectory_id: str,
    milestone_id: str,
    *,
    taxonomy_version: str = "v1",
    source_hash: str | None = None,
) -> Optional[MilestoneDerivation]:
    key = derivation_cache_key(
        trajectory_id,
        milestone_id,
        taxonomy_version=taxonomy_version,
    )
    try:
        client = await _client()
        raw = await client.get(key)
    except Exception as exc:
        log.warning("derivation.cache.read_failed key=%s err=%s", key, exc)
        return None
    if not raw:
        return None
    try:
        data = json.loads(raw)
        cached = MilestoneDerivation.model_validate(data)
        if source_hash and cached.source_hash != source_hash:
            return None
        return cached
    except Exception as exc:
        log.warning("derivation.cache.parse_failed key=%s err=%s", key, exc)
        return None


async def set_cached_derivation(
    derivation: MilestoneDerivation,
    trajectory_id: str,
    *,
    taxonomy_version: str = "v1",
    ttl_seconds: int | None = None,
) -> None:
    settings = get_settings()
    ttl = ttl_seconds if ttl_seconds is not None else max(
        3600,
        int(settings.derivation_cache_ttl_seconds),
    )
    key = derivation_cache_key(
        trajectory_id,
        derivation.milestone_id,
        taxonomy_version=taxonomy_version,
    )
    payload = derivation.model_dump(by_alias=True)
    try:
        client = await _client()
        await client.set(key, json.dumps(payload), ex=ttl)
    except Exception as exc:
        log.warning("derivation.cache.write_failed key=%s err=%s", key, exc)
