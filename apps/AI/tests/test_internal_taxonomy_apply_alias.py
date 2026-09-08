"""Applying an approved alias, including the cache invalidation that makes it real."""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.services.taxonomy import loader
from app.services.taxonomy.alias_writer import apply_alias
from app.services.taxonomy.loader import load_taxonomy_from_json, lookup_level


class FakeConn:
    """The two queries and one insert apply_alias makes, against in-memory rows."""

    def __init__(self, levels: List[str], aliases: Dict[str, str]) -> None:
        self.levels = set(levels)
        self.aliases = dict(aliases)  # alias_normalized -> level_id
        self.inserts: List[Tuple[str, str, str]] = []
        #: (level_id, alias, key, source) — source arrived with role synthesis,
        #: which reuses this function so the incumbent-owner refusal stays in one
        #: place. `inserts` keeps its original 3-tuple shape so the existing
        #: assertions below still read the same.
        self.inserts_with_source: List[Tuple[str, str, str, str]] = []

    async def fetchval(self, sql: str, *args: Any) -> Any:
        if "FROM role_levels" in sql:
            return 1 if args[0] in self.levels else None
        if "FROM role_aliases" in sql:
            return self.aliases.get(args[0])
        raise AssertionError(f"unexpected query: {sql}")

    async def execute(self, sql: str, *args: Any) -> str:
        assert "INSERT INTO role_aliases" in sql
        level_id, alias, key, source = args
        self.inserts.append((level_id, alias, key))
        self.inserts_with_source.append((level_id, alias, key, source))
        self.aliases.setdefault(key, level_id)
        return "INSERT 0 1"


@pytest.fixture(autouse=True)
def _taxonomy() -> None:
    load_taxonomy_from_json()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    get_settings.cache_clear()
    yield TestClient(app)
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_apply_alias_inserts_and_reports_the_key() -> None:
    conn = FakeConn(levels=["product_ic_eng.sde_2"], aliases={})
    result = await apply_alias(conn, level_id="product_ic_eng.sde_2", alias="Senior SDE")
    assert result.applied is True
    assert result.alias_key == "seniorsde"
    assert conn.inserts == [("product_ic_eng.sde_2", "Senior SDE", "seniorsde")]


@pytest.mark.asyncio
async def test_apply_alias_refuses_a_key_owned_by_another_level() -> None:
    conn = FakeConn(
        levels=["product_ic_eng.sde_2", "product_ic_eng.sde_3"],
        aliases={"staffengineer": "product_ic_eng.sde_3"},
    )
    result = await apply_alias(conn, level_id="product_ic_eng.sde_2", alias="Staff Engineer")
    assert result.applied is False
    assert result.collided_with == "product_ic_eng.sde_3"
    assert conn.inserts == []


@pytest.mark.asyncio
async def test_apply_alias_is_idempotent_for_the_same_level() -> None:
    conn = FakeConn(
        levels=["product_ic_eng.sde_3"],
        aliases={"staffengineer": "product_ic_eng.sde_3"},
    )
    result = await apply_alias(conn, level_id="product_ic_eng.sde_3", alias="Staff Engineer")
    assert result.applied is True
    assert result.collided_with is None


@pytest.mark.asyncio
async def test_apply_alias_rejects_an_unknown_level() -> None:
    conn = FakeConn(levels=["product_ic_eng.sde_1"], aliases={})
    result = await apply_alias(conn, level_id="does.not.exist", alias="Whatever")
    assert result.applied is False
    assert result.reason == "unknown level_id"
    assert conn.inserts == []


@pytest.mark.asyncio
async def test_apply_alias_busts_the_module_cache_in_the_same_process() -> None:
    """The trap this route exists to avoid: a written alias nobody can see.

    The loader keeps its indexes in module globals, so without invalidation the
    editorial loop would look closed while changing nothing until a restart.
    """
    load_taxonomy_from_json()
    assert loader._ALIAS_INDEX, "precondition: taxonomy loaded"

    conn = FakeConn(levels=["product_ic_eng.sde_2"], aliases={})
    await apply_alias(conn, level_id="product_ic_eng.sde_2", alias="Senior SDE")

    assert loader._ALIAS_INDEX == {}, "indexes must be dropped by the write"
    # And a lookup afterwards transparently reloads rather than failing.
    assert lookup_level("SDE-1") is not None


def test_apply_alias_route_requires_the_internal_key(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/apply-alias",
        json={"level_id": "product_ic_eng.sde_2", "alias": "Senior SDE"},
    )
    assert res.status_code == 401


def test_apply_alias_route_returns_the_result(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    conn = FakeConn(levels=["product_ic_eng.sde_2"], aliases={})

    class FakePool:
        def acquire(self):
            class Ctx:
                async def __aenter__(self_inner):
                    return conn

                async def __aexit__(self_inner, *_exc):
                    return False

            return Ctx()

    async def fake_get_pool():
        return FakePool()

    monkeypatch.setattr("app.routers.internal_taxonomy.get_pool", fake_get_pool)

    res = client.post(
        "/internal/taxonomy/apply-alias",
        headers={"X-Internal-Api-Key": "test-internal-key"},
        json={
            "level_id": "product_ic_eng.sde_2",
            "alias": "Senior SDE",
            "source": "editorial_queue",
            "proposal_id": 7,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["applied"] is True
    assert body["alias_key"] == "seniorsde"
    assert body["collided_with"] is None
    load_taxonomy_from_json()


@pytest.mark.asyncio
async def test_apply_alias_records_provenance_and_defaults_to_the_editorial_path() -> None:
    """`source` distinguishes an approved proposal from a synthesized level.

    The editorial route must keep writing 'editorial_queue' without passing the
    argument, or every previously written alias's provenance changes meaning.
    """
    conn = FakeConn(["product_ic_eng.sde_2"], {})
    await apply_alias(conn, level_id="product_ic_eng.sde_2", alias="Senior SDE")
    assert conn.inserts_with_source == [
        ("product_ic_eng.sde_2", "Senior SDE", "seniorsde", "editorial_queue")
    ]

    conn = FakeConn(["synth_legal.jla"], {})
    await apply_alias(
        conn, level_id="synth_legal.jla", alias="Junior Legal Associate", source="llm_synthesis"
    )
    assert conn.inserts_with_source[0][3] == "llm_synthesis"
    load_taxonomy_from_json()
