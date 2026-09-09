"""Tests for the LLM-first / deterministic-fallback AI Impact reasoning."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest

from app.services.trajectory_ai_impact_llm import compute_ai_impact_llm_first

FALLBACK = {
    "level": "medium",
    "summary": "AI will change how this role operates; judgment still matters.",
    "detail": "",
}

SKILLS = [
    {"name": "System Design", "category": "technical", "skill_key": "system_design"},
    {"name": "Stakeholder Management", "category": "soft", "skill_key": "stakeholder_mgmt"},
]


@pytest.mark.asyncio
async def test_falls_back_when_llm_unavailable() -> None:
    with patch(
        "app.services.trajectory_ai_impact_llm._llm_available", return_value=False
    ):
        result, source = await compute_ai_impact_llm_first(
            target_role="Staff Engineer",
            skills=SKILLS,
            demand_counts={"system_design": 12},
            fallback=FALLBACK,
        )
    assert source == "deterministic_fallback"
    assert result == FALLBACK


@pytest.mark.asyncio
async def test_falls_back_when_no_skills() -> None:
    with patch(
        "app.services.trajectory_ai_impact_llm._llm_available", return_value=True
    ):
        result, source = await compute_ai_impact_llm_first(
            target_role="Staff Engineer",
            skills=[],
            demand_counts={},
            fallback=FALLBACK,
        )
    assert source == "deterministic_fallback"
    assert result == FALLBACK


@pytest.mark.asyncio
async def test_llm_success_overrides_level_and_summary_keeps_detail() -> None:
    fake_chat = AsyncMock()
    fake_chat.complete = AsyncMock(
        return_value=json.dumps(
            {
                "level": "high",
                "reasoning": (
                    "System Design is in high demand right now, and AI tools "
                    "are increasingly able to draft first-pass designs."
                ),
            }
        )
    )
    with patch(
        "app.services.trajectory_ai_impact_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_ai_impact_llm.get_chat_provider",
        return_value=fake_chat,
    ):
        result, source = await compute_ai_impact_llm_first(
            target_role="Staff Engineer",
            skills=SKILLS,
            demand_counts={"system_design": 12},
            fallback=FALLBACK,
        )
    assert source == "llm"
    assert result["level"] == "high"
    assert "System Design" in result["summary"]
    assert result["detail"] == FALLBACK["detail"]  # kept from fallback, LLM doesn't set it


@pytest.mark.asyncio
async def test_falls_back_on_schema_reflection_exhausted() -> None:
    fake_chat = AsyncMock()
    fake_chat.complete = AsyncMock(return_value="not json at all")
    with patch(
        "app.services.trajectory_ai_impact_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_ai_impact_llm.get_chat_provider",
        return_value=fake_chat,
    ), patch(
        "app.services.llm_schema_reflect.get_settings"
    ) as mock_settings:
        mock_settings.return_value.llm_max_schema_reflect = 0
        result, source = await compute_ai_impact_llm_first(
            target_role="Staff Engineer",
            skills=SKILLS,
            demand_counts={},
            fallback=FALLBACK,
        )
    assert source == "deterministic_fallback"
    assert result == FALLBACK


@pytest.mark.asyncio
async def test_falls_back_on_provider_timeout_never_raises() -> None:
    fake_chat = AsyncMock()
    fake_chat.complete = AsyncMock(side_effect=TimeoutError("provider timed out"))
    with patch(
        "app.services.trajectory_ai_impact_llm._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_ai_impact_llm.get_chat_provider",
        return_value=fake_chat,
    ):
        result, source = await compute_ai_impact_llm_first(
            target_role="Staff Engineer",
            skills=SKILLS,
            demand_counts={},
            fallback=FALLBACK,
        )
    assert source == "deterministic_fallback"
    assert result == FALLBACK
