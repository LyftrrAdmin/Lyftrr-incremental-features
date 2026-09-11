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


def test_a_six_row_milestone_never_personalises_below_three() -> None:
    """The guard that stops this fix being undone per Riser.

    Without a floor, a Riser who has cleared most of a milestone's skills is
    left with one or two rows — which is the coarse-progress defect the action
    row work exists to fix, reintroduced per-user and invisible to the offline
    eval, because the eval scores the authored set and not the personalised one.
    """
    keys = ["python", "sql", "excel", "system_design", "communication", "leadership"]
    milestone = {
        "skillsToDevelop": [
            {"skillKey": k, "proficiencyTarget": "entry"} for k in keys
        ],
        "taggedActivities": [
            {"action": f"Publish artefact {i}", "skillKey": k}
            for i, k in enumerate(keys)
        ],
    }
    # Every skill except the last is already cleared, so the un-floored result
    # would be a single row.
    personalize_tagged_activities(
        milestone,
        skill_proficiency={k: 3 for k in keys[:-1]},
        gap_skill_keys=[keys[-1]],
    )

    kept = milestone["taggedActivities"]
    assert len(kept) >= 3
    # The gap skill still leads: the floor tops up, it does not reorder.
    assert kept[0]["skillKey"] == keys[-1]
    assert milestone["recommendedActions"] == [a["action"] for a in kept]


def test_the_floor_does_not_invent_rows_that_were_never_authored() -> None:
    # A milestone with two rows stays at two. The floor tops up from the rows
    # that exist; it never fabricates.
    milestone = {
        "skillsToDevelop": [{"skillKey": "python", "proficiencyTarget": "entry"}],
        "taggedActivities": [
            {"action": "Publish the report", "skillKey": "python"},
            {"action": "Build the harness", "skillKey": "python"},
        ],
    }
    personalize_tagged_activities(
        milestone,
        skill_proficiency={"python": 3},
        gap_skill_keys=[],
    )
    assert len(milestone["taggedActivities"]) == 2


def test_a_small_milestone_keeps_the_original_gating_behaviour() -> None:
    """The floor defends granularity that exists; it does not manufacture it.

    A milestone with three or fewer rows never had the granularity this guard
    protects, so gating a cleared skill out of it still removes the row - the
    behaviour that predates this work, and that
    ``test_cleared_skills_are_gated_and_gaps_ordered_first`` asserts.
    """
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
    assert actions == ["Draft ADR", "Review RFCs"] or actions == [
        "Review RFCs",
        "Draft ADR",
    ]
    assert "Learn OOP" not in actions


def test_details_and_gain_survive_personalisation() -> None:
    milestone = {
        "skillsToDevelop": [{"skillKey": "python", "proficiencyTarget": "entry"}],
        "taggedActivities": [
            {
                "action": "Publish the report",
                "skillKey": "python",
                "details": [{"text": "Ranked list of findings"}],
                "gain": "Written proof",
            },
            {"action": "Build the harness", "skillKey": "python"},
        ],
    }
    personalize_tagged_activities(
        milestone,
        skill_proficiency={},
        gap_skill_keys=["python"],
    )
    kept = milestone["taggedActivities"]
    published = next(a for a in kept if a["action"] == "Publish the report")
    assert published["details"] == [{"text": "Ranked list of findings"}]
    assert published["gain"] == "Written proof"
