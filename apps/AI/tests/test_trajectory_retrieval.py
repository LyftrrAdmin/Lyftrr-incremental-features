"""Tests for sparse trajectory search SQL parameterization."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.services.query_normalize import augment_query_for_retrieval
from app.services.trajectory_retrieval import (
    _industry_ilike_pattern,
    _merge_like_patterns,
    fetch_trajectory_search,
)
from tests.conftest import FakeAsyncConn


def test_industry_ilike_pattern_trims_and_wraps() -> None:
    assert _industry_ilike_pattern("  Technology  ") == "%Technology%"


def test_item_prefers_level_id_column_over_document() -> None:
    """The column is authoritative; the document copy can be stale."""
    from tests.conftest import make_trajectory_item

    item = make_trajectory_item(
        trajectory_id="t1",
        title="A to B",
        start_title="A",
        target_title="B",
        start_level_id="track.a",
        target_level_id="track.b",
        document={"target_level_id": "track.STALE"},
    )
    assert item.target_level_id == "track.b"
    assert item.start_level_id == "track.a"


def test_augment_query_uses_taxonomy_aliases_not_hardcoded_lists() -> None:
    fts_query, patterns = augment_query_for_retrieval("SDE-1 to Staff Engineer")
    assert "SDE-1" in fts_query
    assert any("Junior Software Engineer" in p for p in patterns)
    assert any("Staff Engineer" in p or "Staff Software Engineer" in p for p in patterns)
    joined = " ".join(patterns)
    assert "SDE-2" not in joined or "SDE-1" in joined


def test_merge_like_patterns_dedupes_and_skips_blanks() -> None:
    merged = _merge_like_patterns(
        ["%foo%"],
        ["%foo%", "", "  ", "%bar%"],
    )
    assert merged == ["%foo%", "%bar%"]


@pytest.mark.asyncio
async def test_fetch_trajectory_search_without_extra_patterns() -> None:
    conn = FakeAsyncConn()
    with patch(
        "app.services.trajectory_retrieval.career_trajectories_has_is_generated",
        new=AsyncMock(return_value=False),
    ), patch(
        "app.services.trajectory_retrieval.career_trajectories_has_level_ids",
        new=AsyncMock(return_value=False),
    ):
        await fetch_trajectory_search(
            conn,
            q="software engineer",
            industry=None,
            transition_type=None,
            career_stage=None,
            tags=None,
            limit=5,
            include_embedding_text=False,
        )
    assert conn.queries
    sql, params = conn.queries[0]
    assert "ILIKE ANY($2::text[])" in sql
    like_patterns = params[1]
    assert isinstance(like_patterns, list)
    assert like_patterns
    assert like_patterns[0] == "%software engineer%"


@pytest.mark.asyncio
async def test_fetch_trajectory_search_merges_extra_like_patterns() -> None:
    conn = FakeAsyncConn()
    extra = ["%Frontend Developer%", "%Full Stack Developer%"]
    with patch(
        "app.services.trajectory_retrieval.career_trajectories_has_is_generated",
        new=AsyncMock(return_value=False),
    ), patch(
        "app.services.trajectory_retrieval.career_trajectories_has_level_ids",
        new=AsyncMock(return_value=False),
    ):
        await fetch_trajectory_search(
            conn,
            q="Frontend Developer Full Stack Developer",
            industry="Technology",
            transition_type=None,
            career_stage=None,
            tags=None,
            limit=5,
            include_embedding_text=False,
            extra_like_patterns=extra,
        )
    sql, params = conn.queries[0]
    like_patterns = params[1]
    assert "%Frontend Developer%" in like_patterns
    assert "%Full Stack Developer%" in like_patterns
    assert "AND industry ILIKE" in sql
    assert "%Technology%" in params


@pytest.mark.asyncio
async def test_fetch_trajectory_search_filter_only_industry_ilike() -> None:
    conn = FakeAsyncConn()
    with patch(
        "app.services.trajectory_retrieval.career_trajectories_has_is_generated",
        new=AsyncMock(return_value=False),
    ), patch(
        "app.services.trajectory_retrieval.career_trajectories_has_level_ids",
        new=AsyncMock(return_value=False),
    ):
        await fetch_trajectory_search(
            conn,
            q=None,
            industry="Technology",
            transition_type=None,
            career_stage=None,
            tags=None,
            limit=8,
            include_embedding_text=False,
        )
    sql, params = conn.queries[0]
    assert "AND industry ILIKE" in sql
    assert "%Technology%" in params
