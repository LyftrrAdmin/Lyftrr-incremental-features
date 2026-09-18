"""Load-order determinism, alias collisions and cache invalidation.

The JSON path is what the tests exercise and the Postgres path is what dev runs,
so anything order-dependent can pass in CI and be wrong on the server. These
tests pin both paths to the same result.
"""

from __future__ import annotations

import json
import random

import pytest
from typing import Any, Dict, List

from app.services.taxonomy import loader
from app.services.taxonomy.loader import (
    _parse_taxonomy_payload,
    get_alias_base_index,
    invalidate_taxonomy_cache,
    load_taxonomy_from_json,
    lookup_level,
)


def _json_payload() -> Dict[str, Any]:
    with loader._default_json_path().open(encoding="utf-8") as f:
        return json.load(f)


def _postgres_shaped(payload: Dict[str, Any], seed: int) -> Dict[str, Any]:
    """Re-emit the payload the way load_taxonomy_from_postgres builds it.

    Row order there comes from the query planner, so shuffle to prove the parser
    no longer depends on it.
    """
    rng = random.Random(seed)
    tracks: List[Dict[str, Any]] = []
    for tr in payload["tracks"]:
        levels = [dict(lv) for lv in tr["levels"]]
        rng.shuffle(levels)
        tracks.append({**tr, "levels": levels})
    rng.shuffle(tracks)
    return {"version": "postgres", "tracks": tracks}


def _index_snapshot() -> Dict[str, str]:
    return {key: rec.level_id for key, rec in loader._ALIAS_INDEX.items()}


def _base_snapshot() -> Dict[str, List[str]]:
    return {key: [r.level_id for r in recs] for key, recs in get_alias_base_index().items()}


def test_json_and_postgres_payloads_produce_identical_indexes() -> None:
    load_taxonomy_from_json()
    from_json = _index_snapshot()
    base_from_json = _base_snapshot()

    for seed in (1, 2, 3):
        _parse_taxonomy_payload(_postgres_shaped(_json_payload(), seed))
        assert _index_snapshot() == from_json, f"alias index diverged at seed {seed}"
        assert _base_snapshot() == base_from_json, f"base index diverged at seed {seed}"

    load_taxonomy_from_json()


def test_duplicate_alias_keys_are_deterministic() -> None:
    """A level's canonical title always wins its own key.

    "Principal Engineer" is sde_4's canonical title and used to be an sde_3
    alias, so whoever was parsed first owned the key — one level below the level
    named for the title.
    """
    load_taxonomy_from_json()
    principal = lookup_level("Principal Engineer")
    assert principal is not None
    assert principal.level_id == "product_ic_eng.sde_4"

    for seed in (7, 8):
        _parse_taxonomy_payload(_postgres_shaped(_json_payload(), seed))
        hit = lookup_level("Principal Engineer")
        assert hit is not None and hit.level_id == "product_ic_eng.sde_4"

    load_taxonomy_from_json()


def test_no_alias_key_is_claimed_by_two_levels() -> None:
    load_taxonomy_from_json()
    owners: Dict[str, str] = {}
    for rec in loader._LEVEL_BY_ID.values():
        for alias in rec.aliases:
            key = loader.normalize_role_token(alias)
            if not key:
                continue
            previous = owners.setdefault(key, rec.level_id)
            assert previous == rec.level_id, (
                f"alias {alias!r} is declared by both {previous} and {rec.level_id}"
            )


def test_alias_base_index_is_many_valued_and_suffix_stripped() -> None:
    load_taxonomy_from_json()
    base = get_alias_base_index()

    # Suffixes are stripped, so the ordinal cannot leak into the base key.
    assert "software engineer" in base
    assert "software engineer i" not in base

    # "Software Engineer" is claimed across two tracks — the fuzzy tier has to
    # be able to see that and refuse to guess.
    tracks = {rec.track_id for rec in base["software engineer"]}
    assert len(tracks) > 1


# ---------------------------------------------------------------------------
# Synthetic rows arrive at runtime, one at a time, in whatever order users
# happen to trigger synthesis. None of that may move an index or a collision
# outcome for the curated taxonomy.
# ---------------------------------------------------------------------------


def _synthetic_track(track_id: str, *, aliases: List[str] | None = None) -> Dict[str, Any]:
    return {
        "track_id": track_id,
        "display_name": track_id.replace("synth_", "").title(),
        "industry": "",
        "function": track_id.replace("synth_", ""),
        "is_synthetic": True,
        "levels": [
            {
                "level_id": f"{track_id}.a",
                "ordinal": 1,
                "canonical_title": f"{track_id.replace('synth_', '').title()} Associate",
                "aliases": list(aliases or []),
                "is_synthetic": True,
            },
            {
                "level_id": f"{track_id}.b",
                "ordinal": 2,
                "canonical_title": f"Senior {track_id.replace('synth_', '').title()} Associate",
                "aliases": [],
                "is_synthetic": True,
            },
        ],
    }


def _interleaved(payload: Dict[str, Any], seed: int, synthetic: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Curated and synthetic tracks mixed, in a shuffled order."""
    rng = random.Random(seed)
    tracks = [dict(tr) for tr in payload["tracks"]] + [dict(tr) for tr in synthetic]
    rng.shuffle(tracks)
    return {"version": payload.get("version", "test"), "tracks": tracks}


def test_synthetic_rows_do_not_move_the_curated_indexes() -> None:
    """Curated index entries are identical whatever synthetic rows exist, and in what order."""
    load_taxonomy_from_json()
    curated_alias = _index_snapshot()
    curated_base = _base_snapshot()

    synthetic = [
        _synthetic_track("synth_legal"),
        _synthetic_track("synth_design"),
        _synthetic_track("synth_marketing"),
    ]

    for seed in (11, 12, 13):
        _parse_taxonomy_payload(_interleaved(_json_payload(), seed, synthetic))

        # The curated half of the alias index is untouched, key for key.
        with_synthetic = _index_snapshot()
        for key, level_id in curated_alias.items():
            assert with_synthetic[key] == level_id, f"curated key {key!r} moved at seed {seed}"

        # And the fuzzy pool is *exactly* the curated one -- synthetic levels are
        # excluded from it entirely, so it cannot even grow.
        assert _base_snapshot() == curated_base, f"base index changed at seed {seed}"

    load_taxonomy_from_json()


def test_repeated_loads_with_synthetic_rows_are_identical() -> None:
    """Same payload, different row order, byte-identical indexes -- including synthetic keys."""
    synthetic = [_synthetic_track("synth_legal"), _synthetic_track("synth_hr")]

    _parse_taxonomy_payload(_interleaved(_json_payload(), 21, synthetic))
    first_alias = _index_snapshot()
    first_ids = list(loader._LEVEL_BY_ID)

    for seed in (22, 23, 24):
        _parse_taxonomy_payload(_interleaved(_json_payload(), seed, synthetic))
        assert _index_snapshot() == first_alias, f"alias index diverged at seed {seed}"
        # Iteration order too, not just contents: _LEVEL_BY_ID order is what
        # every "first wins" decision downstream depends on.
        assert list(loader._LEVEL_BY_ID) == first_ids, f"level order diverged at seed {seed}"

    load_taxonomy_from_json()


def test_a_synthetic_alias_colliding_with_a_curated_one_loses(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """The incumbent keeps the key, and the clash is named rather than silently resolved.

    A synthesized title is an LLM's guess. If it claims a spelling a curated
    level already owns, the curated level must keep it -- otherwise one bad
    synthesis silently re-points an established alias for every user.
    """
    load_taxonomy_from_json()
    incumbent = lookup_level("Software Engineer")
    assert incumbent is not None
    assert not incumbent.is_synthetic

    colliding = [_synthetic_track("synth_legal", aliases=["Software Engineer", "SDE-1"])]

    for seed in (31, 32, 33):
        with caplog.at_level("WARNING", logger="app.taxonomy"):
            _parse_taxonomy_payload(_interleaved(_json_payload(), seed, colliding))

        hit = lookup_level("Software Engineer")
        assert hit is not None
        assert hit.level_id == incumbent.level_id, f"the synthetic alias won at seed {seed}"
        assert not hit.is_synthetic

        sde = lookup_level("SDE-1")
        assert sde is not None and not sde.is_synthetic

    assert any(
        "duplicate alias" in record.getMessage() and "synth_legal" in record.getMessage()
        for record in caplog.records
    ), "the collision was resolved silently"

    load_taxonomy_from_json()


def test_invalidate_taxonomy_cache_clears_every_index() -> None:
    load_taxonomy_from_json()
    assert loader._ALIAS_INDEX and loader._LEVEL_BY_ID and loader._ALIAS_BASE_INDEX

    invalidate_taxonomy_cache()
    assert loader._TAXONOMY is None
    assert loader._ALIAS_INDEX == {}
    assert loader._LEVEL_BY_ID == {}
    assert loader._ALIAS_BASE_INDEX == {}

    # A lookup after invalidation reloads rather than returning a stale miss.
    hit = lookup_level("SDE-1")
    assert hit is not None and hit.level_id == "product_ic_eng.sde_1"


# ---------------------------------------------------------------------------
# Taxonomy version stamp (provenance of a resolved level)
# ---------------------------------------------------------------------------


class FakeTaxonomyConn:
    """Just enough asyncpg surface for load_taxonomy_from_postgres."""

    def __init__(self, payload: Dict[str, Any], version: Any) -> None:
        self.payload = payload
        self.version = version
        self.meta_table_exists = version is not NO_META_TABLE

    async def fetch(self, sql: str, *_args: Any) -> List[Dict[str, Any]]:
        if "FROM role_tracks" in sql:
            return [
                {
                    "track_id": tr["track_id"],
                    "display_name": tr["display_name"],
                    "industry": tr.get("industry"),
                    "function": tr.get("function"),
                }
                for tr in self.payload["tracks"]
            ]
        if "FROM role_levels" in sql:
            return [
                {
                    "level_id": lv["level_id"],
                    "track_id": tr["track_id"],
                    "ordinal": lv["ordinal"],
                    "canonical_title": lv["canonical_title"],
                    "display_name": tr["display_name"],
                    "industry": tr.get("industry"),
                    "function": tr.get("function"),
                }
                for tr in self.payload["tracks"]
                for lv in tr["levels"]
            ]
        if "FROM role_aliases" in sql:
            return [
                {"level_id": lv["level_id"], "alias": alias}
                for tr in self.payload["tracks"]
                for lv in tr["levels"]
                for alias in (lv.get("aliases") or [])
            ]
        raise AssertionError(f"unexpected query: {sql}")

    async def fetchval(self, sql: str, *_args: Any) -> Any:
        assert "role_taxonomy_meta" in sql
        if not self.meta_table_exists:
            raise RuntimeError('relation "role_taxonomy_meta" does not exist')
        return self.version


NO_META_TABLE = object()


@pytest.mark.asyncio
async def test_postgres_load_stamps_the_recorded_version() -> None:
    """A resolved level is attributable to a revision, not to the word "postgres"."""
    conn = FakeTaxonomyConn(_json_payload(), "7")
    assert await loader.load_taxonomy_from_postgres(conn) is True
    assert loader.get_taxonomy()["version"] == "7"
    assert loader.get_taxonomy()["source"] == "postgres"
    load_taxonomy_from_json()


@pytest.mark.asyncio
async def test_version_mismatch_between_database_and_image_warns(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """The "green in CI, wrong on dev" shape: the DB was seeded from another revision."""
    conn = FakeTaxonomyConn(_json_payload(), "999")
    with caplog.at_level("WARNING", logger="app.taxonomy"):
        await loader.load_taxonomy_from_postgres(conn)
    assert any("taxonomy version mismatch" in r.getMessage() for r in caplog.records)
    load_taxonomy_from_json()


@pytest.mark.asyncio
async def test_missing_meta_table_falls_back_to_the_image_version() -> None:
    """A database predating 010_role_taxonomy_version.sql must still load."""
    conn = FakeTaxonomyConn(_json_payload(), NO_META_TABLE)
    assert await loader.load_taxonomy_from_postgres(conn) is True
    assert loader.get_taxonomy()["version"] == loader._json_version()
    load_taxonomy_from_json()


def test_json_load_carries_the_file_version() -> None:
    load_taxonomy_from_json()
    assert loader.get_taxonomy()["version"] == _json_payload()["version"]


# ---------------------------------------------------------------------------
# asyncpg Record.keys() is single-pass -- the loader must materialize it
# ---------------------------------------------------------------------------


class OneShotKeysRow(dict):
    """A dict that mimics asyncpg.Record.keys(): a fresh single-pass iterator.

    Also counts the calls. ``"x" in row.keys()`` is correct only while there is
    exactly one membership test per Record; the loader takes ``set(row.keys())``
    once so that a second optional column cannot silently break the first.
    """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.keys_calls = 0

    def keys(self) -> Any:  # type: ignore[override]
        self.keys_calls += 1
        return iter(list(super().keys()))


class OneShotKeysConn(FakeTaxonomyConn):
    """FakeTaxonomyConn whose rows carry the optional columns and one-shot keys."""

    def __init__(self, payload: Dict[str, Any]) -> None:
        super().__init__(payload, "7")
        self.rows: List[OneShotKeysRow] = []

    async def fetch(self, sql: str, *args: Any) -> List[Any]:
        plain = await super().fetch(sql, *args)
        if "FROM role_aliases" in sql:
            return plain
        extra: Dict[str, Any] = (
            {"is_synthetic": False, "ladder_kind": "management"}
            if "FROM role_tracks" in sql
            else {"is_synthetic": False, "seniority_rank": 42}
        )
        wrapped = [OneShotKeysRow({**row, **extra}) for row in plain]
        self.rows.extend(wrapped)
        return wrapped


@pytest.mark.asyncio
async def test_postgres_load_reads_optional_columns_with_single_pass_keys() -> None:
    conn = OneShotKeysConn(_json_payload())
    assert await loader.load_taxonomy_from_postgres(conn) is True

    # Exactly one keys() call per Record: the loader materializes the key set
    # rather than re-iterating the exhausted view for each optional column.
    assert conn.rows
    assert {r.keys_calls for r in conn.rows} == {1}

    tax = loader.get_taxonomy()
    tracks = tax["tracks"]
    assert tracks
    assert all(t["ladder_kind"] == "management" for t in tracks)
    assert all(lv["seniority_rank"] == 42 for t in tracks for lv in t["levels"])
    load_taxonomy_from_json()
