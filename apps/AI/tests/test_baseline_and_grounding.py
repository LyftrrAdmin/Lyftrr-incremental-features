"""Tests for BARS validation and session planning."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.baseline.answer_scorer import score_answer
from app.baseline.fallbacks import fallback_bars_ladder
from app.baseline.schemas import BarsAnchor, BarsLadder, ExpectedSkill, KnownSkill
from app.baseline.session_planner import plan_session
from app.baseline.validation import validate_bars_ladder, validate_anchor_statement
from app.grounding.query_planner import salary_search_queries
from app.grounding.trajectory_merge import merge_grounded_salary_into_document
from app.grounding.schemas import GroundedSalaryFacts, RoleSalaryFacts, SalaryTierFacts


def test_validate_bars_ladder_ok() -> None:
    ladder = BarsLadder(
        skill_key="python",
        anchors=[
            BarsAnchor(level=1, statement="I can write basic scripts with pandas"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling tasks"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines end to end"),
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


def test_validate_bars_ladder_rejects_non_monotonic_length() -> None:
    ladder = BarsLadder(
        skill_key="python",
        anchors=[
            BarsAnchor(level=1, statement="I can write very long basic scripts with pandas and numpy"),
            BarsAnchor(level=2, statement="I can build notebooks"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines end to end"),
        ],
    )
    errors = validate_bars_ladder(ladder)
    assert any("monotonic" in e for e in errors)


def test_validate_anchor_statement_requires_i_can() -> None:
    err = validate_anchor_statement(BarsAnchor(level=1, statement="Able to write scripts"))
    assert err is not None
    assert "I can" in err


def test_fallback_bars_ladder_valid() -> None:
    ladder = fallback_bars_ladder("python", "Python", "data_science", role_proficiency_target="intermediate")
    assert ladder.fallback_used is True
    assert validate_bars_ladder(ladder) == []
    assert all(a.statement.lower().startswith("i can") for a in ladder.anchors)


@pytest.mark.asyncio
async def test_generate_bars_ladder_uses_fallback_on_invalid_llm() -> None:
    from app.baseline.anchor_generator import generate_bars_ladder

    bad_json = '{"anchors": [{"level": 1, "statement": "bad"}]}'
    with patch("app.baseline.anchor_generator.get_cached_ladder", new=AsyncMock(return_value=None)):
        with patch("app.baseline.anchor_generator.set_cached_ladder", new=AsyncMock()):
            with patch("app.baseline.anchor_generator.fetch_domain_context", new=AsyncMock(return_value=("", []))):
                with patch("app.baseline.anchor_generator.get_chat_provider") as mock_provider:
                    mock_provider.return_value.complete = AsyncMock(return_value=bad_json)
                    ladder = await generate_bars_ladder("python", "data_science", use_search=False)
    assert ladder.fallback_used is True
    assert len(ladder.anchors) == 3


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


def test_plan_session_timeboxing_metadata() -> None:
    expected = [
        ExpectedSkill(skill_key=f"skill_{i}", importance="core", label=f"Skill {i}")
        for i in range(5)
    ]
    plan = plan_session(expected, [], domain_track="general", max_skills=2)
    assert len(plan.items) == 2
    assert plan.remaining_count == 3
    assert plan.timeboxed is True
    assert plan.questionnaire_complete is False


def test_plan_session_carries_origin_through_sort_and_cap() -> None:
    """`origin` is provenance for the questionnaire's copy, not a planner input.

    The planner sorts core-first and truncates at ``max_skills``; neither must
    look at ``origin``, and whatever survives must keep the value it came in
    with. A ``current``-origin core skill therefore outranks a ``target``-origin
    nice-to-have, which is the case a same-track move actually produces.
    """
    expected = [
        ExpectedSkill(skill_key="strategic_thinking", importance="nice_to_have", origin="target"),
        ExpectedSkill(skill_key="api_design", importance="core", origin="current"),
        ExpectedSkill(skill_key="system_design", importance="core", origin="shared"),
        ExpectedSkill(skill_key="mentoring", importance="core", origin="current"),
    ]
    plan = plan_session(expected, [], domain_track="product_ic_eng", max_skills=3)

    assert len(plan.items) == 3
    assert plan.timeboxed is True
    assert plan.remaining_count == 1
    # Core-first ordering is unchanged, and unaffected by origin.
    assert all(item.importance == "core" for item in plan.items)
    assert {item.skill_key: item.origin for item in plan.items} == {
        "api_design": "current",
        "mentoring": "current",
        "system_design": "shared",
    }


def test_plan_session_origin_defaults_to_target() -> None:
    """An un-updated caller omits the field and still gets a usable plan."""
    plan = plan_session(
        [ExpectedSkill(skill_key="sql", importance="core")],
        [],
        domain_track="general",
    )
    assert [item.origin for item in plan.items] == ["target"]


def test_plan_session_borderline_clarifier() -> None:
    plan = plan_session(
        [
            ExpectedSkill(
                skill_key="python",
                importance="core",
                target_proficiency="intermediate",
            ),
            ExpectedSkill(skill_key="sql", importance="core"),
        ],
        [KnownSkill(skill_key="python", proficiency=1, source="baseline_questionnaire")],
        domain_track="data_science",
    )
    assert "python" not in [item.skill_key for item in plan.items]
    assert len(plan.clarifiers) == 1
    assert plan.clarifiers[0].skill_key == "python"
    assert plan.clarifiers[0].current_proficiency == 1
    assert plan.clarifiers[0].target_proficiency == "intermediate"


def test_plan_session_questionnaire_complete() -> None:
    plan = plan_session(
        [ExpectedSkill(skill_key="python", importance="core", target_proficiency="intermediate")],
        [KnownSkill(skill_key="python", proficiency=2, source="resume")],
    )
    assert plan.items == []
    assert plan.clarifiers == []
    assert plan.questionnaire_complete is True


def test_score_answer_levels_and_upsert() -> None:
    r = score_answer("python", chosen_anchor_level=2)
    assert r.proficiency == 2
    assert r.source == "baseline_questionnaire"
    assert r.upsert.skill_key == "python"
    assert r.upsert.proficiency == 2
    r0 = score_answer("python", never_used=True)
    assert r0.proficiency == 0
    assert r0.upsert.proficiency == 0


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
