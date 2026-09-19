"""Load expected skills per role level for skill-based role resolution."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, FrozenSet, Iterable, List, Literal, Mapping, Optional, Tuple

from ...config import get_settings

log = logging.getLogger("app.taxonomy.role_level_skills")

SkillImportance = Literal["core", "nice_to_have"]

_LEVEL_SKILLS: Dict[str, Tuple["LevelSkillExpectation", ...]] = {}


@dataclass(frozen=True)
class LevelSkillExpectation:
    skill_key: str
    importance: SkillImportance = "core"
    min_proficiency: int = 1


CORE_WEIGHT = 2.0
NICE_WEIGHT = 1.0

# Proficiency assumed for a skill the profile CLAIMS but carries no assessed
# BARS value for (0–3 scale).
#
# Both readers of that field must use this one value. They did not: the scoring
# leg below defaulted to 2 and ``skill_readiness._proficiency_map`` defaulted to
# 0 for the same input, so the same profile read as "working proficiency" in one
# module and "none" in the other.
#
# 1, not 2 or 0. At 2 every expectation with ``min_proficiency<=2`` is satisfied
# for free and only ``min_proficiency=3`` rows can ever discriminate, so the
# apparent signal comes from the threshold rather than from the person -- a
# seniority tax, not a measurement. At 0 a skill the person explicitly claims
# earns nothing. 1 is the honest middle: some credit (half, via the under-
# threshold branch), not assumed working proficiency.
#
# ``skill_readiness`` imports this name; keep it that way rather than repeating
# the literal, or the two conventions will drift apart again.
UNSTATED_PROFICIENCY_DEFAULT = 1


def unassessed_proficiency_baseline(
    current_level_expectations: Tuple["LevelSkillExpectation", ...] | None,
) -> Dict[str, int]:
    """Per-skill proficiency to assume for a CLAIMED but unassessed skill.

    A holder of a role is expected to meet that role's ``min_proficiency`` for
    every skill the role lists, so once the Riser's CURRENT level is resolved it
    is better evidence about their unassessed skills than a flat constant is.

    Every value is floored at ``UNSTATED_PROFICIENCY_DEFAULT``: a skill the
    current role does not list is NOT dropped, it falls back to the floor. That
    is deliberate — a skill the Riser holds that their current role does not
    require is often the most load-bearing signal in a pivot (a data analyst who
    has already done cashflow analysis), and excluding it would erase exactly
    the evidence that makes the pivot plausible.
    """
    out: Dict[str, int] = {}
    for exp in current_level_expectations or ():
        prof = max(0, min(3, int(exp.min_proficiency)))
        out[exp.skill_key] = max(UNSTATED_PROFICIENCY_DEFAULT, prof)
    return out


def score_expectation_coverage(
    profile_keys: Iterable[str],
    expectations: Tuple["LevelSkillExpectation", ...],
    *,
    skill_proficiency: Mapping[str, int] | None = None,
    current_level_expectations: Tuple["LevelSkillExpectation", ...] | None = None,
) -> Optional[float]:
    """Weighted, proficiency-aware coverage of ``expectations`` by ``profile_keys``.

    Returns 0–100, or ``None`` when there is nothing to score (no expectations,
    or every expectation carries zero weight). Core expectations count double a
    nice-to-have; a profile key present but under the required BARS proficiency
    counts half.

    The ROLE side of the comparison (``min_proficiency``) is never defaulted —
    it is real data. The only invention is on the PERSON's side, for a skill
    they claim but carry no assessed BARS value for. ``current_level_expectations``
    supplies the Riser's resolved CURRENT level so that invention can be an
    inference instead of a constant (see ``unassessed_proficiency_baseline``).
    Omit it and every unassessed claimed key reads as the flat
    ``UNSTATED_PROFICIENCY_DEFAULT`` (1), which is what role resolution must do
    — see ``role_resolution._score_level_skills``.

    This is the single implementation behind both ``role_resolution._score_level_skills``
    (which adds a YoE bonus on top) and the trajectory dual-fit readiness leg, so the
    two can never drift apart on anything but that one deliberate difference.
    """
    if not expectations:
        return None
    keys = profile_keys if isinstance(profile_keys, (set, frozenset)) else set(profile_keys)
    prof_map = skill_proficiency or {}
    baseline = unassessed_proficiency_baseline(current_level_expectations)
    total_weight = 0.0
    matched_weight = 0.0
    for exp in expectations:
        w = CORE_WEIGHT if exp.importance == "core" else NICE_WEIGHT
        total_weight += w
        if exp.skill_key not in keys:
            continue
        actual = prof_map.get(
            exp.skill_key,
            baseline.get(exp.skill_key, UNSTATED_PROFICIENCY_DEFAULT),
        )
        required = max(0, min(3, exp.min_proficiency))
        if actual >= required:
            matched_weight += w
        elif actual > 0:
            matched_weight += w * 0.5
    if total_weight <= 0:
        return None
    return (matched_weight / total_weight) * 100.0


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
