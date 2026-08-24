"""Skill-based role resolution — disambiguate titles using profile skills and YoE."""

from __future__ import annotations

import logging
from typing import Iterable, List, Literal, Mapping, Sequence, Tuple

from ...config import get_settings
from ..skills.loader import resolve_profile_skill_keys
from .loader import get_level_by_id, lookup_level
from .role_level_skills_loader import (
    LevelSkillExpectation,
    get_level_skill_expectations,
    load_role_level_skills_from_json,
)
from .types import LevelRecord, ResolvedLevel, ResolvedRoles

log = logging.getLogger("app.taxonomy.role_resolution")

RoleResolutionConfidence = Literal["high", "medium", "low"]
RoleResolutionMethod = Literal[
    "alias_exact",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
    "unresolved",
]

_SKILL_MIN_SCORE_DEFAULT = 35.0
_SKILL_DISAMBIGUATE_DELTA = 15.0
_CORE_WEIGHT = 2.0
_NICE_WEIGHT = 1.0
_YOE_BONUS_MAX = 12.0


def _yoe_ordinal_hint(years_experience: int | None) -> int | None:
    if years_experience is None or years_experience < 0:
        return None
    if years_experience <= 2:
        return 1
    if years_experience <= 5:
        return 2
    if years_experience <= 9:
        return 3
    if years_experience <= 14:
        return 4
    return 5


def _yoe_bonus(level: LevelRecord, years_experience: int | None) -> float:
    hint = _yoe_ordinal_hint(years_experience)
    if hint is None:
        return 0.0
    delta = abs(level.ordinal - hint)
    if delta == 0:
        return _YOE_BONUS_MAX
    if delta == 1:
        return _YOE_BONUS_MAX * 0.5
    if delta == 2:
        return _YOE_BONUS_MAX * 0.25
    return 0.0


def _infer_track_id(
    title: str,
    *,
    industry: str | None = None,
    professional_function: str | None = None,
) -> str | None:
    """Heuristic track hint from title and profile context."""
    alias_level = lookup_level(title)
    if alias_level is not None:
        return alias_level.track_id
    norm = " ".join((title or "").lower().split())
    fn = (professional_function or "").lower()
    ind = (industry or "").lower()
    if "product" in fn or "pm" in norm.split():
        if "program" in norm:
            return "program_management"
        return "product_management"
    if "manager" in norm or norm in ("em", "engineering manager"):
        return "engineering_management"
    if "data" in fn or "analyst" in norm:
        return "analytics_ic"
    if "engineer" in norm or "developer" in norm or "sde" in norm:
        return "product_ic_eng"
    if "product" in ind:
        return "product_management"
    return None


def _score_level_skills(
    profile_keys: frozenset[str],
    expectations: Tuple[LevelSkillExpectation, ...],
    *,
    level: LevelRecord,
    years_experience: int | None,
    skill_proficiency: Mapping[str, int] | None = None,
) -> float:
    if not expectations:
        return 0.0
    total_weight = 0.0
    matched_weight = 0.0
    prof_map = skill_proficiency or {}
    for exp in expectations:
        w = _CORE_WEIGHT if exp.importance == "core" else _NICE_WEIGHT
        total_weight += w
        if exp.skill_key not in profile_keys:
            continue
        actual = prof_map.get(exp.skill_key, 2)
        required = max(0, min(3, exp.min_proficiency))
        if actual >= required:
            matched_weight += w
        elif actual > 0:
            matched_weight += w * 0.5
    if total_weight <= 0:
        return 0.0
    base = (matched_weight / total_weight) * 100.0
    return min(100.0, base + _yoe_bonus(level, years_experience))


def _rank_levels_by_skills(
    profile_keys: frozenset[str],
    *,
    years_experience: int | None,
    track_id: str | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
) -> List[Tuple[LevelRecord, float]]:
    from .loader import get_taxonomy

    if not profile_keys:
        return []

    load_role_level_skills_from_json()
    raw = get_taxonomy()
    ranked: List[Tuple[LevelRecord, float]] = []
    for tr in raw.get("tracks") or []:
        if not isinstance(tr, dict):
            continue
        tid = str(tr.get("track_id") or "")
        if track_id and tid != track_id:
            continue
        for lv in tr.get("levels") or []:
            if not isinstance(lv, dict):
                continue
            level_id = str(lv.get("level_id") or "")
            level = get_level_by_id(level_id)
            if level is None:
                continue
            expectations = get_level_skill_expectations(level_id)
            if not expectations:
                continue
            score = _score_level_skills(
                profile_keys,
                expectations,
                level=level,
                years_experience=years_experience,
                skill_proficiency=skill_proficiency,
            )
            if score > 0:
                ranked.append((level, score))
    ranked.sort(key=lambda pair: (-pair[1], -pair[0].ordinal))
    return ranked


def _confidence_from_score(
    score: float,
    *,
    method: RoleResolutionMethod,
) -> RoleResolutionConfidence:
    if method == "alias_exact":
        return "high"
    if score >= 55.0:
        return "high"
    if score >= 40.0:
        return "medium"
    return "low"


def resolve_role_with_skills(
    title: str,
    skill_keys: Sequence[str] | Iterable[str],
    *,
    years_experience: int | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
    industry: str | None = None,
    professional_function: str | None = None,
) -> ResolvedLevel | None:
    """Resolve a free-text role title to a taxonomy level using skills and optional YoE.

    Unknown titles that do not alias and do not hint a known track stay unresolved.
    """
    settings = get_settings()
    skill_min_score = float(settings.role_resolution_skill_min_score or _SKILL_MIN_SCORE_DEFAULT)
    track_hint = _infer_track_id(
        title,
        industry=industry,
        professional_function=professional_function,
    )
    if not settings.role_resolution_use_skills:
        level = lookup_level(title)
        if level is None:
            return None
        return ResolvedLevel(
            level=level,
            confidence="high",
            method="alias_exact",
            score=100.0,
        )

    profile_keys = frozenset(resolve_profile_skill_keys(tuple(skill_keys)))
    alias_level = lookup_level(title)

    alias_score = 0.0
    if alias_level is not None:
        expectations = get_level_skill_expectations(alias_level.level_id)
        alias_score = _score_level_skills(
            profile_keys,
            expectations,
            level=alias_level,
            years_experience=years_experience,
            skill_proficiency=skill_proficiency,
        )

    rank_track = alias_level.track_id if alias_level else track_hint
    ranked = _rank_levels_by_skills(
        profile_keys,
        years_experience=years_experience,
        track_id=rank_track,
        skill_proficiency=skill_proficiency,
    )
    best_skill_level: LevelRecord | None = None
    best_skill_score = 0.0
    if ranked:
        best_skill_level, best_skill_score = ranked[0]

    if alias_level is not None and not profile_keys:
        resolved = ResolvedLevel(
            level=alias_level,
            confidence="high",
            method="alias_exact",
            score=100.0,
        )
        _emit_resolved(title, resolved)
        return resolved

    if alias_level is not None and profile_keys:
        if (
            best_skill_level is not None
            and best_skill_level.level_id != alias_level.level_id
            and best_skill_score >= skill_min_score
            and best_skill_score >= alias_score + _SKILL_DISAMBIGUATE_DELTA
        ):
            resolved = ResolvedLevel(
                level=best_skill_level,
                confidence=_confidence_from_score(best_skill_score, method="skill_overlap"),
                method="skill_overlap",
                score=best_skill_score,
            )
            _emit_resolved(title, resolved)
            return resolved

        method: RoleResolutionMethod = "alias_plus_skill" if profile_keys else "alias_exact"
        conf = "high" if alias_score >= 50.0 or not profile_keys else "medium"
        resolved = ResolvedLevel(
            level=alias_level,
            confidence=conf,  # type: ignore[assignment]
            method=method,
            score=max(alias_score, 100.0 if method == "alias_exact" else alias_score),
        )
        _emit_resolved(title, resolved)
        return resolved

    if (
        track_hint is not None
        and profile_keys
        and best_skill_level is not None
        and best_skill_score >= skill_min_score
    ):
        # Skills may pick a level only when the title itself points at a known
        # track (e.g. "Senior Engineer"). Unknown titles (CFO, CEO) stay
        # unresolved so generation and reality-check use the raw goal.
        resolved = ResolvedLevel(
            level=best_skill_level,
            confidence=_confidence_from_score(best_skill_score, method="skill_overlap"),
            method="skill_overlap",
            score=best_skill_score,
        )
        _emit_resolved(title, resolved)
        return resolved

    if alias_level is not None:
        resolved = ResolvedLevel(
            level=alias_level,
            confidence="medium",
            method="alias_exact",
            score=alias_score if profile_keys else 100.0,
        )
        _emit_resolved(title, resolved)
        return resolved

    log.debug(
        "taxonomy.role_resolution title=%s hit=false profile_skill_count=%s",
        title.strip()[:80],
        len(profile_keys),
    )
    return None


def _emit_resolved(title: str, resolved: ResolvedLevel) -> None:
    log.debug(
        "taxonomy.role_resolution title=%s hit=true level_id=%s track_id=%s "
        "confidence=%s method=%s score=%s",
        title.strip()[:80],
        resolved.level.level_id,
        resolved.level.track_id,
        resolved.confidence,
        resolved.method,
        round(resolved.score, 1),
    )


def resolve_profile_roles(
    current: str,
    target: str,
    *,
    skill_keys: Sequence[str] | Iterable[str] = (),
    years_experience: int | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
    industry: str | None = None,
    professional_function: str | None = None,
) -> ResolvedRoles:
    """Resolve start/target levels; skills disambiguate when titles are ambiguous."""
    start_res = resolve_role_with_skills(
        current,
        skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
    )
    target_res = resolve_role_with_skills(
        target,
        skill_keys,
        years_experience=None,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
    )
    return ResolvedRoles(
        start=start_res.level if start_res else None,
        target=target_res.level if target_res else None,
        start_resolution=start_res,
        target_resolution=target_res,
    )
