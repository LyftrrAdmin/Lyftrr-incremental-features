"""Tests for LLM monthly focus curation."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest

from app.internal_trajectory_schemas import FOCUS_ACTION_COUNT, PaceContext
from app.services.trajectory_focus_llm import (
    _build_focus_prompt,
    curate_focus_actions_llm_first,
)
from app.services.trajectory_focus_curation import build_focus_candidates
from tests.conftest import make_profile


def _stages() -> list[dict]:
    return [
        {
            "number": 1,
            "name": "Foundation",
            "milestones": [
                {
                    "sortOrder": 1,
                    "name": "Done",
                    "status": "done",
                    "recommendedActions": ["Archive"],
                },
                {
                    "sortOrder": 2,
                    "name": "In progress",
                    "status": "in_progress",
                    "recommendedActions": ["Finish review"],
                },
            ],
            "skills": [{"name": "Python"}],
        },
        {
            "number": 2,
            "name": "Growth",
            "milestones": [
                {
                    "sortOrder": 1,
                    "name": "Next",
                    "status": "not_started",
                    "recommendedActions": ["Draft plan"],
                },
                {
                    "sortOrder": 2,
                    "name": "Later",
                    "status": "not_started",
                    "recommendedActions": ["Mentor junior"],
                },
                {
                    "sortOrder": 3,
                    "name": "Even later",
                    "status": "not_started",
                    "recommendedActions": ["Lead RFC"],
                },
            ],
            "skills": [{"name": "Leadership"}],
        },
    ]


def test_build_focus_candidates_returns_open_milestones() -> None:
    cands = build_focus_candidates(_stages(), limit=12)
    assert cands
    assert all("id" in c for c in cands)
    assert all(c["stageNumber"] >= 1 for c in cands)


def test_prompt_includes_pace_signals() -> None:
    cands = build_focus_candidates(_stages(), limit=5)
    pace = PaceContext(
        currentStageNumber=1,
        estCompletionMonths=4,
        sessionsCount=3,
    )
    prompt = _build_focus_prompt(cands, profile=make_profile(), pace=pace)
    assert "Est completion months: 4" in prompt
    assert "Sessions count: 3" in prompt
    assert "candidateId" not in prompt or "id=" in prompt


@pytest.mark.asyncio
async def test_llm_success_sets_focus_source_llm() -> None:
    cands = build_focus_candidates(_stages(), limit=12)
    picked = cands[:3]
    llm_json = json.dumps(
        {
            "actions": [
                {
                    "candidateId": c["id"],
                    "action": f"Do {c['action']}"[:200],
                    "stageName": c["stageName"],
                    "stageNumber": c["stageNumber"],
                }
                for c in picked
            ]
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=llm_json)
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_focus_llm.get_chat_provider", return_value=mock
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "llm"
    assert len(actions) == FOCUS_ACTION_COUNT


@pytest.mark.asyncio
async def test_fenced_json_response_is_accepted_first_try() -> None:
    # Regression: real Vertex Gemini wraps the payload in ```json fences.
    # The parser used raw json.loads and failed at char 0 on every attempt,
    # so live traffic always fell back to deterministic after ~20s.
    cands = build_focus_candidates(_stages(), limit=12)
    picked = cands[:3]
    inner = json.dumps(
        {
            "actions": [
                {
                    "candidateId": c["id"],
                    "action": c["action"],
                    "stageName": c["stageName"],
                    "stageNumber": c["stageNumber"],
                }
                for c in picked
            ]
        },
        indent=2,
    )
    fenced = f"```json\n{inner}\n```"
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=fenced)
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_focus_llm.get_chat_provider", return_value=mock
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "llm"
    assert len(actions) == FOCUS_ACTION_COUNT
    # No reflection round burned on formatting.
    assert mock.complete.await_count == 1


@pytest.mark.asyncio
async def test_json_preceded_by_prose_is_accepted() -> None:
    cands = build_focus_candidates(_stages(), limit=12)[:3]
    inner = json.dumps(
        {
            "actions": [
                {
                    "candidateId": c["id"],
                    "action": c["action"],
                    "stageName": c["stageName"],
                    "stageNumber": c["stageNumber"],
                }
                for c in cands
            ]
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=f"Here are the three picks:\n{inner}")
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_focus_llm.get_chat_provider", return_value=mock
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "llm"
    assert len(actions) == FOCUS_ACTION_COUNT


@pytest.mark.asyncio
async def test_invented_candidate_triggers_reflect_then_fallback() -> None:
    bad = json.dumps(
        {
            "actions": [
                {
                    "candidateId": "not-real",
                    "action": "Invented",
                    "stageName": "Nowhere",
                    "stageNumber": 99,
                }
            ]
            * 3
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=bad)
    settings = type("S", (), {"llm_max_schema_reflect": 1})()
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_focus_llm.get_chat_provider", return_value=mock
    ), patch(
        "app.services.llm_schema_reflect.get_settings", return_value=settings
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "deterministic_fallback"
    assert len(actions) == FOCUS_ACTION_COUNT
    assert mock.complete.await_count >= 2


@pytest.mark.asyncio
async def test_schema_invalid_then_valid_uses_llm() -> None:
    cands = build_focus_candidates(_stages(), limit=12)[:3]
    bad = json.dumps({"actions": [{"candidateId": "x"}]})
    good = json.dumps(
        {
            "actions": [
                {
                    "candidateId": c["id"],
                    "action": c["action"],
                    "stageName": c["stageName"],
                    "stageNumber": c["stageNumber"],
                }
                for c in cands
            ]
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(side_effect=[bad, good])
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_focus_llm.get_chat_provider", return_value=mock
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "llm"
    assert len(actions) == FOCUS_ACTION_COUNT


@pytest.mark.asyncio
async def test_llm_unavailable_uses_deterministic() -> None:
    with patch(
        "app.services.trajectory_focus_llm._llm_available", return_value=False
    ):
        actions, source = await curate_focus_actions_llm_first(
            _stages(), profile=make_profile()
        )
    assert source == "deterministic_fallback"
    assert len(actions) == FOCUS_ACTION_COUNT
