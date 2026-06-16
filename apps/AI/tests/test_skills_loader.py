"""Tests for skills catalog loader."""

from __future__ import annotations

from app.services.skills.loader import (
    load_skills_from_json,
    lookup_skill_key,
    reload_skills,
)


def test_lookup_python_resolves_to_key() -> None:
    reload_skills()
    assert lookup_skill_key("python") == "python"
    assert lookup_skill_key("Python") == "python"


def test_lookup_fintech_label_resolves() -> None:
    reload_skills()
    assert lookup_skill_key("Fintech") == "fintech"


def test_lookup_unknown_returns_none() -> None:
    reload_skills()
    assert lookup_skill_key("Finance") is None
    assert lookup_skill_key("") is None


def test_global_alias_nodejs() -> None:
    reload_skills()
    assert lookup_skill_key("Node.js") == "nodejs"


def test_load_skills_from_json_populates_lookup() -> None:
    load_skills_from_json()
    assert lookup_skill_key("system design") == "system_design"
