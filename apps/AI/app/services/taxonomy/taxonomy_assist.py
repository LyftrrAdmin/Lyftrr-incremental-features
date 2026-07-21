"""Taxonomy assist — propose alias or level for editorial review (no auto-merge)."""

from __future__ import annotations

from typing import Iterable, List, Sequence

from .loader import get_level_by_id, lookup_level
from .role_resolution import resolve_role_with_skills


def _normalize_title(title: str) -> str:
    return " ".join((title or "").lower().split())


def propose_taxonomy_alias(
    title: str,
    *,
    skill_keys: Sequence[str] | Iterable[str] = (),
    years_experience: int | None = None,
    industry: str = "",
    near_match_level_ids: List[str] | None = None,
) -> dict:
    """Return a structured proposal for human editorial review."""
    cleaned = (title or "").strip()
    if not cleaned:
        return {
            "action": "none",
            "level_id": None,
            "alias": None,
            "track_id": None,
            "canonical_title": None,
            "aliases": [],
            "rationale": "Empty title",
        }

    resolved = resolve_role_with_skills(
        cleaned,
        skill_keys,
        years_experience=years_experience,
    )
    if resolved is not None and resolved.confidence != "low":
        return {
            "action": "none",
            "level_id": resolved.level.level_id,
            "alias": None,
            "track_id": resolved.level.track_id,
            "canonical_title": resolved.level.canonical_title,
            "aliases": [],
            "rationale": "Title already resolves with acceptable confidence",
        }

    alias_hit = lookup_level(cleaned)
    if alias_hit is not None:
        return {
            "action": "add_alias",
            "level_id": alias_hit.level_id,
            "alias": cleaned,
            "track_id": alias_hit.track_id,
            "canonical_title": alias_hit.canonical_title,
            "aliases": [cleaned],
            "rationale": "Partial alias match; suggest adding explicit alias",
        }

    near_ids = near_match_level_ids or []
    if near_ids:
        best = get_level_by_id(near_ids[0])
        if best is not None:
            return {
                "action": "add_alias",
                "level_id": best.level_id,
                "alias": cleaned,
                "track_id": best.track_id,
                "canonical_title": best.canonical_title,
                "aliases": [cleaned],
                "rationale": f"Nearest catalog level {best.level_id}",
            }

    norm = _normalize_title(cleaned)
    track_hint = "product_ic_eng"
    if industry and "product" in industry.lower():
        track_hint = "product_management"
    elif "manager" in norm or "em" == norm:
        track_hint = "engineering_management"

    return {
        "action": "propose_level",
        "level_id": None,
        "alias": cleaned,
        "track_id": track_hint,
        "canonical_title": cleaned,
        "aliases": [cleaned],
        "rationale": "No taxonomy match; propose new level for editorial review",
    }
