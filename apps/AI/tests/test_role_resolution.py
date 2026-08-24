"""Tests for skill-based role resolution (S1)."""

from __future__ import annotations

import pytest

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json
from app.services.taxonomy.role_resolution import resolve_profile_roles, resolve_role_with_skills


@pytest.fixture(autouse=True)
def _load_catalogs() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()


def test_alias_only_resolution_unchanged() -> None:
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_1"
    assert roles.target is not None
    assert roles.target.level_id == "product_ic_eng.sde_3"
    assert roles.start_resolution is not None
    assert roles.start_resolution.method == "alias_exact"


def test_senior_engineer_resolves_via_skills_to_staff() -> None:
    """Ambiguous title with no alias — staff-level skills disambiguate."""
    resolved = resolve_role_with_skills(
        "Senior Engineer",
        ["system_design", "stakeholder_mgmt", "mentoring", "api_design"],
        years_experience=6,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_3"
    assert resolved.method == "skill_overlap"
    assert resolved.confidence in ("high", "medium")


def test_tech_lead_skills_can_promote_to_staff() -> None:
    """Tech Lead aliases to SDE-2; staff skills override when strong enough."""
    resolved = resolve_role_with_skills(
        "Tech Lead (IC)",
        ["system_design", "api_design", "mentoring", "stakeholder_mgmt"],
        years_experience=7,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_3"
    assert resolved.method == "skill_overlap"


def test_junior_profile_resolves_sde1() -> None:
    resolved = resolve_role_with_skills(
        "Software Developer",
        ["python", "javascript", "problem_solving"],
        years_experience=1,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_1"


def test_pm_vs_pmo_via_skills() -> None:
    pm = resolve_role_with_skills(
        "Product Owner",
        ["product_management", "analytics_thinking", "stakeholder_mgmt"],
    )
    pmo = resolve_role_with_skills(
        "Technical Program Manager",
        ["project_management", "stakeholder_mgmt", "communication"],
    )
    assert pm is not None
    assert pmo is not None
    assert pm.level.level_id == "product_management.pm"
    assert pmo.level.level_id == "program_management.pmo"


def test_unresolved_without_alias_or_skills() -> None:
    assert resolve_role_with_skills("Chief Banana Officer", []) is None


def test_unknown_exec_title_is_not_guessed_from_engineering_skills() -> None:
    """CFO/CEO are not in the tech taxonomy — do not map them to Systems Engineer."""
    for title in ("CFO", "Chief Financial Officer", "CEO"):
        resolved = resolve_role_with_skills(
            title,
            ["java", "python", "react"],
            years_experience=3,
            industry="Technology",
        )
        assert resolved is None, title


def test_profile_roles_passes_skills_to_both_legs() -> None:
    roles = resolve_profile_roles(
        "Senior Engineer",
        "Staff Engineer",
        skill_keys=["system_design", "mentoring", "stakeholder_mgmt", "api_design"],
        years_experience=6,
    )
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_3"
    assert roles.target is not None
    assert roles.target.level_id == "product_ic_eng.sde_3"
