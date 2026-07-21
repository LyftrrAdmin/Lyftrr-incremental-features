"""Tests for structural trajectory change fact extraction."""

from __future__ import annotations

from app.services.trajectory_change_facts import extract_trajectory_change_facts


def test_extracts_new_skill_gap() -> None:
    before = {"stages": [], "detailsCache": {"skillGaps": []}}
    after = {
        "stages": [],
        "detailsCache": {"skillGaps": [{"name": "System Design"}]},
    }
    facts = extract_trajectory_change_facts(before, after)
    assert any(f.id == "skill_gap:system design" for f in facts)


def test_extracts_milestone_set_change() -> None:
    before = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "milestones": [{"name": "Old"}],
            }
        ],
        "detailsCache": {},
    }
    after = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "milestones": [{"name": "New"}],
            }
        ],
        "detailsCache": {},
    }
    facts = extract_trajectory_change_facts(before, after)
    assert any(f.category == "milestone" for f in facts)


def test_extracts_stage_count_change() -> None:
    before = {"stages": [{"number": 1, "name": "A", "milestones": []}], "detailsCache": {}}
    after = {
        "stages": [
            {"number": 1, "name": "A", "milestones": []},
            {"number": 2, "name": "B", "milestones": []},
        ],
        "detailsCache": {},
    }
    facts = extract_trajectory_change_facts(before, after)
    assert any(f.id == "stage:structure_changed" for f in facts)


def test_extracts_salary_band_change() -> None:
    before = {"stages": [], "detailsCache": {"yearByYear": [{"salaryLpa": "10-12"}]}}
    after = {"stages": [], "detailsCache": {"yearByYear": [{"salaryLpa": "14-18"}]}}
    facts = extract_trajectory_change_facts(before, after)
    assert any(f.category == "salary" for f in facts)


def test_extracts_timeline_change_when_weeks_shift() -> None:
    before = {
        "stages": [{"number": 1, "name": "A", "timelineLabel": "2 months", "milestones": []}],
        "detailsCache": {},
    }
    after = {
        "stages": [{"number": 1, "name": "A", "timelineLabel": "6 months", "milestones": []}],
        "detailsCache": {},
    }
    facts = extract_trajectory_change_facts(before, after)
    assert any(f.category == "timeline" for f in facts)


def test_no_facts_when_identical() -> None:
    payload = {
        "stages": [{"number": 1, "name": "A", "milestones": [{"name": "M1"}]}],
        "detailsCache": {"skillGaps": [{"name": "Python"}]},
    }
    assert extract_trajectory_change_facts(payload, payload) == []
