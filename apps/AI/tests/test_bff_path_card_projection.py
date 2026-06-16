"""Tests for BFF path card salary, effort, and ROI projection mappers."""

from __future__ import annotations

from app.services.bff_trajectory_catalog import (
    ProfileFields,
    _effort_from_doc,
    _roi_from_doc,
    _salary_lpa_from_doc,
    _skill_gap_count,
)


def _doc_with_salary(
    *,
    target_min: int = 2_800_000,
    target_max: int = 5_000_000,
    start_min: int = 1_200_000,
    start_max: int = 2_200_000,
    start_median: int = 1_600_000,
    target_median: int = 3_800_000,
    difficulty: str | None = "challenging",
    roi_multiplier: float | None = 2.3,
) -> dict:
    doc: dict = {
        "total_duration_months_min": 24,
        "total_duration_months_max": 36,
        "start_role": {
            "salary_range_inr": {
                "tier_2": {
                    "min": start_min,
                    "max": start_max,
                    "median": start_median,
                }
            }
        },
        "target_role": {
            "salary_range_inr": {
                "tier_2": {
                    "min": target_min,
                    "max": target_max,
                    "median": target_median,
                }
            },
            "key_skills": [
                {"skill": "System Design", "skill_key": "system_design"},
            ],
        },
    }
    if difficulty is not None:
        doc["difficulty"] = difficulty
    if roi_multiplier is not None:
        doc["roi_summary"] = {"salary_growth_multiplier": roi_multiplier}
    return doc


def test_salary_lpa_from_tier2() -> None:
    doc = _doc_with_salary()
    assert _salary_lpa_from_doc(doc) == "28-50"


def test_salary_lpa_no_duration_fallback() -> None:
    doc = {"total_duration_months_min": 24, "total_duration_months_max": 36}
    assert _salary_lpa_from_doc(doc) == "—"


def test_effort_challenging_is_high() -> None:
    assert _effort_from_doc({"difficulty": "challenging"}) == "high"


def test_effort_missing_defaults_medium() -> None:
    assert _effort_from_doc({}) == "medium"


def test_effort_very_hard_is_very_high() -> None:
    assert _effort_from_doc({"difficulty": "very_hard"}) == "very_high"


def test_roi_from_summary() -> None:
    doc = _doc_with_salary(roi_multiplier=2.3)
    assert _roi_from_doc(doc) == "2.3x"


def test_roi_derived_from_salary_medians() -> None:
    doc = _doc_with_salary(roi_multiplier=None)
    assert _roi_from_doc(doc) == "2.4x"


def test_skill_gap_count_uses_catalog_keys() -> None:
    doc = _doc_with_salary()
    profile = ProfileFields(skills=("python", "fintech"))
    assert _skill_gap_count(doc, profile) == 2
