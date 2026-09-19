"""Tests for BARS proficiency → readiness gap compare."""

from __future__ import annotations

from unittest.mock import patch

from app.services.skill_readiness import (
    SkillGap,
    _proficiency_map,
    assess_readiness,
    core_gap_skill_keys,
)
from app.services.taxonomy.role_level_skills_loader import (
    UNSTATED_PROFICIENCY_DEFAULT,
    LevelSkillExpectation,
)


def test_proficiency_map_defaults_claimed_skills_to_one_without_bars() -> None:
    """No BARS data at all: a claimed skill gets partial credit, not working-level."""
    assert _proficiency_map(["python", "aws"], None) == {
        "python": UNSTATED_PROFICIENCY_DEFAULT,
        "aws": UNSTATED_PROFICIENCY_DEFAULT,
    }


def test_proficiency_map_uses_bars_and_defaults_unassessed_to_one() -> None:
    """Assessed values win; a claimed-but-unassessed skill gets the same default.

    The old code split on ``skill_proficiency is None`` (2) vs ``{}`` (0). That
    branch was unreachable from ``ProfileFields.skill_proficiency`` (always a
    dict) and disagreed with the scoring leg. One default now, both branches.
    """
    assert _proficiency_map(
        ["python", "aws"],
        {"python": 1, "system_design": 3},
    ) == {
        "python": 1,
        "aws": UNSTATED_PROFICIENCY_DEFAULT,
        "system_design": 3,
    }


def test_proficiency_map_empty_dict_matches_none() -> None:
    """``{}`` and ``None`` must not mean different things — they did before."""
    assert _proficiency_map(["python", "aws"], {}) == _proficiency_map(
        ["python", "aws"], None
    )


def test_unstated_default_is_one_and_shared_with_the_scoring_leg() -> None:
    from app.services.taxonomy import role_level_skills_loader as loader
    from app.services import skill_readiness as readiness

    assert UNSTATED_PROFICIENCY_DEFAULT == 1
    assert readiness.UNSTATED_PROFICIENCY_DEFAULT is loader.UNSTATED_PROFICIENCY_DEFAULT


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
