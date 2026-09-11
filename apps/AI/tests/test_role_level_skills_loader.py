"""Expectation cache lifecycle: the source of truth must survive being read.

``role_level_skills_source`` defaults to ``postgres``, and the resolver used to
call ``load_role_level_skills_from_json()`` on every ranking invocation. That
made the setting inert for resolution -- the rows the service was configured to
resolve against were replaced by the file baked into the image, on every single
call, silently. These tests pin the fix, and they are also what stops a
synthesized level's expectations from becoming invisible the moment anything
ranks.
"""

from __future__ import annotations

from typing import Any, Dict, List
from unittest.mock import patch

import pytest

from app.services.taxonomy import role_level_skills_loader as skills_loader
from app.services.taxonomy.role_level_skills_loader import (
    invalidate_role_level_skills_cache,
    load_role_level_skills_from_json,
    load_role_level_skills_from_postgres,
    reload_role_level_skills,
)
from app.services.taxonomy.role_resolution import _rank_levels_by_skills

# A key that exists in no committed JSON file, so its presence in the cache can
# only mean "the Postgres load is still what we are reading".
POSTGRES_ONLY_KEY = "statute_research_postgres_only"
SEEDED_LEVEL_ID = "product_ic_eng.sde_1"


class RowsConn:
    """Returns one fixed row set for role_level_skills, asyncpg-shaped."""

    def __init__(self, rows: List[Dict[str, Any]]) -> None:
        self.rows = rows
        self.calls = 0

    async def fetch(self, _sql: str, *_args: Any) -> List[Dict[str, Any]]:
        self.calls += 1
        return self.rows


def _postgres_rows() -> List[Dict[str, Any]]:
    return [
        {
            "level_id": SEEDED_LEVEL_ID,
            "skill_key": POSTGRES_ONLY_KEY,
            "importance": "core",
            "min_proficiency": 1,
        },
        {
            "level_id": SEEDED_LEVEL_ID,
            "skill_key": "python",
            "importance": "core",
            "min_proficiency": 2,
        },
    ]


@pytest.fixture(autouse=True)
def restore_json_cache() -> Any:
    """Leave the module cache as the rest of the suite expects to find it."""
    yield
    load_role_level_skills_from_json()


@pytest.mark.asyncio
async def test_postgres_expectations_survive_repeated_ranking() -> None:
    """The defect, stated as a test: three ranking calls must not reload JSON."""
    conn = RowsConn(_postgres_rows())
    assert await load_role_level_skills_from_postgres(conn) is True
    assert POSTGRES_ONLY_KEY in skills_loader.level_skill_keys(SEEDED_LEVEL_ID)

    for attempt in range(3):
        _rank_levels_by_skills(
            frozenset({"python", POSTGRES_ONLY_KEY}),
            years_experience=3,
        )
        assert POSTGRES_ONLY_KEY in skills_loader.level_skill_keys(SEEDED_LEVEL_ID), (
            f"the Postgres load was clobbered by ranking call {attempt + 1}"
        )

    # And the cache is still *only* what Postgres returned -- not JSON merged in.
    assert set(skills_loader.all_levels_with_skills()) == {SEEDED_LEVEL_ID}


@pytest.mark.asyncio
async def test_ranking_can_actually_see_postgres_only_expectations() -> None:
    """Not just present in the dict -- reachable by the thing that ranks."""
    conn = RowsConn(_postgres_rows())
    assert await load_role_level_skills_from_postgres(conn) is True

    ranked = _rank_levels_by_skills(
        frozenset({"python", POSTGRES_ONLY_KEY}),
        years_experience=3,
    )
    assert [level.level_id for level, _raw, _rank in ranked] == [SEEDED_LEVEL_ID]
    assert ranked[0][1] > 0


def test_reload_with_json_source_is_unchanged() -> None:
    """With source=json, behaviour is byte-identical to before the fix."""
    invalidate_role_level_skills_cache()
    with patch.object(skills_loader, "get_settings") as settings:
        settings.return_value.role_level_skills_source = "json"
        # Empty means "use the default path"; a MagicMock here would be read as
        # a path and quietly load nothing.
        settings.return_value.role_level_skills_json_path = ""
        reload_role_level_skills()
    assert skills_loader._LEVEL_SKILLS, "json source must repopulate the cache"
    assert SEEDED_LEVEL_ID in skills_loader.all_levels_with_skills()


@pytest.mark.asyncio
async def test_reload_with_postgres_source_does_not_reload_json() -> None:
    """It drops the cache instead, so the next async load repopulates it.

    Reloading JSON here would be the same defect one level up: a caller asking
    for a refresh would get the image's file rather than the configured source.
    """
    conn = RowsConn(_postgres_rows())
    assert await load_role_level_skills_from_postgres(conn) is True

    with patch.object(skills_loader, "get_settings") as settings:
        settings.return_value.role_level_skills_source = "postgres"
        reload_role_level_skills()

    assert skills_loader._LEVEL_SKILLS == {}


def test_invalidate_clears_the_cache_and_the_next_read_reloads() -> None:
    load_role_level_skills_from_json()
    assert skills_loader._LEVEL_SKILLS

    invalidate_role_level_skills_cache()
    assert skills_loader._LEVEL_SKILLS == {}

    # A read after invalidation reloads rather than returning an empty tuple.
    assert skills_loader.get_level_skill_expectations(SEEDED_LEVEL_ID)
