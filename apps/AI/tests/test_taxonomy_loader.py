"""Tests for role taxonomy loader."""

from __future__ import annotations

from app.services.taxonomy.loader import (
    expand_aliases_for_levels,
    load_taxonomy_from_json,
    lookup_level,
    normalize_role_token,
    resolve_profile_roles,
)


def test_normalize_role_token() -> None:
    assert normalize_role_token("SDE-1") == normalize_role_token("sde1")


def test_lookup_sde_variants() -> None:
    load_taxonomy_from_json()
    hit = lookup_level("SDE-1")
    assert hit is not None
    assert hit.level_id == "product_ic_eng.sde_1"
    assert lookup_level("sde1") == hit
    assert lookup_level("L3") == hit


def test_pm_vs_pmo_distinct() -> None:
    load_taxonomy_from_json()
    pm = lookup_level("Product Manager")
    pmo = lookup_level("Program Manager")
    assert pm is not None
    assert pmo is not None
    assert pm.level_id != pmo.level_id
    assert pm.track_id == "product_management"
    assert pmo.track_id == "program_management"


def test_unresolved_returns_none() -> None:
    load_taxonomy_from_json()
    assert lookup_level("Chief Banana Officer") is None


def test_resolve_profile_roles() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    assert roles.start is not None
    assert roles.target is not None
    assert roles.start.ordinal < roles.target.ordinal


def test_expand_aliases_for_levels() -> None:
    load_taxonomy_from_json()
    fts, patterns = expand_aliases_for_levels(["product_ic_eng.sde_1"])
    assert "SDE-1" in fts or "Software Engineer I" in fts
    assert any("SDE" in p for p in patterns)
