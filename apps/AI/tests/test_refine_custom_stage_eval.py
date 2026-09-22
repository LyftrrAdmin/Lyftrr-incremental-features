"""Assert the committed live-eval report for custom-stage action rows.

Offline and fast: it reads only ``tests/reports/refine_custom_stage_llm.json``,
written by ``python scripts/eval_refine_custom_stage.py --arm llm`` against a
real model. Thresholds are *imported* from that script rather than retyped, so
the gate and the measurement cannot drift apart.

This split is the point of the file. The measurement needs a network and a
budget; the gate needs neither, runs in CI on every commit, and fails when a
prompt or ladder change quietly degrades the rows. A metric nobody asserts is a
metric nobody notices breaking -- on the catalog path that is exactly how a 75%
fallback rate shipped unseen.

Regenerate the report and commit it whenever the authoring prompt, the skill
ladder or the fixtures change.
"""

from __future__ import annotations

import json
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from scripts.eval_refine_custom_stage import (  # noqa: E402
    MAX_BLOCKED_ROWS,
    MAX_DETAIL_RULE_VIOLATION_RATE,
    MAX_GAIN_RULE_VIOLATIONS,
    MIN_CROSS_PROFILE_DISTINCTNESS,
    MIN_NON_FALLBACK_RATE,
    MIN_RICH_MILESTONE_RATE,
    MIN_ROWS_PER_MILESTONE_MEDIAN,
    MIN_SKILL_KEY_RESOLUTION,
)

REPORT = (
    pathlib.Path(__file__).resolve().parent / "reports" / "refine_custom_stage_llm.json"
)


@pytest.fixture(scope="module")
def summary() -> dict:
    if not REPORT.exists():  # pragma: no cover - only before the first run
        pytest.fail(
            "missing tests/reports/refine_custom_stage_llm.json -- run "
            "`python scripts/eval_refine_custom_stage.py --arm llm`"
        )
    return json.loads(REPORT.read_text(encoding="utf-8"))["summary"]


def test_every_milestone_has_a_row_with_details_and_a_gain(summary: dict) -> None:
    """The reported defect in one number: rows that render bullets and Outcome."""
    assert summary["rich_milestone_rate"] >= MIN_RICH_MILESTONE_RATE


def test_rows_are_not_thin(summary: dict) -> None:
    assert summary["rows_per_milestone_median"] >= MIN_ROWS_PER_MILESTONE_MEDIAN


def test_detail_lines_hold_up(summary: dict) -> None:
    """R6/R7/R8 -- the rules that decide whether a bullet says anything."""
    assert summary["detail_rule_violation_rate"] <= MAX_DETAIL_RULE_VIOLATION_RATE


def test_every_row_has_a_usable_gain(summary: dict) -> None:
    """R9. The Outcome line is half the fix, so this one is absolute."""
    assert summary["gain_rule_violations"] <= MAX_GAIN_RULE_VIOLATIONS


def test_no_row_was_blocked(summary: dict) -> None:
    """R5 and R11, the only BLOCK-tier rules: an ungrounded row must not ship."""
    assert summary["blocked_rows"] <= MAX_BLOCKED_ROWS


def test_authoring_did_not_fall_back(summary: dict) -> None:
    assert summary["non_fallback_rate"] >= MIN_NON_FALLBACK_RATE


def test_every_skill_key_survives_insert(summary: dict) -> None:
    """A key that fails `lookup_skill_key` is dropped later, in silence."""
    assert summary["skill_key_resolution_rate"] >= MIN_SKILL_KEY_RESOLUTION
    assert summary["unresolved_skill_keys"] == 0


def test_two_different_risers_get_different_rows(summary: dict) -> None:
    """A4: the defect produced byte-identical text for T1 and T9."""
    assert summary["cross_profile_distinctness"] >= MIN_CROSS_PROFILE_DISTINCTNESS


def test_the_placeholder_strings_are_gone(summary: dict) -> None:
    assert summary["placeholder_rows"] == 0


def test_an_unresolvable_stage_authors_nothing(summary: dict) -> None:
    """Fixture 5: skipping beats keying a row on an unrelated skill."""
    assert summary["skip_cases_authored_nothing"] is True
