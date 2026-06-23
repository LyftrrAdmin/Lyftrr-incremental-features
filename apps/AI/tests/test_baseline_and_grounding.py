"""Tests for BARS validation and session planning."""

from __future__ import annotations

from app.baseline.answer_scorer import score_answer
from app.baseline.schemas import BarsAnchor, BarsLadder, ExpectedSkill, KnownSkill
from app.baseline.session_planner import plan_session
from app.baseline.validation import validate_bars_ladder
from app.grounding.query_planner import salary_search_queries
from app.grounding.trajectory_merge import merge_grounded_salary_into_document
from app.grounding.schemas import GroundedSalaryFacts, RoleSalaryFacts, SalaryTierFacts


def test_validate_bars_ladder_ok() -> None:
    ladder = BarsLadder(
        skill_key="python",
        anchors=[
            BarsAnchor(level=1, statement="I can write basic scripts with pandas"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines"),
        ],
    )
    assert validate_bars_ladder(ladder) == []


def test_validate_bars_ladder_rejects_short_statements() -> None:
    ladder = BarsLadder(
        skill_key="python",
        anchors=[
            BarsAnchor(level=1, statement="I can do x"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines"),
        ],
    )
    errors = validate_bars_ladder(ladder)
    assert any("short" in e for e in errors)


def test_plan_session_skips_known_core_first() -> None:
    plan = plan_session(
        [
            ExpectedSkill(skill_key="python", importance="nice_to_have"),
            ExpectedSkill(skill_key="system_design", importance="core"),
            ExpectedSkill(skill_key="sql", importance="core"),
        ],
        [KnownSkill(skill_key="python", proficiency=2, source="resume")],
        domain_track="data_science",
    )
    keys = [item.skill_key for item in plan.items]
    assert "python" not in keys
    assert set(keys) == {"system_design", "sql"}
    assert all(item.importance == "core" for item in plan.items)
    assert plan.skipped_count == 1


def test_score_answer_levels() -> None:
    r = score_answer("python", chosen_anchor_level=2)
    assert r.proficiency == 2
    assert r.source == "baseline_questionnaire"
    r0 = score_answer("python", never_used=True)
    assert r0.proficiency == 0


def test_salary_search_queries_deduped() -> None:
    qs = salary_search_queries("SDE2", "Staff Engineer", industry="fintech")
    assert len(qs) >= 2
    assert all("salary" in q.lower() or "inr" in q.lower() or "lpa" in q.lower() for q in qs)


def test_merge_grounded_salary_into_document() -> None:
    doc = {
        "start_role": {"title": "SDE2"},
        "target_role": {"title": "Staff Engineer"},
        "source_attribution": ["AI-generated on demand"],
        "data_confidence_score": 0.35,
    }
    facts = GroundedSalaryFacts(
        start_role=RoleSalaryFacts(
            role_title="SDE2",
            tier_2=SalaryTierFacts(min_inr=2_000_000, max_inr=3_500_000, median_inr=2_800_000),
        ),
        target_role=RoleSalaryFacts(
            role_title="Staff Engineer",
            tier_2=SalaryTierFacts(min_inr=4_000_000, max_inr=6_000_000, median_inr=5_000_000),
        ),
        source_urls=["https://example.com/salary"],
        data_confidence_score=0.75,
    )
    merged = merge_grounded_salary_into_document(doc, facts)
    assert merged["start_role"]["salary_range_inr"]["tier_2"]["median"] == 2_800_000
    assert any("https://example.com" in s for s in merged["source_attribution"])
    assert merged["data_confidence_score"] >= 0.75
