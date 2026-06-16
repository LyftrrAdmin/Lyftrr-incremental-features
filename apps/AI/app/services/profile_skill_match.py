"""Profile ↔ catalog skill key overlap for BFF dual-leg matching."""

from __future__ import annotations

from typing import Set


def profile_skill_overlap_score(
    profile_keys: Set[str],
    catalog_keys: Set[str],
) -> float | None:
    """Return 0–100 overlap ratio, or None when profile has no resolved keys."""
    if not profile_keys:
        return None
    if not catalog_keys:
        return 0.0
    matched = profile_keys & catalog_keys
    return len(matched) / len(profile_keys) * 100.0


def profile_skill_unmatched_count(
    profile_keys: Set[str],
    catalog_keys: Set[str],
) -> int:
    """Count profile keys absent from the catalog key set."""
    if not profile_keys:
        return 0
    return len(profile_keys - catalog_keys)
