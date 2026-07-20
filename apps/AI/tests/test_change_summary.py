"""Tests for grounded What Changed summarizer."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest

from app.services.trajectory_change_summary import summarize_trajectory_changes


def _before_after_with_gap() -> tuple[dict, dict]:
    before = {"stages": [], "detailsCache": {"skillGaps": []}}
    after = {
        "stages": [],
        "detailsCache": {"skillGaps": [{"name": "AWS"}]},
    }
    return before, after


@pytest.mark.asyncio
async def test_empty_facts_skips_llm() -> None:
    payload = {"stages": [], "detailsCache": {}}
    with patch(
        "app.services.trajectory_change_summary.get_chat_provider"
    ) as mock_chat:
        out = await summarize_trajectory_changes(payload, payload, trigger="refine")
    assert out["changeSummary"] == []
    assert out["significant"] is False
    mock_chat.assert_not_called()


@pytest.mark.asyncio
async def test_keeps_grounded_fact_ids() -> None:
    before, after = _before_after_with_gap()
    llm_json = json.dumps(
        {
            "lines": [
                {
                    "line": "New skill gap added at Stage 1",
                    "rationale": "Cloud emphasis",
                    "category": "skill_gap",
                    "factIds": ["skill_gap:aws"],
                }
            ],
            "significant": True,
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=llm_json)
    with patch(
        "app.services.trajectory_change_summary._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_change_summary.get_chat_provider", return_value=mock
    ):
        out = await summarize_trajectory_changes(before, after, trigger="refine")
    assert out["significant"] is True
    assert len(out["changeSummary"]) == 1
    assert out["changeSummary"][0]["factIds"] == ["skill_gap:aws"]


@pytest.mark.asyncio
async def test_drops_unknown_fact_ids() -> None:
    before, after = _before_after_with_gap()
    llm_json = json.dumps(
        {
            "lines": [
                {
                    "line": "Hallucinated change",
                    "rationale": "nope",
                    "category": "other",
                    "factIds": ["skill_gap:does-not-exist"],
                }
            ],
            "significant": True,
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(return_value=llm_json)
    with patch(
        "app.services.trajectory_change_summary._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_change_summary.get_chat_provider", return_value=mock
    ):
        out = await summarize_trajectory_changes(before, after, trigger="refine")
    # Unknown factIds dropped; template fallback fills from facts
    assert out["changeSummary"]
    assert all(
        "does-not-exist" not in " ".join(line.get("factIds") or [])
        for line in out["changeSummary"]
    )


@pytest.mark.asyncio
async def test_reflect_then_success() -> None:
    before, after = _before_after_with_gap()
    bad = json.dumps({"lines": "nope"})
    good = json.dumps(
        {
            "lines": [
                {
                    "line": "New skill gap: AWS",
                    "rationale": "refine",
                    "category": "skill_gap",
                    "factIds": ["skill_gap:aws"],
                }
            ],
            "significant": True,
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(side_effect=[bad, good])
    with patch(
        "app.services.trajectory_change_summary._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_change_summary.get_chat_provider", return_value=mock
    ):
        out = await summarize_trajectory_changes(before, after, trigger="drift")
    assert out["changeSummary"]
    assert mock.complete.await_count == 2


@pytest.mark.asyncio
async def test_template_when_llm_unavailable() -> None:
    before, after = _before_after_with_gap()
    with patch(
        "app.services.trajectory_change_summary._llm_available", return_value=False
    ):
        out = await summarize_trajectory_changes(before, after, trigger="refine")
    assert out["significant"] is True
    assert out["changeSummary"]
    assert "aws" in out["changeSummary"][0]["line"].lower()
