"""Tests for BARS proficiency → readiness gap compare."""

from __future__ import annotations

from unittest.mock import patch

from app.services.skill_readiness import (
    SkillGap,
    _proficiency_map,
    assess_readiness,
    core_gap_skill_keys,
)
from app.services.taxonomy.role_level_skills_loader import LevelSkillExpectation


def test_proficiency_map_defaults_to_two_without_bars() -> None:
    assert _proficiency_map(["python", "aws"], None) == {
        "python": 2,
        "aws": 2,
    }


def test_proficiency_map_uses_bars_and_defaults_unknown_to_zero() -> None:
    assert _proficiency_map(
        ["python", "aws"],
        {"python": 1, "system_design": 3},
    ) == {
        "python": 1,
        "aws": 0,
        "system_design": 3,
    }


def test_assess_readiness_honors_skill_proficiency() -> None:
    expectations = (
        LevelSkillExpectation(
            skill_key="python",
            importance="core",
            min_proficiency=2,
        ),
        LevelSkillExpectation(
            skill_key="system_design",
            importance="core",
            min_proficiency=2,
        ),
    )
    with patch(
        "app.services.skill_readiness.get_level_skill_expectations",
        return_value=expectations,
    ):
        assessment = assess_readiness(
            start_level_id=None,
            target_level_id="L1",
            profile_skill_keys=["python"],
            skill_proficiency={"python": 3, "system_design": 0},
        )
    keys = core_gap_skill_keys(assessment)
    assert "python" not in keys
    assert "system_design" in keys
    assert assessment.target_gaps[0] == SkillGap(
        skill_key="system_design",
        importance="core",
        target_proficiency=2,
        actual_proficiency=0,
        gap=2,
    )
