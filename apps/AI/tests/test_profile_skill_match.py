"""Unit tests for profile ↔ catalog skill key overlap."""

from __future__ import annotations

from app.services.profile_skill_match import (
    profile_skill_overlap_score,
    profile_skill_unmatched_count,
)


def test_overlap_full_match() -> None:
    profile = {"python", "system_design"}
    catalog = {"python", "system_design", "devops"}
    assert profile_skill_overlap_score(profile, catalog) == 100.0
    assert profile_skill_unmatched_count(profile, catalog) == 0


def test_overlap_partial() -> None:
    profile = {"python", "fintech", "stakeholder_mgmt"}
    catalog = {"python", "system_design"}
    score = profile_skill_overlap_score(profile, catalog)
    assert score is not None
    assert abs(score - 100.0 / 3.0) < 0.01


def test_overlap_none_when_no_profile_keys() -> None:
    assert profile_skill_overlap_score(set(), {"python"}) is None


def test_overlap_zero_when_catalog_empty() -> None:
    assert profile_skill_overlap_score({"python"}, set()) == 0.0


def test_unmatched_count() -> None:
    profile = {"python", "fintech"}
    catalog = {"python"}
    assert profile_skill_unmatched_count(profile, catalog) == 1
