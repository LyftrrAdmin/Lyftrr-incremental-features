"""Fuzzy string scoring for trajectory fields (rapidfuzz — fuzzywuzzy-compatible API)."""

from __future__ import annotations

from typing import Any, List

from rapidfuzz import fuzz


def skill_strings_from_document(document: dict[str, Any]) -> List[str]:
    """Collect skill labels from ``start_role`` / ``target_role`` ``key_skills``."""
    out: List[str] = []
    for role_key in ("start_role", "target_role"):
        role = document.get(role_key)
        if not isinstance(role, dict):
            continue
        for item in role.get("key_skills") or []:
            if isinstance(item, dict):
                s = item.get("skill")
                if s:
                    out.append(str(s))
            elif isinstance(item, str) and item.strip():
                out.append(item.strip())
    return out


def trajectory_fuzzy_best_score(
    query: str,
    *,
    title: str | None,
    start_title: str | None,
    target_title: str | None,
    start_aliases: List[str] | None,
    target_aliases: List[str] | None,
    document: dict[str, Any],
) -> int:
    """
    Best WRatio score (0–100) across catalog title, start/target titles,
    ``start_aliases`` / ``target_aliases``, and nested ``key_skills`` strings.
    Short-circuits at a perfect match (100) to avoid scanning every skill.
    """
    q = (query or "").strip().lower()
    if not q:
        return 0

    best = 0

    def consider(hay: str | None) -> bool:
        """Return True if we can stop (perfect match)."""
        nonlocal best
        if not hay or not str(hay).strip():
            return False
        s = fuzz.WRatio(q, str(hay).strip().lower())
        if s > best:
            best = s
        return best >= 100

    # Cheaper fields first (titles + aliases), many skills last.
    if consider(title):
        return 100
    if consider(start_title):
        return 100
    if consider(target_title):
        return 100
    for a in list(start_aliases or []) + list(target_aliases or []):
        if consider(str(a)):
            return 100
    for sk in skill_strings_from_document(document):
        if consider(sk.lower()):
            return 100
    return best
