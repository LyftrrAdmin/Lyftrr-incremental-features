"""Migration 014's synthetic backfill must be deterministic and re-runnable.

No database is reachable from CI, so this asserts on the migration text. The
properties it checks are exactly the ones that were wrong: ``role_level_synthesis``
is keyed on ``normalized_title``, not ``level_id``, so a plain join let an
arbitrary -- or rejected -- duplicate row's ``ordinal_hint`` win, differently on
each run.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

SQL_PATH = (
    Path(__file__).resolve().parents[3] / "infra" / "sql" / "014_role_level_seniority_rank.sql"
)


@pytest.fixture(scope="module")
def synthetic_backfill() -> str:
    """The UPDATE that backfills synthetic levels, lowercased."""
    text = re.sub(r"--[^\n]*", "", SQL_PATH.read_text(encoding="utf-8")).lower()
    statements = [s for s in text.split(";") if "role_level_synthesis" in s]
    assert len(statements) == 1, "expected exactly one synthetic backfill statement"
    return statements[0]


def test_rejected_synthesis_rows_are_excluded(synthetic_backfill: str) -> None:
    assert "status <> 'rejected'" in synthetic_backfill


def test_one_row_is_picked_per_level_deterministically(synthetic_backfill: str) -> None:
    assert "distinct on (level_id)" in synthetic_backfill
    # created_at DESC picks the newest; normalized_title (the primary key)
    # breaks a tie, so the pick is total rather than merely narrowed.
    assert "order by level_id, created_at desc, normalized_title" in synthetic_backfill


def test_backfill_is_idempotent(synthetic_backfill: str) -> None:
    """Re-running must be a no-op and must never overwrite a manual correction."""
    assert "l.seniority_rank is null" in synthetic_backfill


def test_only_numeric_hints_are_trusted(synthetic_backfill: str) -> None:
    assert "'^[0-9]+$'" in synthetic_backfill


def test_column_add_is_idempotent() -> None:
    assert "add column if not exists seniority_rank" in SQL_PATH.read_text(
        encoding="utf-8"
    ).lower()
