"""Profile resolution cache hash parity with Node."""

from __future__ import annotations

from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.profile_resolution_cache import compute_profile_input_hash


def test_input_hash_stable() -> None:
    load_taxonomy_from_json()
    h1 = compute_profile_input_hash(
        current_role="Senior Engineer",
        target_role="Staff Engineer",
        skill_keys=["python", "system_design"],
        years_experience=6,
        resolve_target=True,
        industry="Technology",
        professional_function="Engineering",
    )
    h2 = compute_profile_input_hash(
        current_role="Senior Engineer",
        target_role="Staff Engineer",
        skill_keys=["system_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Technology",
        professional_function="Engineering",
    )
    assert h1 == h2
    assert len(h1) == 16
