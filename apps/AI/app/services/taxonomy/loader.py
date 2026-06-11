"""Load role taxonomy from JSON file and/or Postgres; exact alias lookup (v1)."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ...config import get_settings
from .types import LevelRecord, ResolvedRoles, TrackRecord

log = logging.getLogger("app.taxonomy")

_TAXONOMY: Dict[str, Any] | None = None
_ALIAS_INDEX: Dict[str, LevelRecord] = {}
_LEVEL_BY_ID: Dict[str, LevelRecord] = {}


def _default_json_path() -> Path:
    return Path(__file__).resolve().parents[3] / "taxonomy" / "v1" / "taxonomy.json"


def normalize_role_token(value: str) -> str:
    """Lowercase, collapse whitespace, strip non-alphanumeric for alias keys."""
    s = (value or "").lower().strip()
    s = re.sub(r"[^a-z0-9]+", "", s)
    return s


def _parse_taxonomy_payload(raw: dict[str, Any]) -> None:
    global _TAXONOMY, _ALIAS_INDEX, _LEVEL_BY_ID
    _TAXONOMY = raw
    _ALIAS_INDEX = {}
    _LEVEL_BY_ID = {}
    tracks = raw.get("tracks") or []
    for tr in tracks:
        if not isinstance(tr, dict):
            continue
        track = TrackRecord(
            track_id=str(tr.get("track_id") or ""),
            display_name=str(tr.get("display_name") or ""),
            industry=str(tr.get("industry") or ""),
            function=str(tr.get("function") or ""),
        )
        if not track.track_id:
            continue
        for lv in tr.get("levels") or []:
            if not isinstance(lv, dict):
                continue
            level_id = str(lv.get("level_id") or "")
            if not level_id:
                continue
            aliases_raw = [str(lv.get("canonical_title") or "")]
            aliases_raw.extend(str(a) for a in (lv.get("aliases") or []) if a)
            aliases = tuple(dict.fromkeys(a.strip() for a in aliases_raw if a.strip()))
            rec = LevelRecord(
                level_id=level_id,
                track_id=track.track_id,
                ordinal=int(lv.get("ordinal") or 0),
                canonical_title=str(lv.get("canonical_title") or ""),
                aliases=aliases,
                track=track,
            )
            _LEVEL_BY_ID[level_id] = rec
            for alias in aliases:
                key = normalize_role_token(alias)
                if key and key not in _ALIAS_INDEX:
                    _ALIAS_INDEX[key] = rec
            canon_key = normalize_role_token(rec.canonical_title)
            if canon_key:
                _ALIAS_INDEX.setdefault(canon_key, rec)


def load_taxonomy_from_json(path: Path | None = None) -> None:
    p = path or Path(get_settings().taxonomy_json_path or _default_json_path())
    if not p.is_file():
        log.warning("taxonomy json not found: %s", p)
        return
    raw = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        _parse_taxonomy_payload(raw)
        log.info("taxonomy loaded from json track_count=%s level_count=%s", len(_TAXONOMY.get("tracks") or []), len(_LEVEL_BY_ID))


async def load_taxonomy_from_postgres(conn: Any) -> bool:
    """Load taxonomy from role_* tables if populated. Returns True if loaded."""
    try:
        track_rows = await conn.fetch(
            "SELECT track_id, display_name, industry, function FROM role_tracks"
        )
        if not track_rows:
            return False
        level_rows = await conn.fetch(
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            """
        )
        alias_rows = await conn.fetch(
            "SELECT level_id, alias FROM role_aliases"
        )
        aliases_by_level: Dict[str, List[str]] = {}
        for ar in alias_rows:
            lid = str(ar["level_id"])
            aliases_by_level.setdefault(lid, []).append(str(ar["alias"]))
        tracks_payload: List[dict[str, Any]] = []
        levels_by_track: Dict[str, List[dict[str, Any]]] = {}
        track_meta: Dict[str, TrackRecord] = {}
        for tr in track_rows:
            tid = str(tr["track_id"])
            track_meta[tid] = TrackRecord(
                track_id=tid,
                display_name=str(tr["display_name"]),
                industry=str(tr["industry"] or ""),
                function=str(tr["function"] or ""),
            )
            levels_by_track[tid] = []
        for lr in level_rows:
            lid = str(lr["level_id"])
            tid = str(lr["track_id"])
            canon = str(lr["canonical_title"])
            al = [canon, *aliases_by_level.get(lid, [])]
            levels_by_track.setdefault(tid, []).append(
                {
                    "level_id": lid,
                    "ordinal": int(lr["ordinal"]),
                    "canonical_title": canon,
                    "aliases": list(dict.fromkeys(al)),
                }
            )
        for tid, meta in track_meta.items():
            tracks_payload.append(
                {
                    "track_id": tid,
                    "display_name": meta.display_name,
                    "industry": meta.industry,
                    "function": meta.function,
                    "levels": sorted(levels_by_track.get(tid, []), key=lambda x: x["ordinal"]),
                }
            )
        _parse_taxonomy_payload({"version": "postgres", "tracks": tracks_payload})
        log.info("taxonomy loaded from postgres level_count=%s", len(_LEVEL_BY_ID))
        return True
    except Exception:
        log.exception("taxonomy postgres load failed")
        return False


async def load_taxonomy(conn: Any | None = None) -> None:
    """Prefer Postgres when populated; else JSON file."""
    settings = get_settings()
    if settings.taxonomy_source.lower() == "json":
        load_taxonomy_from_json()
        return
    if conn is not None:
        loaded = await load_taxonomy_from_postgres(conn)
        if loaded:
            return
    load_taxonomy_from_json()


def reload_taxonomy() -> None:
    load_taxonomy_from_json()


def get_taxonomy() -> Dict[str, Any]:
    if _TAXONOMY is None:
        load_taxonomy_from_json()
    return _TAXONOMY or {}


def lookup_level(text: str) -> LevelRecord | None:
    if not _ALIAS_INDEX:
        load_taxonomy_from_json()
    key = normalize_role_token(text)
    if not key:
        return None
    hit = _ALIAS_INDEX.get(key)
    from ...observability import emit_json

    if hit is None:
        emit_json(
            log,
            logging.DEBUG,
            "taxonomy.lookup",
            hit=False,
            token_len=len(key),
        )
    else:
        emit_json(
            log,
            logging.DEBUG,
            "taxonomy.lookup",
            hit=True,
            level_id=hit.level_id,
            track_id=hit.track_id,
            token_len=len(key),
        )
    return hit


def get_level_by_id(level_id: str | None) -> LevelRecord | None:
    if not level_id:
        return None
    if not _LEVEL_BY_ID:
        load_taxonomy_from_json()
    return _LEVEL_BY_ID.get(level_id)


def resolve_profile_roles(current: str, target: str) -> ResolvedRoles:
    return ResolvedRoles(start=lookup_level(current), target=lookup_level(target))


def expand_aliases_for_levels(level_ids: List[str]) -> Tuple[List[str], List[str]]:
    """Return (fts_tokens, ilike_patterns) for resolved level ids."""
    if not _LEVEL_BY_ID:
        load_taxonomy_from_json()
    fts_tokens: List[str] = []
    patterns: List[str] = []
    seen_pat: set[str] = set()
    for lid in level_ids:
        rec = _LEVEL_BY_ID.get(lid)
        if rec is None:
            continue
        fts_tokens.append(rec.canonical_title)
        for alias in rec.aliases:
            fts_tokens.append(alias)
            pat = f"%{alias}%"
            if pat not in seen_pat:
                seen_pat.add(pat)
                patterns.append(pat)
    return fts_tokens, patterns


def expand_aliases_for_text(text: str) -> Tuple[List[str], List[str]]:
    """Expand query text by matching any embedded role alias via token scan."""
    if not text.strip():
        return [], []
    if not _ALIAS_INDEX:
        load_taxonomy_from_json()
    matched_ids: List[str] = []
    seen: set[str] = set()
    lower = text.lower()
    # Longest-alias-first substring match on normalized query
    for key, rec in sorted(_ALIAS_INDEX.items(), key=lambda kv: -len(kv[0])):
        if len(key) < 3:
            continue
        if key in normalize_role_token(lower) and rec.level_id not in seen:
            seen.add(rec.level_id)
            matched_ids.append(rec.level_id)
    # Also try whole-string lookup
    whole = lookup_level(text.strip())
    if whole and whole.level_id not in seen:
        matched_ids.append(whole.level_id)
    return expand_aliases_for_levels(matched_ids)


def aliases_for_level(level: LevelRecord | None) -> List[str]:
    if level is None:
        return []
    return list(dict.fromkeys([level.canonical_title, *level.aliases]))
