"""BFF retrieval confidence gate — when to discard catalog hits and LLM-generate."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import List, Protocol, Tuple

from ..schemas import TrajectorySearchItem
from ..config import Settings
from .taxonomy.loader import resolve_profile_roles


class ProfileLike(Protocol):
    current_role: str
    target_role: str
    skills: Tuple[str, ...]
    years_experience: int


class FallbackReason(str, Enum):
    EMPTY_RETRIEVAL = "empty_retrieval"
    LOW_RETRIEVAL_RANK = "low_retrieval_rank"
    LOW_PROFILE_FIT = "low_profile_fit"
    UNKNOWN_TARGET_ROLE = "unknown_target_role"
    #: The movement filter could not run and returned the candidate pool
    #: untouched. Deliberately not folded into UNKNOWN_TARGET_ROLE: that one
    #: means "we could not resolve what you asked for", this one means "we
    #: resolved it but never filtered against it" -- the start leg unresolved
    #: with the target resolved is the case it exists for.
    UNRESOLVED_MOVEMENT_PASSTHROUGH = "unresolved_movement_passthrough"


@dataclass(frozen=True)
class SufficiencyAssessment:
    sufficient: bool
    reason: FallbackReason | None
    top_retrieval_score: float
    top_profile_fit: float
    target_taxonomy_resolved: bool


def _coerce_rank_to_score(rank: float) -> float:
    r = float(rank or 0.0)
    if r > 100.0:
        return min(100.0, r / (r + 1.0) * 100.0)
    return max(0.0, min(100.0, r))


def collect_near_miss_titles(
    merged: List[Tuple[TrajectorySearchItem, float]],
    *,
    limit: int = 3,
) -> List[str]:
    """Titles from weak top hits for LLM differentiation in catalog fallback."""
    out: List[str] = []
    seen: set[str] = set()
    for item, _score in merged[:limit]:
        title = (item.title or "").strip()
        if not title:
            continue
        key = title.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(title)
    return out


def assess_bff_retrieval_sufficiency(
    profile: ProfileLike,
    merged: List[Tuple[TrajectorySearchItem, float]],
    settings: Settings,
    *,
    unfiltered_passthrough: bool = False,
) -> SufficiencyAssessment:
    """Return whether merged catalog hits are strong enough to serve without LLM fallback.

    ``unfiltered_passthrough`` comes from
    ``movement_classify.classify_catalog_by_movement``: True means no movement
    filter ran and ``merged`` is the raw pool. However strong its scores look,
    nothing checked that any of it answers the stated ask, so it is never
    sufficient.
    """
    years = profile.years_experience if getattr(profile, "years_experience", 0) > 0 else None
    skills = getattr(profile, "skills", ()) or ()
    roles = resolve_profile_roles(
        profile.current_role,
        profile.target_role,
        skill_keys=skills,
        years_experience=years,
    )
    target_resolved = roles.target is not None
    target_role_text = (profile.target_role or "").strip()

    top_retrieval = 0.0
    top_fit = 0.0
    if merged:
        top_item = merged[0][0]
        top_retrieval = _coerce_rank_to_score(float(top_item.rank or 0.0))
        top_fit = float(merged[0][1])

    if not merged:
        return SufficiencyAssessment(
            sufficient=False,
            reason=FallbackReason.EMPTY_RETRIEVAL,
            top_retrieval_score=0.0,
            top_profile_fit=0.0,
            target_taxonomy_resolved=target_resolved,
        )

    if (
        settings.trajectory_bff_fallback_on_unknown_target
        and target_role_text
        and roles.target is None
    ):
        return SufficiencyAssessment(
            sufficient=False,
            reason=FallbackReason.UNKNOWN_TARGET_ROLE,
            top_retrieval_score=top_retrieval,
            top_profile_fit=top_fit,
            target_taxonomy_resolved=False,
        )

    if unfiltered_passthrough:
        return SufficiencyAssessment(
            sufficient=False,
            reason=FallbackReason.UNRESOLVED_MOVEMENT_PASSTHROUGH,
            top_retrieval_score=top_retrieval,
            top_profile_fit=top_fit,
            target_taxonomy_resolved=target_resolved,
        )

    min_rank = float(settings.trajectory_bff_min_rank or 0.0)
    if min_rank > 0 and top_retrieval < min_rank:
        return SufficiencyAssessment(
            sufficient=False,
            reason=FallbackReason.LOW_RETRIEVAL_RANK,
            top_retrieval_score=top_retrieval,
            top_profile_fit=top_fit,
            target_taxonomy_resolved=target_resolved,
        )

    min_fit = float(settings.trajectory_bff_min_profile_fit or 0.0)
    if min_fit > 0 and top_fit < min_fit:
        return SufficiencyAssessment(
            sufficient=False,
            reason=FallbackReason.LOW_PROFILE_FIT,
            top_retrieval_score=top_retrieval,
            top_profile_fit=top_fit,
            target_taxonomy_resolved=target_resolved,
        )

    return SufficiencyAssessment(
        sufficient=True,
        reason=None,
        top_retrieval_score=top_retrieval,
        top_profile_fit=top_fit,
        target_taxonomy_resolved=target_resolved,
    )
