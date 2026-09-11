"""The committed milestone-action eval report has to meet its thresholds.

No test read a ``milestone_actions_*.json`` report before this one. That is
precisely how a 75% fallback rate reached production unnoticed: the harness
could measure it, the report recorded it, and nothing failed. A metric nobody
asserts is a metric nobody notices breaking.

Reads the committed report only. No provider call, no network, so the offline
suite stays offline. Regenerate the report with a real chat provider:

    cd apps/AI && python scripts/eval_milestone_actions.py --arm llm

Thresholds come from ``scripts.eval_milestone_actions`` rather than being
retyped here, because a gate holding its own copy of the numbers is a gate that
drifts away from the harness it is supposed to guard.

Spec: .claude/specs/milestone_improvements/Phase2/04.implementation.md
section 12.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

import pytest

from scripts.eval_milestone_actions import (
    MAX_BLOCKED_ROWS,
    MAX_FALLBACK_RATE,
    MAX_UNIFORMITY,
    MIN_CONTENT_RULE_PASS_RATE,
    MIN_ROWS_PER_MILESTONE_MEDIAN,
    MIN_VERB_FIRST_RATE,
)

_ROOT = Path(__file__).resolve().parents[1]
REPORT = _ROOT / "tests" / "reports" / "milestone_actions_llm.json"
FIXTURES = _ROOT / "tests" / "fixtures" / "milestone_action_cases.json"


def _report() -> Dict[str, Any]:
    return json.loads(REPORT.read_text(encoding="utf-8"))


def _metrics() -> Dict[str, Any]:
    return _report()["metrics"]


def test_the_report_is_committed() -> None:
    # Not a skip. A missing report is the silent-regression failure mode this
    # file exists to remove, so it fails loudly instead.
    assert REPORT.is_file(), (
        f"{REPORT.name} is missing. Regenerate it with a real chat provider: "
        "python scripts/eval_milestone_actions.py --arm llm"
    )


def test_the_report_is_the_llm_arm_and_not_a_mock_run() -> None:
    # Under a mock provider the authoring path returns the deterministic
    # fallback by design, so a mock run would record a 100% fallback rate and
    # read as truth. provenance is what makes that visible.
    report = _report()
    assert report["arm"] == "llm"
    provenance = report["provenance"]
    assert "n/a" not in provenance, provenance
    assert provenance.get("authored", 0) + provenance.get("partial", 0) > 0, provenance


def test_the_report_covers_the_whole_committed_fixture_set() -> None:
    # A report that meets every bar against a fixture set nobody uses any more
    # reads as evidence while being none.
    expected = len(json.loads(FIXTURES.read_text(encoding="utf-8"))["cases"])
    assert _report()["fixture"] == FIXTURES.name
    assert _metrics()["cases"] == expected


def test_the_fallback_rate_is_within_budget() -> None:
    # The headline number. 0.75 across the four screenshot personas before
    # this work: three of four milestones showed a template.
    assert _metrics()["fallback_rate"] <= MAX_FALLBACK_RATE


def test_no_row_was_lost_to_a_safety_rule() -> None:
    # R5 and R11 are the only rules that can still cost a row. A drop here is
    # a hallucination that was correctly caught, so it is worth explaining
    # rather than tolerating.
    assert _metrics()["blocked_row_count"] <= MAX_BLOCKED_ROWS


def test_rows_are_verb_first() -> None:
    assert _metrics()["verb_first_rate"] >= MIN_VERB_FIRST_RATE


def test_enough_rows_per_milestone_for_useful_progress() -> None:
    # Two rows means the progress badge can only read 0%, 50% or 100%, which
    # is the coarse-progress half of the original report.
    assert _metrics()["rows_per_milestone_median"] >= MIN_ROWS_PER_MILESTONE_MEDIAN


def test_most_cases_break_no_rule_at_all() -> None:
    assert _metrics()["content_rule_pass_rate"] >= MIN_CONTENT_RULE_PASS_RATE


def test_sub_points_are_not_identical_down_the_column() -> None:
    # 1.0 would mean every row in a milestone carries the same pair - the
    # defect in `my_docs/MilestoneImprovements/imagerrors/MilestoneOutput/`.
    value = _metrics()["detail_pair_uniformity"]
    assert value is not None, "no case had two rows carrying sub-points"
    assert value <= MAX_UNIFORMITY


def test_outcome_lines_are_not_identical_down_the_column() -> None:
    value = _metrics()["gain_uniformity"]
    assert value is not None, "no case had two rows carrying an outcome line"
    assert value <= MAX_UNIFORMITY


def test_every_violation_carries_its_severity() -> None:
    # Without the tier, a report cannot distinguish a dropped row from a
    # flagged one, and the fallback rate above cannot be explained.
    report = _report()
    for rule, severity in report["per_rule_severity"].items():
        assert severity in {"block", "repair", "flag"}, (rule, severity)
    for case in report["cases"]:
        for violation in case["violations"]:
            assert "severity" in violation, case["id"]


def test_the_thresholds_are_not_vacuous() -> None:
    # A guard on the guard: every bar above has to be a real constraint, or
    # this file passes while measuring nothing.
    assert 0 < MAX_FALLBACK_RATE < 1
    assert 0 < MIN_CONTENT_RULE_PASS_RATE <= 1
    assert 0 < MIN_VERB_FIRST_RATE <= 1
    assert MIN_ROWS_PER_MILESTONE_MEDIAN >= 3
    assert 0 <= MAX_UNIFORMITY < 1
    assert MAX_BLOCKED_ROWS >= 0
