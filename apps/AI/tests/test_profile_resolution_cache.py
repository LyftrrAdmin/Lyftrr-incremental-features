"""Profile resolution cache hash parity with Node."""

from __future__ import annotations

import hashlib
import json

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.profile_resolution_cache import (
    compute_profile_input_hash,
    resolve_roles_for_cached_profile,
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


def _node_hash(
    current_role: str,
    target_role: str,
    skill_keys: list[str],
    skill_proficiency: dict,
    years_experience: int | None,
    resolve_target: bool,
    industry: str,
    professional_function: str,
) -> str:
    """Reimplements apps/backend/src/services/role-resolution.utils.ts.

    JSON.stringify serialises an object literal in insertion order and does not
    sort keys, so the key order below is part of the contract.
    """
    ordered = [
        ("currentRole", current_role.strip().lower()),
        ("targetRole", target_role.strip().lower()),
        ("skillKeys", sorted(skill_keys)),
        ("skillProficiency", skill_proficiency),
        ("yearsExperience", years_experience),
        ("resolveTarget", resolve_target),
        ("industry", industry.strip().lower()),
        ("professionalFunction", professional_function.strip().lower()),
    ]
    raw = (
        "{"
        + ",".join(
            # ensure_ascii=False is load-bearing for Node parity: JSON.stringify
            # emits raw non-ASCII characters, while Python's default escapes
            # them as \uXXXX. Must mirror the production function exactly.
            json.dumps(k, ensure_ascii=False)
            + ":"
            + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
            for k, v in ordered
        )
        + "}"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def test_hash_matches_node_with_empty_proficiency() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["system_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Information Technology",
        professional_function="Engineering",
    )
    assert compute_profile_input_hash(skill_proficiency={}, **args) == _node_hash(
        skill_proficiency={}, **args
    )


def test_hash_matches_node_with_real_proficiency() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["system_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Information Technology",
        professional_function="Engineering",
    )
    prof = {"python": 2, "system_design": 3}
    assert compute_profile_input_hash(skill_proficiency=prof, **args) == _node_hash(
        skill_proficiency=prof, **args
    )


def test_proficiency_changes_the_hash() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["python"],
        years_experience=6,
        resolve_target=True,
        industry="",
        professional_function="",
    )
    a = compute_profile_input_hash(skill_proficiency={"python": 1}, **args)
    b = compute_profile_input_hash(skill_proficiency={"python": 3}, **args)
    assert a != b


def test_hash_matches_node_with_non_ascii_input() -> None:
    """Non-ASCII values (e.g. accented characters) must hash identically to
    Node's JSON.stringify, which does not escape them. This guards against
    json.dumps's default ensure_ascii=True silently breaking cache parity."""
    args = dict(
        current_role="Ingénieur Logiciel Senior",
        target_role="Staff Engineer",
        skill_keys=["système_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Technologie de l'information café",
        professional_function="Ingénierie",
    )
    prof = {"système_design": 2, "python": 3}
    assert compute_profile_input_hash(skill_proficiency=prof, **args) == _node_hash(
        skill_proficiency=prof, **args
    )


def test_cache_rejected_when_profile_gains_proficiency() -> None:
    """A cache entry whose stored hash was computed without proficiency must
    be rejected once the profile now carries proficiency, since the hash
    recomputed for the lookup will differ from what is stored."""
    load_taxonomy_from_json()
    stale_hash = compute_profile_input_hash(
        current_role="Senior Engineer",
        target_role="Staff Engineer",
        skill_keys=["python", "system_design"],
        years_experience=6,
        resolve_target=True,
        industry="Technology",
        professional_function="Engineering",
        skill_proficiency=None,
    )
    roles = resolve_roles_for_cached_profile(
        {
            "current_role": "Senior Engineer",
            "target_role": "Staff Engineer",
            "industry": "Technology",
            "professional_function": "Engineering",
            "resolved_current_level_id": "product_ic_eng.sde_2",
            "resolved_target_level_id": "product_ic_eng.sde_2",
            "role_resolution_input_hash": stale_hash,
        },
        skill_keys=("python", "system_design"),
        years_experience=6,
        resolve_target=True,
        skill_proficiency={"python": 3, "system_design": 2},
    )
    assert roles is None


def test_bff_profile_passes_proficiency_into_resolution() -> None:
    """ProfileFields.skill_proficiency is parsed from the request; it must reach
    the resolver, not be dropped on the floor."""
    from unittest.mock import patch

    from app.services.bff_trajectory_catalog import ProfileFields, resolve_roles_for_profile

    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        skills=("python",),
        skill_proficiency={"python": 3},
    )
    with patch(
        "app.services.taxonomy.profile_resolution_cache.resolve_profile_roles"
    ) as mock_resolve:
        resolve_roles_for_profile(profile)
    assert mock_resolve.call_args.kwargs["skill_proficiency"] == {"python": 3}
