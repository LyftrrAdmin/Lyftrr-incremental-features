"""Parametric eval cases for skill-based role resolution."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json
from app.services.taxonomy.role_resolution import resolve_role_with_skills

_FIXTURES = Path(__file__).parent / "fixtures" / "role_resolution_cases.json"


def _load_cases() -> list[dict[str, Any]]:
    with _FIXTURES.open(encoding="utf-8") as f:
        data = json.load(f)
    assert isinstance(data, list)
    return data


@pytest.fixture(autouse=True)
def _catalogs() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()


@pytest.mark.parametrize("case", _load_cases(), ids=lambda c: c["id"])
def test_role_resolution_fixture(case: dict[str, Any]) -> None:
    resolved = resolve_role_with_skills(
        case["title"],
        case.get("skills") or [],
        years_experience=case.get("years_experience"),
    )
    assert resolved is not None, case["id"]
    assert resolved.level.level_id == case["expected_level_id"], case["id"]
    if case.get("expected_method"):
        assert resolved.method == case["expected_method"], case["id"]
