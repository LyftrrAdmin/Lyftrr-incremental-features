"""The four-step ladder that gives a Riser-invented stage a taxonomy key.

One test per rung, plus the skip path, plus one property that holds over all of
them: every key returned must round-trip through ``lookup_skill_key``. That
property is the whole point of the module -- a key that does not round-trip is
dropped by ``format_stage_skills`` later, silently, and the milestone falls back
to the two placeholder strings this work exists to remove.
"""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

from app.services.skills.loader import lookup_skill_key
from app.services.trajectory_refine_skills import resolve_stage_skill_keys
from tests.conftest import make_profile


def stage(name: str, *skills: str) -> Dict[str, Any]:
    return {"name": name, "skills": [{"name": s} for s in skills]}


def keys(result: List[tuple[str, str]]) -> List[str]:
    return [k for _, k in result]


def assert_round_trips(result: List[tuple[str, str]]) -> None:
    """Every rung must satisfy this or the key is dropped downstream."""
    assert all(lookup_skill_key(k) == k for _, k in result)


def test_step1_direct_taxonomy_names() -> None:
    st = stage("Platform Hardening", "Python", "System Design")
    result = resolve_stage_skill_keys(st, [st], make_profile())

    assert keys(result) == ["python", "system_design"]
    assert_round_trips(result)


def test_step2_compound_names_are_split() -> None:
    """"Cloud & Container Platforms (AWS / GCP)" is four candidate skills."""
    st = stage("Cloud Migration", "Cloud & Container Platforms (AWS / GCP)")
    result = resolve_stage_skill_keys(st, [st], make_profile())

    assert keys(result) == ["cloud_aws", "cloud_gcp"]
    assert_round_trips(result)


def test_step3_borrows_from_sibling_stages() -> None:
    """The real T1 case: an invented stage beside two catalog-derived ones."""
    custom = stage(
        "Vibe coding",
        "AI-Augmented Development (Cursor/Windsurf)",
        "Spec-Driven Prototyping",
        "Flow-State Execution",
    )
    stages = [
        stage("Hands-On Resharpening", "System Design", "Python"),
        stage("Targeted Down-Level Positioning", "Communication"),
        custom,
    ]
    result = resolve_stage_skill_keys(custom, stages, make_profile())

    assert keys(result) == ["system_design", "python", "communication"]
    assert_round_trips(result)


def test_step4_falls_back_to_profile_skills() -> None:
    """The real T9 case: one invented stage, nothing to borrow from."""
    custom = stage(
        "Vibe and Agentic Coding",
        "Agentic Workflows & Tool Calling (LangGraph / CrewAI)",
        "Prompt Engineering & Structured Outputs",
    )
    result = resolve_stage_skill_keys(
        custom,
        [custom],
        make_profile(skills=("sql", "python", "statistics", "tableau")),
    )

    # Sorted, because `resolve_profile_skill_keys` returns a set and an
    # unordered result would make authoring differ between runs on equal input.
    assert keys(result) == ["python", "sql"]
    assert_round_trips(result)


def test_step5_returns_empty_when_nothing_resolves() -> None:
    """Empty means skip authoring -- not 'pick something and hope'."""
    custom = stage("Vibe coding", "Flow-State Execution", "Spec-Driven Prototyping")
    result = resolve_stage_skill_keys(custom, [custom], make_profile(skills=("vibes",)))

    assert result == []


def test_a_higher_rung_wins_outright() -> None:
    """Step 1 hitting must stop the ladder, not merge with steps 3 and 4."""
    custom = stage("Platform Hardening", "Python")
    stages = [stage("Other", "Communication"), custom]
    result = resolve_stage_skill_keys(
        custom, stages, make_profile(skills=("mentoring",))
    )

    assert keys(result) == ["python"]


def test_display_name_uses_the_catalog_label() -> None:
    """An alias resolves, and the row should carry the canonical label."""
    st = stage("Frontend", "JS")
    result = resolve_stage_skill_keys(st, [st], make_profile())

    assert result == [("JavaScript", "javascript")]


@pytest.mark.parametrize("bad", [{}, {"skills": None}, {"skills": ["", "  "]}])
def test_malformed_stages_do_not_raise(bad: Dict[str, Any]) -> None:
    assert resolve_stage_skill_keys(bad, [bad], make_profile()) == []
