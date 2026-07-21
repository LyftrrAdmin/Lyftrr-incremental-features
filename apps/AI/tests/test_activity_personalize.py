"""Tests for readiness-gap activity gating/ordering."""

from __future__ import annotations

from app.derivation.personalize import personalize_tagged_activities


def test_cleared_skills_are_gated_and_gaps_ordered_first() -> None:
    milestone = {
        "skillsToDevelop": [
            {"skillKey": "python", "proficiencyTarget": "intermediate"},
            {"skillKey": "system_design", "proficiencyTarget": "advanced"},
        ],
        "taggedActivities": [
            {"action": "Learn OOP", "skillKey": "python"},
            {"action": "Draft ADR", "skillKey": "system_design"},
            {"action": "Review RFCs", "skillKey": "system_design"},
        ],
    }
    personalize_tagged_activities(
        milestone,
        skill_proficiency={"python": 2, "system_design": 1},
        gap_skill_keys=["system_design"],
    )
    actions = [a["action"] for a in milestone["taggedActivities"]]
    assert "Learn OOP" not in actions
    assert actions[0] in {"Draft ADR", "Review RFCs"}
    assert milestone["recommendedActions"] == actions


def test_keeps_activities_when_all_cleared() -> None:
    milestone = {
        "skillsToDevelop": [
            {"skillKey": "python", "proficiencyTarget": "entry"},
        ],
        "taggedActivities": [
            {"action": "Learn OOP", "skillKey": "python"},
        ],
    }
    personalize_tagged_activities(
        milestone,
        skill_proficiency={"python": 3},
        gap_skill_keys=[],
    )
    assert len(milestone["taggedActivities"]) == 1
