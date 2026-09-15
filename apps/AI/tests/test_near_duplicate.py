"""Regression tests for _is_near_duplicate.

Bug: two catalog trajectories sharing a start role AND some incidental
overlap in target-role vocabulary (e.g. both targets containing the word
"Engineer") were being wrongly flagged as near-duplicates because the
whole-title fuzzy fallback ran unconditionally, letting a shared prefix +
partially-overlapping suffix push the ratio over threshold even when the
structured target_title fields were clearly different. Fixed by trusting
the structured target/start comparison whenever both are populated, and
only falling back to whole-title fuzzy matching when target_title is
missing on either side.
"""

from __future__ import annotations

from app.services.bff_trajectory_catalog import _is_near_duplicate
from tests.conftest import make_trajectory_item


def test_distinct_targets_sharing_words_are_not_duplicates():
    """Same start role, targets that share a word (Engineer/Engineering) —
    must NOT be treated as duplicates."""
    a = make_trajectory_item(
        trajectory_id="traj_eng_senior_swe_to_staff_engineer",
        title="Senior Software Engineer to Staff Engineer",
        start_title="Senior Software Engineer",
        target_title="Staff Engineer",
    )
    b = make_trajectory_item(
        trajectory_id="traj_eng_senior_swe_to_engineering_manager",
        title="Senior Software Engineer to Engineering Manager",
        start_title="Senior Software Engineer",
        target_title="Engineering Manager",
    )
    assert _is_near_duplicate(a, b) is False
    assert _is_near_duplicate(b, a) is False


def test_distinct_targets_with_no_shared_vocabulary_are_not_duplicates():
    """Same start role, completely unrelated targets — must NOT be duplicates
    (this case worked even before the fix, kept here as a baseline)."""
    a = make_trajectory_item(
        trajectory_id="traj_gen_a",
        title="From Code to Couture: DevOps Engineer to Fashion Designer",
        start_title="DevOps Engineer",
        target_title="Fashion Designer",
    )
    b = make_trajectory_item(
        trajectory_id="traj_gen_b",
        title="From Code to C-Suite: DevOps Engineer to Chief Executive Officer",
        start_title="DevOps Engineer",
        target_title="Chief Executive Officer",
    )
    assert _is_near_duplicate(a, b) is False


def test_same_trajectory_id_is_duplicate():
    a = make_trajectory_item(
        trajectory_id="traj_eng_senior_swe_to_engineering_manager",
        title="Senior Software Engineer to Engineering Manager",
        start_title="Senior Software Engineer",
        target_title="Engineering Manager",
    )
    b = make_trajectory_item(
        trajectory_id="traj_eng_senior_swe_to_engineering_manager",
        title="Senior Software Engineer to Engineering Manager (v2 copy)",
        start_title="Senior Software Engineer",
        target_title="Engineering Manager",
    )
    assert _is_near_duplicate(a, b) is True


def test_near_identical_target_and_start_is_duplicate():
    a = make_trajectory_item(
        trajectory_id="traj_gen_x",
        title="From DevOps Engineer to Fashion Designer",
        start_title="devops engineer",
        target_title="Fashion Designer",
    )
    b = make_trajectory_item(
        trajectory_id="traj_gen_y",
        title="From Code to Couture: DevOps Engineer to Fashion Designer",
        start_title="DevOps Engineer",
        target_title="Fashion Designer",
    )
    assert _is_near_duplicate(a, b) is True


def test_missing_target_title_falls_back_to_whole_title_fuzzy_match():
    """When target_title is missing on either side, structured comparison
    isn't possible — the whole-title fuzzy fallback should still catch a
    genuine duplicate."""
    a = make_trajectory_item(
        trajectory_id="traj_legacy_a",
        title="Senior Software Engineer to Engineering Manager",
        start_title="Senior Software Engineer",
        target_title=None,
    )
    b = make_trajectory_item(
        trajectory_id="traj_legacy_b",
        title="Senior Software Engineer to Engineering Manager",
        start_title="Senior Software Engineer",
        target_title=None,
    )
    assert _is_near_duplicate(a, b) is True
