"""Tests for optional BARS rephrasing."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.baseline.rephrase import rephrase_bars_ladder
from app.baseline.schemas import BarsAnchor, BarsLadder


def _sample_ladder() -> BarsLadder:
    return BarsLadder(
        skill_key="python",
        skill_label="Python",
        domain_track="data_science",
        anchors=[
            BarsAnchor(level=1, statement="I can write basic scripts with pandas"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling tasks"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines end to end"),
        ],
    )


@pytest.mark.asyncio
async def test_rephrase_disabled_returns_original() -> None:
    with patch("app.baseline.rephrase.get_settings") as mock_settings:
        mock_settings.return_value.bars_rephrase_enabled = False
        ladder = await rephrase_bars_ladder(_sample_ladder())
    assert ladder.rephrased is False
    assert ladder.anchors[0].statement.startswith("I can write basic")


@pytest.mark.asyncio
async def test_rephrase_enabled_rewrites_anchors() -> None:
    rephrased_json = """{
        "anchors": [
            {"level": 1, "statement": "I can create simple scripts using pandas"},
            {"level": 2, "statement": "I can develop notebooks for data wrangling work"},
            {"level": 3, "statement": "I can deliver production ML feature pipelines independently"}
        ]
    }"""
    with patch("app.baseline.rephrase.get_settings") as mock_settings:
        mock_settings.return_value.bars_rephrase_enabled = True
        with patch("app.baseline.rephrase.get_chat_provider") as mock_provider:
            mock_provider.return_value.complete = AsyncMock(return_value=rephrased_json)
            ladder = await rephrase_bars_ladder(_sample_ladder())
    assert ladder.rephrased is True
    assert ladder.anchors[0].statement.startswith("I can create simple")
