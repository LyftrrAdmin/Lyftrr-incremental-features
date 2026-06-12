"""Golden retrieval eval cases from tests/fixtures/retrieval_eval_queries.json.

Validates taxonomy resolution and movement classification gates used before
hybrid RRF (T4) and optional SPLADE (T5). No Postgres or embedding models required.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from app.services.movement_classify import (
    Movement,
    classify_movement,
    filter_catalog_by_movement,
    movement_to_transition_type,
)
from app.services.taxonomy.loader import load_taxonomy_from_json, lookup_level, resolve_profile_roles
from tests.conftest import make_trajectory_item

_FIXTURES = Path(__file__).parent / "fixtures" / "retrieval_eval_queries.json"


def _load_cases() -> list[dict[str, Any]]:
    with _FIXTURES.open(encoding="utf-8") as f:
        data = json.load(f)
    assert isinstance(data, list)
    return data


@pytest.fixture(autouse=True)
def _taxonomy_json() -> None:
    load_taxonomy_from_json()


@pytest.mark.parametrize("case", _load_cases(), ids=lambda c: c["id"])
def test_retrieval_eval_fixture(case: dict[str, Any]) -> None:
    case_id = case["id"]

    if "query" in case and "must_resolve_level_id" in case:
        hit = lookup_level(str(case["query"]))
        assert hit is not None, case_id
        assert hit.level_id == case["must_resolve_level_id"], case_id
        if case.get("must_not_resolve_level_id"):
            assert hit.level_id != case["must_not_resolve_level_id"], case_id
        return

    current = str(case.get("current_role") or "")
    target = str(case.get("target_role") or "")
    roles = resolve_profile_roles(current, target)
    mov = classify_movement(roles.start, roles.target)

    if case.get("expected_movement"):
        assert mov.value == case["expected_movement"], case_id

    if case.get("expected_transition_type"):
        tt = movement_to_transition_type(mov, roles)
        assert tt == case["expected_transition_type"], case_id

    if case.get("must_not_match_level_id") and roles.target:
        assert roles.target.level_id != case["must_not_match_level_id"], case_id

    if case_id == "horizontal_sde_to_pmo" and roles.target:
        wrong = make_trajectory_item(
            trajectory_id="wrong_pm",
            title="SDE to PM",
            document={"target_level_id": "product_management.pm"},
        )
        right = make_trajectory_item(
            trajectory_id="right_pmo",
            title="SDE to PMO",
            document={"target_level_id": roles.target.level_id},
        )
        filtered = filter_catalog_by_movement(
            [wrong, right], Movement.HORIZONTAL, roles
        )
        ids = [c.trajectory_id for c in filtered]
        assert "right_pmo" in ids
        assert "wrong_pm" not in ids
