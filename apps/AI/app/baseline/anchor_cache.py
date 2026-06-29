"""Redis-backed cache for BARS anchor ladders."""

from __future__ import annotations

import json
import logging
import os
from typing import Optional

import redis.asyncio as aioredis

from ..config import get_settings
from .schemas import BarsLadder

log = logging.getLogger("app.baseline.anchor_cache")

KEY_PREFIX = "lyftrr:bars:"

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


def _cache_key(skill_key: str, domain_track: str, taxonomy_version: str) -> str:
    sk = skill_key.strip().lower()
    dt = domain_track.strip().lower().replace(" ", "_")
    tv = taxonomy_version.strip() or "v1"
    return f"{KEY_PREFIX}{tv}:{sk}:{dt}"


async def get_cached_ladder(
    skill_key: str,
    domain_track: str,
    *,
    taxonomy_version: str = "v1",
) -> Optional[BarsLadder]:
    key = _cache_key(skill_key, domain_track, taxonomy_version)
    try:
        client = await _client()
        raw = await client.get(key)
    except Exception as exc:
        log.warning("baseline.anchor_cache.read_failed key=%s err=%s", key, exc)
        return None
    if not raw:
        return None
    try:
        data = json.loads(raw)
        ladder = BarsLadder.model_validate(data)
        ladder.cached = True
        return ladder
    except Exception as exc:
        log.warning("baseline.anchor_cache.parse_failed key=%s err=%s", key, exc)
        return None


async def set_cached_ladder(
    ladder: BarsLadder,
    *,
    taxonomy_version: str = "v1",
    ttl_seconds: int | None = None,
) -> None:
    settings = get_settings()
    ttl = ttl_seconds if ttl_seconds is not None else max(3600, int(settings.bars_anchor_cache_ttl_seconds))
    key = _cache_key(ladder.skill_key, ladder.domain_track, taxonomy_version)
    payload = ladder.model_dump()
    payload["cached"] = False
    try:
        client = await _client()
        await client.set(key, json.dumps(payload), ex=ttl)
    except Exception as exc:
        log.warning("baseline.anchor_cache.write_failed key=%s err=%s", key, exc)
