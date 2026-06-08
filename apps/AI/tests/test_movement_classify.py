"""Tests for movement classification."""

from __future__ import annotations

from app.services.movement_classify import (
    Movement,
    classify_movement,
    filter_catalog_by_movement,
    movement_to_transition_type,
)
from app.services.taxonomy.loader import load_taxonomy_from_json, resolve_profile_roles
from tests.conftest import make_trajectory_item


def test_vertical_sde1_to_sde3() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.VERTICAL
    assert movement_to_transition_type(mov, roles) == "vertical_growth"


def test_horizontal_sde_to_pm() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Product Manager")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "horizontal_pivot"


def test_ic_to_management_sde_to_em() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Engineering Manager")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "ic_to_management"


def test_unknown_unresolved_roles() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("Chief Banana", "Other Banana")
    assert classify_movement(roles.start, roles.target) == Movement.UNKNOWN


def test_filter_vertical_keeps_superset() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    mov = classify_movement(roles.start, roles.target)
    candidates = [
        make_trajectory_item(
            trajectory_id="t1",
            title="SDE-1 to Staff",
            start_title="Software Engineer I",
            target_title="Staff Engineer",
            document={
                "start_level_id": "product_ic_eng.sde_1",
                "target_level_id": "product_ic_eng.sde_3",
            },
        ),
        make_trajectory_item(
            trajectory_id="t2",
            title="PM path",
            start_title="Product Manager",
            target_title="Senior Product Manager",
            document={"target_level_id": "product_management.pm"},
        ),
    ]
    out = filter_catalog_by_movement(candidates, mov, roles)
    ids = [c.trajectory_id for c in out]
    assert "t1" in ids
    assert "t2" not in ids
