"""Load role taxonomy from JSON file and/or Postgres; exact alias lookup (v1)."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ...config import get_settings
from .types import LevelRecord, ResolvedLevel, ResolvedRoles, TrackRecord

log = logging.getLogger("app.taxonomy")

_TAXONOMY: Dict[str, Any] | None = None
_ALIAS_INDEX: Dict[str, LevelRecord] = {}
_LEVEL_BY_ID: Dict[str, LevelRecord] = {}
# Suffix-stripped alias base -> every level that declares it. Unlike
# _ALIAS_INDEX this is many-valued on purpose: the fuzzy tier needs to see that
# a base title is claimed by more than one track so it can refuse to guess.
_ALIAS_BASE_INDEX: Dict[str, List[LevelRecord]] = {}


def _default_json_path() -> Path:
    return Path(__file__).resolve().parents[3] / "taxonomy" / "v1" / "taxonomy.json"


def normalize_role_token(value: str) -> str:
    """Lowercase, collapse whitespace, strip non-alphanumeric for alias keys."""
    s = (value or "").lower().strip()
    s = re.sub(r"[^a-z0-9]+", "", s)
    return s


def _parse_taxonomy_payload(raw: dict[str, Any]) -> None:
    """Build every index from one payload shape, whatever the source.

    Both the JSON and the Postgres load paths funnel through here, so this is
    the single place that decides index contents *and* their order. Tracks and
    levels are sorted before indexing: the Postgres query returns rows in
    whatever order the planner picks, and a first-write-wins index whose order
    varies would resolve a colliding alias differently on dev than in CI.

    Canonical titles are claimed in a first pass so a level always owns the key
    spelled like its own canonical title, even when another level lists that
    spelling as an alias.
    """
    global _TAXONOMY, _ALIAS_INDEX, _LEVEL_BY_ID, _ALIAS_BASE_INDEX
    from .title_normalizer import normalize_title, strip_seniority

    _ALIAS_INDEX = {}
    _LEVEL_BY_ID = {}
    _ALIAS_BASE_INDEX = {}

    tracks_sorted: List[dict[str, Any]] = sorted(
        (tr for tr in (raw.get("tracks") or []) if isinstance(tr, dict)),
        key=lambda tr: str(tr.get("track_id") or ""),
    )
    records: List[LevelRecord] = []
    for tr in tracks_sorted:
        track = TrackRecord(
            track_id=str(tr.get("track_id") or ""),
            display_name=str(tr.get("display_name") or ""),
            industry=str(tr.get("industry") or ""),
            function=str(tr.get("function") or ""),
            is_synthetic=bool(tr.get("is_synthetic")),
            ladder_kind=str(tr.get("ladder_kind") or "ic"),
        )
        if not track.track_id:
            continue
        levels_sorted = sorted(
            (lv for lv in (tr.get("levels") or []) if isinstance(lv, dict)),
            key=lambda lv: (int(lv.get("ordinal") or 0), str(lv.get("level_id") or "")),
        )
        tr["levels"] = levels_sorted
        for lv in levels_sorted:
            level_id = str(lv.get("level_id") or "")
            if not level_id:
                continue
            aliases_raw = [str(lv.get("canonical_title") or "")]
            aliases_raw.extend(str(a) for a in (lv.get("aliases") or []) if a)
            aliases = tuple(dict.fromkeys(a.strip() for a in aliases_raw if a.strip()))
            ordinal = int(lv.get("ordinal") or 0)
            # A level inherits its track's flag: a synthetic track has no
            # curated levels, and the writer sets both.
            is_synth = bool(lv.get("is_synthetic")) or track.is_synthetic
            raw_rank = lv.get("seniority_rank")
            if raw_rank is not None:
                seniority_rank: int | None = int(raw_rank)
            else:
                # Unknown, for curated and synthetic alike. NEVER `ordinal`.
                #
                # This used to fall back to `ordinal` for curated levels, on the
                # belief that "for curated ladders ordinal already IS seniority"
                # -- mirroring the arm of migration 014 that has since been
                # deleted for the same reason. `ordinal` is per-track and
                # restarts at 1 in every track, so that default made an
                # Engineering Manager read as senior as a fresh graduate in the
                # JSON fallback path, exactly as it did in Postgres.
                #
                # Every curated level in the shipped taxonomy/v1/taxonomy.json
                # now carries an explicit seniority_rank, so nothing real
                # degrades. A fixture that omits the field honestly reads as
                # unknown seniority, which is what LevelRecord.seniority_rank
                # documents and what classify_movement already handles.
                seniority_rank = None
            rec = LevelRecord(
                level_id=level_id,
                track_id=track.track_id,
                ordinal=ordinal,
                canonical_title=str(lv.get("canonical_title") or ""),
                aliases=aliases,
                track=track,
                is_synthetic=is_synth,
                seniority_rank=seniority_rank,
            )
            _LEVEL_BY_ID[level_id] = rec
            records.append(rec)

    raw["tracks"] = tracks_sorted
    _TAXONOMY = raw

    # Pass 1 - canonical titles claim their own key.
    for rec in records:
        canon_key = normalize_role_token(rec.canonical_title)
        if not canon_key:
            continue
        owner = _ALIAS_INDEX.get(canon_key)
        if owner is None:
            _ALIAS_INDEX[canon_key] = rec
        elif owner.level_id != rec.level_id:
            log.warning(
                "taxonomy duplicate canonical title key=%s kept=%s ignored=%s",
                canon_key,
                owner.level_id,
                rec.level_id,
            )

    # Pass 2 - aliases fill the gaps. A clash with another level is a defect in
    # the taxonomy, so name both sides instead of silently picking one.
    for rec in records:
        for alias in rec.aliases:
            key = normalize_role_token(alias)
            if not key:
                continue
            owner = _ALIAS_INDEX.get(key)
            if owner is None:
                _ALIAS_INDEX[key] = rec
            elif owner.level_id != rec.level_id:
                log.warning(
                    "taxonomy duplicate alias key=%s kept=%s ignored=%s",
                    key,
                    owner.level_id,
                    rec.level_id,
                )

    # Base index: suffix stripped, many-valued, deterministic order.
    #
    # Synthetic levels are deliberately absent. This index is the fuzzy tier's
    # candidate pool, and a synthetic level must never win a resolution for a
    # title it was not synthesized from -- an LLM guess about "Legal Operations
    # Associate" has no business being the nearest match for a curated user's
    # "Legal Counsel". Excluding them here is one of the two filters the whole
    # design rests on (the other is _rank_levels_by_skills); both are pinned by
    # tests/test_role_synthesis_isolation.py. Exact-alias reuse is unaffected,
    # because that reads _ALIAS_INDEX, which still contains them.
    for rec in records:
        if rec.is_synthetic:
            continue
        for alias in rec.aliases:
            base, _ordinal = strip_seniority(alias)
            base = normalize_title(base)
            if not base:
                continue
            bucket = _ALIAS_BASE_INDEX.setdefault(base, [])
            if rec not in bucket:
                bucket.append(rec)


def load_taxonomy_from_json(path: Path | None = None) -> None:
    p = path or Path(get_settings().taxonomy_json_path or _default_json_path())
    if not p.is_file():
        log.warning("taxonomy json not found: %s", p)
        return
    raw = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        _parse_taxonomy_payload(raw)
        log.info("taxonomy loaded from json track_count=%s level_count=%s", len(_TAXONOMY.get("tracks") or []), len(_LEVEL_BY_ID))


def _json_version() -> str:
    """Version declared by the taxonomy file baked into this image."""
    p = Path(get_settings().taxonomy_json_path or _default_json_path())
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
        return str(raw.get("version") or "unknown")
    except Exception:
        return "unknown"


async def _read_taxonomy_version(conn: Any) -> str | None:
    """Revision the database was seeded from, if it has been recorded.

    A mismatch against the image's own taxonomy file means the container is
    resolving titles against a different revision than the one it ships, which
    is worth a warning: it is the shape of "works in CI, wrong on dev".
    """
    try:
        value = await conn.fetchval(
            "SELECT value FROM role_taxonomy_meta WHERE key = 'version'"
        )
    except Exception:
        # Pre-010 database: no meta table. Not fatal, just unattributed.
        return None
    if value is None:
        return None
    db_version = str(value)
    file_version = _json_version()
    if file_version != "unknown" and db_version != file_version:
        log.warning(
            "taxonomy version mismatch db=%s image=%s (reseed needed?)",
            db_version,
            file_version,
        )
    return db_version


def _is_undefined_column(exc: BaseException) -> bool:
    """True only for "that column does not exist", never for a transient failure.

    This distinction is load-bearing, not defensive tidiness. If any error were
    allowed to trigger the narrow fallback, a momentary blip on the widened
    select would load the taxonomy from Postgres *with* its synthetic rows but
    with every ``is_synthetic`` reading False -- which silently removes both
    contamination filters and lets LLM guesses into the fuzzy and ranking pools
    for users who resolve correctly today. Re-raising instead means
    ``load_taxonomy_from_postgres`` returns False and the JSON file is used, and
    the JSON file contains no synthetic rows at all. Failing to the safe state.
    """
    if type(exc).__name__ == "UndefinedColumnError":
        return True
    message = str(exc).lower()
    return "is_synthetic" in message and (
        "does not exist" in message or "undefined column" in message
    )


async def _fetch_first_supported(conn: Any, *queries: str) -> List[Any]:
    """Run the widened select, degrading to the narrow one only on a missing column.

    ``is_synthetic`` arrives with 011_synthetic_role_levels.sql. An image that
    carries this code can boot against a database that has not been migrated
    yet, and that must load its taxonomy normally rather than take the service
    down over a column it does not need -- so in that one case the widened
    select degrades and every record reads ``is_synthetic=False``, which is
    correct there because no synthetic row can exist yet.

    Any other error propagates. See ``_is_undefined_column`` for why that
    matters.

    Called at startup on a pool connection outside any transaction, so a failed
    first attempt does not poison the second.
    """
    for index, query in enumerate(queries):
        is_last = index == len(queries) - 1
        try:
            return list(await conn.fetch(query))
        except Exception as exc:  # noqa: BLE001 - inspected, not swallowed
            if is_last or not _is_undefined_column(exc):
                raise
            log.info("taxonomy select degraded: %s", type(exc).__name__)
    return []


def _row_flag(row: Any, key: str) -> bool:
    """Read an optional boolean column that the narrow select does not return."""
    try:
        return bool(row[key])
    except (KeyError, IndexError, TypeError):
        return False


async def load_taxonomy_from_postgres(conn: Any) -> bool:
    """Load taxonomy from role_* tables if populated. Returns True if loaded."""
    try:
        track_rows = await _fetch_first_supported(
            conn,
            "SELECT track_id, display_name, industry, function, is_synthetic, ladder_kind FROM role_tracks",
            "SELECT track_id, display_name, industry, function, is_synthetic FROM role_tracks",
            "SELECT track_id, display_name, industry, function FROM role_tracks",
        )
        if not track_rows:
            return False
        level_rows = await _fetch_first_supported(
            conn,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   l.is_synthetic, l.seniority_rank,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   l.is_synthetic,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
        )
        alias_rows = await conn.fetch(
            "SELECT level_id, alias FROM role_aliases ORDER BY level_id, alias"
        )
        db_version = await _read_taxonomy_version(conn)
        aliases_by_level: Dict[str, List[str]] = {}
        for ar in alias_rows:
            lid = str(ar["level_id"])
            aliases_by_level.setdefault(lid, []).append(str(ar["alias"]))
        tracks_payload: List[dict[str, Any]] = []
        levels_by_track: Dict[str, List[dict[str, Any]]] = {}
        track_meta: Dict[str, TrackRecord] = {}
        for tr in track_rows:
            tid = str(tr["track_id"])
            # set(...) first: asyncpg.Record.keys() is a single-pass iterator,
            # so `"x" in tr.keys()` is correct only while there is exactly one
            # membership test per Record. Materializing removes that trap
            # before the next optional column is added -- same hardening as
            # trajectory_retrieval.py.
            track_keys = set(tr.keys())
            track_meta[tid] = TrackRecord(
                track_id=tid,
                display_name=str(tr["display_name"]),
                industry=str(tr["industry"] or ""),
                function=str(tr["function"] or ""),
                is_synthetic=_row_flag(tr, "is_synthetic"),
                ladder_kind=(
                    str(tr["ladder_kind"])
                    if "ladder_kind" in track_keys and tr["ladder_kind"]
                    else "ic"
                ),
            )
            levels_by_track[tid] = []
        for lr in level_rows:
            lid = str(lr["level_id"])
            tid = str(lr["track_id"])
            canon = str(lr["canonical_title"])
            level_keys = set(lr.keys())  # see track_keys above
            al = [canon, *aliases_by_level.get(lid, [])]
            levels_by_track.setdefault(tid, []).append(
                {
                    "level_id": lid,
                    "ordinal": int(lr["ordinal"]),
                    "canonical_title": canon,
                    "aliases": list(dict.fromkeys(al)),
                    "is_synthetic": _row_flag(lr, "is_synthetic"),
                    "seniority_rank": (
                        lr["seniority_rank"] if "seniority_rank" in level_keys else None
                    ),
                }
            )
        for tid, meta in track_meta.items():
            tracks_payload.append(
                {
                    "track_id": tid,
                    "display_name": meta.display_name,
                    "industry": meta.industry,
                    "function": meta.function,
                    "is_synthetic": meta.is_synthetic,
                    "ladder_kind": meta.ladder_kind,
                    "levels": sorted(levels_by_track.get(tid, []), key=lambda x: x["ordinal"]),
                }
            )
        _parse_taxonomy_payload(
            {
                "version": db_version or _json_version(),
                "source": "postgres",
                "tracks": tracks_payload,
            }
        )
        log.info(
            "taxonomy loaded from postgres level_count=%s version=%s",
            len(_LEVEL_BY_ID),
            db_version or _json_version(),
        )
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


def invalidate_taxonomy_cache() -> None:
    """Drop every cached index so the next lookup reloads from source.

    The indexes are module globals populated once at startup, so a row written
    to ``role_aliases`` is invisible until this is called or the process
    restarts. Anything that writes taxonomy rows must call this in the same
    request, or the write looks applied while changing nothing.
    """
    global _TAXONOMY, _ALIAS_INDEX, _LEVEL_BY_ID, _ALIAS_BASE_INDEX
    _TAXONOMY = None
    _ALIAS_INDEX = {}
    _LEVEL_BY_ID = {}
    _ALIAS_BASE_INDEX = {}


def get_alias_base_index() -> Dict[str, List[LevelRecord]]:
    """Suffix-stripped alias base -> every level that declares it."""
    if not _ALIAS_BASE_INDEX:
        load_taxonomy_from_json()
    return _ALIAS_BASE_INDEX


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


from .role_resolution import resolve_profile_roles, resolve_role_with_skills  # noqa: E402
