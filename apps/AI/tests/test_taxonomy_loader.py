"""Tests for role taxonomy loader."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

from app.services.taxonomy import loader
from app.services.taxonomy.loader import (
    expand_aliases_for_levels,
    load_taxonomy_from_json,
    lookup_level,
    normalize_role_token,
    resolve_profile_roles,
)
from app.services.taxonomy.types import LevelRecord, TrackRecord


def test_normalize_role_token() -> None:
    assert normalize_role_token("SDE-1") == normalize_role_token("sde1")


def test_lookup_sde_variants() -> None:
    load_taxonomy_from_json()
    hit = lookup_level("SDE-1")
    assert hit is not None
    assert hit.level_id == "product_ic_eng.sde_1"
    assert lookup_level("sde1") == hit
    assert lookup_level("L3") == hit


def test_pm_vs_pmo_distinct() -> None:
    load_taxonomy_from_json()
    pm = lookup_level("Product Manager")
    pmo = lookup_level("Program Manager")
    assert pm is not None
    assert pmo is not None
    assert pm.level_id != pmo.level_id
    assert pm.track_id == "product_management"
    assert pmo.track_id == "program_management"


def test_unresolved_returns_none() -> None:
    load_taxonomy_from_json()
    assert lookup_level("Chief Banana Officer") is None


def test_resolve_profile_roles() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    assert roles.start is not None
    assert roles.target is not None
    assert roles.start.ordinal < roles.target.ordinal


def test_expand_aliases_for_levels() -> None:
    load_taxonomy_from_json()
    fts, patterns = expand_aliases_for_levels(["product_ic_eng.sde_1"])
    assert "SDE-1" in fts or "Software Engineer I" in fts
    assert any("SDE" in p for p in patterns)


# ---------------------------------------------------------------------------
# is_synthetic: the flag has to survive both load paths, and its absence has to
# be survivable too -- an image carrying this code can boot against a database
# that has not run 011_synthetic_role_levels.sql yet.
# ---------------------------------------------------------------------------


UNDEFINED_COLUMN = 'column "is_synthetic" does not exist'


class FakeSyntheticAwareConn:
    """asyncpg surface for load_taxonomy_from_postgres, with 011 applied or not.

    ``has_column=False`` raises on any select naming ``is_synthetic``, the way
    Postgres does before the migration, so the narrow-select fallback is what is
    actually under test rather than a hand-written flag.
    """

    def __init__(self, *, has_column: bool, synthetic_tracks: tuple[str, ...] = ()) -> None:
        self.has_column = has_column
        self.synthetic_tracks = synthetic_tracks
        self.queries: List[str] = []

    def _is_synthetic(self, track_id: str) -> bool:
        return track_id in self.synthetic_tracks

    async def fetch(self, sql: str, *_args: Any) -> List[Dict[str, Any]]:
        self.queries.append(sql)
        if "is_synthetic" in sql and not self.has_column:
            raise RuntimeError(UNDEFINED_COLUMN)
        wide = "is_synthetic" in sql
        if "FROM role_tracks" in sql:
            rows = [
                {
                    "track_id": "curated_track",
                    "display_name": "Curated",
                    "industry": "technology",
                    "function": "engineering",
                },
                {
                    "track_id": "synth_legal",
                    "display_name": "Legal",
                    "industry": "",
                    "function": "legal",
                },
            ]
            if wide:
                for row in rows:
                    row["is_synthetic"] = self._is_synthetic(str(row["track_id"]))
            return rows
        if "FROM role_levels" in sql:
            rows = [
                {
                    "level_id": "curated_track.mid",
                    "track_id": "curated_track",
                    "ordinal": 2,
                    "canonical_title": "Curated Engineer",
                    "display_name": "Curated",
                    "industry": "technology",
                    "function": "engineering",
                },
                {
                    "level_id": "synth_legal.junior_legal_associate",
                    "track_id": "synth_legal",
                    "ordinal": 1,
                    "canonical_title": "Junior Legal Associate",
                    "display_name": "Legal",
                    "industry": "",
                    "function": "legal",
                },
            ]
            if wide:
                for row in rows:
                    row["is_synthetic"] = self._is_synthetic(str(row["track_id"]))
            return rows
        if "FROM role_aliases" in sql:
            return []
        raise AssertionError(f"unexpected query: {sql}")

    async def fetchval(self, sql: str, *_args: Any) -> Any:
        assert "role_taxonomy_meta" in sql
        return None


def test_records_default_to_not_synthetic() -> None:
    """Every pre-existing constructor call stays valid, and stays curated."""
    track = TrackRecord(track_id="t", display_name="T")
    level = LevelRecord(level_id="t.a", track_id="t", ordinal=1, canonical_title="A")
    assert track.is_synthetic is False
    assert level.is_synthetic is False


def test_json_payload_carries_is_synthetic() -> None:
    loader._parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "synth_legal",
                    "display_name": "Legal",
                    "function": "legal",
                    "is_synthetic": True,
                    "levels": [
                        {
                            "level_id": "synth_legal.jla",
                            "ordinal": 1,
                            "canonical_title": "Junior Legal Associate",
                        }
                    ],
                },
                {
                    "track_id": "curated",
                    "display_name": "Curated",
                    "levels": [
                        {"level_id": "curated.a", "ordinal": 1, "canonical_title": "Curated A"}
                    ],
                },
            ],
        }
    )
    synthetic = loader.get_level_by_id("synth_legal.jla")
    curated = loader.get_level_by_id("curated.a")
    assert synthetic is not None and synthetic.is_synthetic is True
    # A level inherits the flag from its track even when the row omits it.
    assert synthetic.track is not None and synthetic.track.is_synthetic is True
    assert curated is not None and curated.is_synthetic is False
    load_taxonomy_from_json()


def test_committed_taxonomy_json_is_entirely_curated() -> None:
    """The shipped file needs no edit for 011, and must not gain synthetic rows."""
    load_taxonomy_from_json()
    assert not [rec for rec in loader._LEVEL_BY_ID.values() if rec.is_synthetic]


@pytest.mark.asyncio
async def test_postgres_load_carries_is_synthetic() -> None:
    conn = FakeSyntheticAwareConn(has_column=True, synthetic_tracks=("synth_legal",))
    assert await loader.load_taxonomy_from_postgres(conn) is True
    synthetic = loader.get_level_by_id("synth_legal.junior_legal_associate")
    curated = loader.get_level_by_id("curated_track.mid")
    assert synthetic is not None and synthetic.is_synthetic is True
    assert curated is not None and curated.is_synthetic is False
    load_taxonomy_from_json()


@pytest.mark.asyncio
async def test_postgres_load_without_the_column_still_loads() -> None:
    """A pre-011 database loads, every record curated, nothing raised."""
    conn = FakeSyntheticAwareConn(has_column=False, synthetic_tracks=("synth_legal",))
    assert await loader.load_taxonomy_from_postgres(conn) is True
    assert len(loader._LEVEL_BY_ID) == 2
    assert all(rec.is_synthetic is False for rec in loader._LEVEL_BY_ID.values())
    # The widened select was attempted first and then degraded, rather than the
    # narrow one being the only thing ever sent.
    assert any("is_synthetic" in q for q in conn.queries)
    load_taxonomy_from_json()


class TransientFailureConn(FakeSyntheticAwareConn):
    """The widened select fails for a reason that is *not* a missing column."""

    async def fetch(self, sql: str, *args: Any) -> List[Dict[str, Any]]:
        if "is_synthetic" in sql:
            self.queries.append(sql)
            raise RuntimeError("connection reset by peer")
        return await super().fetch(sql, *args)


@pytest.mark.asyncio
async def test_a_transient_failure_does_not_silently_drop_the_synthetic_flags() -> None:
    """The narrow fallback is for a missing column only, and this is why.

    Degrading on *any* error would load the taxonomy from Postgres with its
    synthetic rows present but every is_synthetic reading False -- which removes
    both contamination filters for users who resolve correctly today. The safe
    failure is to give up on Postgres entirely and use the JSON file, which
    contains no synthetic rows at all.
    """
    conn = TransientFailureConn(has_column=True, synthetic_tracks=("synth_legal",))
    assert await loader.load_taxonomy_from_postgres(conn) is False

    # And the process is left on the curated JSON catalog, not on unflagged
    # synthetic rows.
    load_taxonomy_from_json()
    assert not [rec for rec in loader._LEVEL_BY_ID.values() if rec.is_synthetic]


def test_undefined_column_is_recognised_but_other_errors_are_not() -> None:
    from app.services.taxonomy.loader import _is_undefined_column

    class UndefinedColumnError(Exception):
        pass

    assert _is_undefined_column(UndefinedColumnError("whatever asyncpg says"))
    assert _is_undefined_column(RuntimeError('column "is_synthetic" does not exist'))
    assert not _is_undefined_column(RuntimeError("connection reset by peer"))
    assert not _is_undefined_column(RuntimeError("deadlock detected"))
    assert not _is_undefined_column(TimeoutError())
