"""Tests for trajectory document finalize (salary, ROI, difficulty)."""

from __future__ import annotations

from app.services.trajectory_generation import _finalize_document


def _minimal_raw(*, difficulty: str | None = "challenging", roi: dict | None = None) -> dict:
    raw = {
        "start_role": {
            "title": "Analyst",
            "salary_range_inr": {
                "tier_2": {"min": 800000, "max": 1200000, "median": 1000000}
            },
            "key_skills": [{"skill": "Python", "proficiency_level": "intermediate"}],
        },
        "target_role": {
            "title": "Senior Analyst",
            "salary_range_inr": {
                "tier_2": {"min": 1500000, "max": 2200000, "median": 1800000}
            },
            "key_skills": [{"skill": "Data Analysis", "proficiency_level": "advanced"}],
        },
        "stages": [
            {
                "stage_number": 1,
                "title": "Stage 1",
                "skills_to_acquire": [
                    {"skill_name": "Machine Learning", "skill_category": "technical"}
                ],
            }
        ],
    }
    if difficulty is not None:
        raw["difficulty"] = difficulty
    if roi is not None:
        raw["roi_summary"] = roi
    return raw


def test_finalize_attaches_skill_keys() -> None:
    doc = _finalize_document(_minimal_raw(), "traj_gen_test1")
    assert doc["start_role"]["key_skills"][0].get("skill_key") == "python"
    assert doc["stages"][0]["skills_to_acquire"][0].get("skill_key") == "machine_learning"


def test_finalize_derives_roi_when_missing() -> None:
    doc = _finalize_document(_minimal_raw(roi=None), "traj_gen_test2")
    assert doc["roi_summary"]["salary_growth_multiplier"] == 1.8


def test_finalize_coerces_invalid_difficulty() -> None:
    doc = _finalize_document(_minimal_raw(difficulty="bananas"), "traj_gen_test3")
    assert doc["difficulty"] == "moderate"


def test_finalize_defaults_difficulty_when_missing() -> None:
    doc = _finalize_document(_minimal_raw(difficulty=None), "traj_gen_test4")
    assert doc["difficulty"] == "moderate"


def test_finalize_pins_start_role_to_stated_current_role() -> None:
    doc = _finalize_document(
        _minimal_raw(),
        "traj_gen_test5",
        stated_start_title="Junior Nurse",
    )
    assert doc["start_role"]["title"] == "Junior Nurse"
