"""Tests for sparse trajectory search SQL parameterization."""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, patch

import pytest

from app.services.query_normalize import augment_query_for_retrieval
from app.services.trajectory_retrieval import (
    _industry_ilike_pattern,
    _merge_like_patterns,
    fetch_trajectory_search,
    trajectory_item_from_row,
)
from tests.conftest import FakeAsyncConn


class _FakeRecord:
    """Faithful stand-in for asyncpg.Record: keys() returns a fresh single-pass
    iterator each call, exactly like the real thing. A dict-based fake would let
    "in keys" membership tests pass even after the iterator style bug that
    `set(r.keys())` guards against, so this cannot be a plain dict subclass.
    """

    def __init__(self, data: dict[str, Any]) -> None:
        self._data = data

    def keys(self):
        return iter(self._data.keys())

    def get(self, key, default=None):
        return self._data.get(key, default)

    def __getitem__(self, key):
        return self._data[key]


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


@pytest.mark.asyncio
async def test_fetch_trajectory_search_selects_level_id_columns_when_present() -> None:
    conn = FakeAsyncConn()
    with patch(
        "app.services.trajectory_retrieval.career_trajectories_has_is_generated",
        new=AsyncMock(return_value=False),
    ), patch(
        "app.services.trajectory_retrieval.career_trajectories_has_level_ids",
        new=AsyncMock(return_value=True),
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
    sql, _params = conn.queries[0]
    assert "start_level_id, target_level_id" in sql


def test_trajectory_item_from_row_reads_both_level_id_columns() -> None:
    """Regression test for the Record.keys() single-pass-iterator bug.

    `keys = r.keys()` returns a single-pass iterator on a real asyncpg.Record
    (mirrored here by `_FakeRecord.keys()` returning a fresh `iter([...])`).
    `"start_level_id" in keys` consumes the iterator up through whichever key
    it finds first; a later `"target_level_id" in keys` resumes from that
    position rather than re-scanning from the start. So if `target_level_id`
    happens to sit *before* `start_level_id` in the row's column order, the
    first membership test consumes past it, and the second test silently
    returns False even though the column is present -- exactly the "reorder
    them" failure mode Finding 1 describes. `set(r.keys())` fixes this by
    making both membership tests independent of order and of each other.
    This fake row is deliberately given that adversarial order (plus a
    trailing key after both) so this test only passes when the production
    code uses `set(r.keys())`; with a bare `r.keys()` it fails with
    target_level_id resolving to None. See task-4-report.md for the observed
    failure output when the fix was temporarily reverted to confirm this.
    """
    row = _FakeRecord(
        {
            "document": {},
            "trajectory_id": "t1",
            "title": "A to B",
            "target_level_id": "track.b",
            "start_level_id": "track.a",
            "subtitle": None,
            "start_title": "A",
            "target_title": "B",
            "start_aliases": [],
            "target_aliases": [],
            "industry": "Technology",
            "function": None,
            "transition_type": None,
            "career_stage": None,
            "tags": [],
        }
    )
    item = trajectory_item_from_row(row, rank=1.0, has_is_generated_column=False)
    assert item.start_level_id == "track.a"
    assert item.target_level_id == "track.b"
