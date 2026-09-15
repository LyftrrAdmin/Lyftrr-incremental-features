"""Load expected skills per role level for skill-based role resolution."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, FrozenSet, List, Literal, Tuple

from ...config import get_settings

log = logging.getLogger("app.taxonomy.role_level_skills")

SkillImportance = Literal["core", "nice_to_have"]

_LEVEL_SKILLS: Dict[str, Tuple["LevelSkillExpectation", ...]] = {}


@dataclass(frozen=True)
class LevelSkillExpectation:
    skill_key: str
    importance: SkillImportance = "core"
    min_proficiency: int = 1


def _default_json_path() -> Path:
    return Path(__file__).resolve().parents[3] / "taxonomy" / "v1" / "role_level_skills.json"


def _parse_payload(raw: dict[str, Any]) -> None:
    global _LEVEL_SKILLS
    _LEVEL_SKILLS = {}
    levels = raw.get("levels") or {}
    if not isinstance(levels, dict):
        return
    for level_id, rows in levels.items():
        if not isinstance(rows, list):
            continue
        parsed: List[LevelSkillExpectation] = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            key = str(row.get("skill_key") or "").strip()
            if not key:
                continue
            imp = str(row.get("importance") or "core").strip().lower()
            if imp not in ("core", "nice_to_have"):
                imp = "core"
            min_prof = int(row.get("min_proficiency") or 1)
            parsed.append(
                LevelSkillExpectation(
                    skill_key=key,
                    importance=imp,  # type: ignore[arg-type]
                    min_proficiency=max(0, min(3, min_prof)),
                )
            )
        if parsed:
            _LEVEL_SKILLS[str(level_id)] = tuple(parsed)
    log.info("role_level_skills loaded count=%s", len(_LEVEL_SKILLS))


def load_role_level_skills_from_json(path: Path | None = None) -> None:
    p = path or Path(get_settings().role_level_skills_json_path or _default_json_path())
    if not p.is_file():
        log.warning("role_level_skills json not found: %s", p)
        return
    raw = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        _parse_payload(raw)


async def load_role_level_skills_from_postgres(conn: Any) -> bool:
    try:
        rows = await conn.fetch(
            """
            SELECT level_id, skill_key, importance, min_proficiency
            FROM role_level_skills
            ORDER BY level_id, skill_key
            """
        )
        if not rows:
            return False
        by_level: Dict[str, List[LevelSkillExpectation]] = {}
        for r in rows:
            lid = str(r["level_id"])
            imp = str(r["importance"] or "core").lower()
            if imp not in ("core", "nice_to_have"):
                imp = "core"
            by_level.setdefault(lid, []).append(
                LevelSkillExpectation(
                    skill_key=str(r["skill_key"]),
                    importance=imp,  # type: ignore[arg-type]
                    min_proficiency=int(r["min_proficiency"] or 1),
                )
            )
        global _LEVEL_SKILLS
        _LEVEL_SKILLS = {lid: tuple(items) for lid, items in by_level.items()}
        log.info("role_level_skills loaded from postgres count=%s", len(_LEVEL_SKILLS))
        return True
    except Exception:
        log.exception("role_level_skills postgres load failed")
        return False


async def load_role_level_skills(conn: Any | None = None) -> None:
    settings = get_settings()
    if settings.role_level_skills_source.lower() == "json":
        load_role_level_skills_from_json()
        return
    if conn is not None:
        loaded = await load_role_level_skills_from_postgres(conn)
        if loaded:
            return
    load_role_level_skills_from_json()


def reload_role_level_skills() -> None:
    """Reload from the configured source, not unconditionally from JSON.

    Reloading JSON here when ``role_level_skills_source=postgres`` throws away
    the rows the service actually resolves against, which is the same defect
    ``_rank_levels_by_skills`` used to have. Postgres needs a connection, which
    a synchronous caller does not have, so the cache is dropped instead and the
    next async load repopulates it; see ``invalidate_role_level_skills_cache``.
    """
    if get_settings().role_level_skills_source.lower() == "json":
        load_role_level_skills_from_json()
        return
    invalidate_role_level_skills_cache()


def invalidate_role_level_skills_cache() -> None:
    """Drop the cached expectations so the next read reloads from source.

    Mirrors ``loader.invalidate_taxonomy_cache``. Anything that writes
    ``role_level_skills`` rows must call this in the same request, or the write
    looks applied while changing nothing for the running process.
    """
    global _LEVEL_SKILLS
    _LEVEL_SKILLS = {}


def get_level_skill_expectations(level_id: str | None) -> Tuple[LevelSkillExpectation, ...]:
    if not level_id:
        return ()
    if not _LEVEL_SKILLS:
        load_role_level_skills_from_json()
    return _LEVEL_SKILLS.get(level_id, ())


def all_levels_with_skills() -> FrozenSet[str]:
    if not _LEVEL_SKILLS:
        load_role_level_skills_from_json()
    return frozenset(_LEVEL_SKILLS.keys())


def level_skill_keys(level_id: str) -> FrozenSet[str]:
    return frozenset(e.skill_key for e in get_level_skill_expectations(level_id))
