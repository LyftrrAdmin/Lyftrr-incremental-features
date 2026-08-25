"""Profile resolution cache hash parity with Node."""

from __future__ import annotations

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.profile_resolution_cache import (
    compute_profile_input_hash,
    resolve_roles_with_cache,
)
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json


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


def test_cached_unknown_target_is_not_trusted() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()
    skills = ["java", "python", "react"]
    hashed = compute_profile_input_hash(
        current_role="SDE",
        target_role="CFO",
        skill_keys=skills,
        years_experience=3,
        resolve_target=True,
        industry="Technology",
        professional_function="",
    )
    roles = resolve_roles_with_cache(
        {
            "current_role": "SDE",
            "target_role": "CFO",
            "industry": "Technology",
            "resolved_current_level_id": "product_ic_eng.sde_2",
            "resolved_target_level_id": "it_services_ic.systems_engineer",
            "role_resolution_input_hash": hashed,
        },
        skill_keys=tuple(skills),
        years_experience=3,
        resolve_target=True,
    )
    assert roles.target is None
