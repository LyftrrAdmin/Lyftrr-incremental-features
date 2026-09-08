"""Tests for internal taxonomy resolve endpoint."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json


@pytest.fixture(autouse=True)
def _load_taxonomy() -> None:
    load_taxonomy_from_json()
    load_role_level_skills_from_json()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    get_settings.cache_clear()
    return TestClient(app)


def test_resolve_profile_roles_requires_key(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/resolve-profile-roles",
        json={"current_role": "SDE-1", "target_role": "Staff Engineer", "skill_keys": []},
    )
    assert res.status_code == 401


def test_resolve_profile_roles_sde1_to_staff(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/resolve-profile-roles",
        headers={"X-Internal-Api-Key": "test-internal-key"},
        json={
            "current_role": "SDE-1",
            "target_role": "Staff Engineer",
            "skill_keys": [],
            "years_experience": 3,
            "resolve_target": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["current"]["level_id"] == "product_ic_eng.sde_1"
    assert body["target"]["track_id"] == "product_ic_eng"
    assert body["target"]["ordinal"] >= 3


def test_propose_alias_unresolved(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/propose-alias",
        headers={"X-Internal-Api-Key": "test-internal-key"},
        json={"title": "Chief Banana Officer", "skill_keys": []},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] in ("propose_level", "none", "add_alias")


# ---------------------------------------------------------------------------
# T11 / T12 -- the async synthesis stage on the current leg
#
# Synthesis is a stage *after* the resolver, not a tier inside it. These tests
# hold that line: the resolver's own results are untouched, only an unresolved
# current leg can trigger synthesis, both flags are required, and the target leg
# is never eligible.
#
# The flags are set through the environment and `get_settings.cache_clear()`
# rather than by patching a module's `get_settings` name. Two modules read the
# flag -- the router and role_synthesis -- and patching one name leaves the
# other reading the real value, which is exactly how the first version of these
# tests fooled itself. Going through the environment also means what is under
# test is the real kill switch, which is an env change in production.
#
# The end-to-end cases run the real route against a real Postgres. Export the
# same DSN as tests/test_role_synthesis.py; without it they skip.
# ---------------------------------------------------------------------------

import asyncio
import json
import os
from typing import Any, Dict, Iterator, List
from unittest.mock import patch

from app.internal_taxonomy_schemas import ResolvedLevelDTO
from app.services.taxonomy import role_synthesis

RESOLVE_URL = "/internal/taxonomy/resolve-profile-roles"
KEY_HEADER = {"X-Internal-Api-Key": "test-internal-key"}
UNCOVERED_TITLE = "Junior Legal Associate"


def _synthesis_payload() -> Dict[str, Any]:
    keys = [
        "communication",
        "critical_thinking",
        "collaboration",
        "contract_drafting",
        "legal_research",
    ]
    return {
        "canonical_title": "Junior Legal Associate",
        "function_slug": "legal",
        "industry": "Legal Services",
        "ordinal_hint": 1,
        "skills": [
            {
                "skill_key": key,
                "label": key.replace("_", " ").title(),
                "importance": "core" if i < 3 else "nice_to_have",
                "min_proficiency": 1,
            }
            for i, key in enumerate(keys)
        ],
        "rationale": "Entry-level associate.",
    }


class CountingProvider:
    """Returns a valid synthesis and counts how many times it was asked."""

    def __init__(self) -> None:
        self.calls = 0

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        self.calls += 1
        return json.dumps(_synthesis_payload())


class SlowProvider:
    def __init__(self, delay: float = 5.0) -> None:
        self.calls = 0
        self.delay = delay

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        self.calls += 1
        await asyncio.sleep(self.delay)
        return json.dumps(_synthesis_payload())


class BrokenProvider:
    def __init__(self) -> None:
        self.calls = 0

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        self.calls += 1
        raise RuntimeError("provider down")


@pytest.fixture
def synthesis_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """A client whose whole process has synthesis switched on, via the env."""
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    monkeypatch.setenv("ROLE_SYNTHESIS_ENABLED", "true")
    get_settings.cache_clear()
    yield TestClient(app)
    get_settings.cache_clear()


def test_the_dto_accepts_the_new_method() -> None:
    """T11: both Literal unions carry it, so serialization at the boundary works."""
    dto = ResolvedLevelDTO(
        level_id="synth_legal.junior_legal_associate",
        track_id="synth_legal",
        ordinal=1,
        canonical_title="Junior Legal Associate",
        confidence="low",
        method="llm_synthesized",
        score=0.0,
    )
    assert dto.model_dump()["method"] == "llm_synthesized"
    assert json.loads(dto.model_dump_json())["method"] == "llm_synthesized"


def test_an_unknown_role_without_the_request_flag_stays_unresolved(
    synthesis_client: TestClient,
) -> None:
    """allow_synthesis defaults to False, so an un-updated caller behaves as today."""
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={"current_role": UNCOVERED_TITLE, "target_role": "", "skill_keys": []},
        )
    assert res.status_code == 200
    assert res.json()["current"] is None
    assert provider.calls == 0


def test_the_setting_off_blocks_synthesis_even_when_the_caller_asks(
    client: TestClient,
) -> None:
    """Both conditions are required, and the setting is the one that ships off.

    Uses the plain `client` fixture, i.e. ROLE_SYNTHESIS_ENABLED unset.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": [],
                "allow_synthesis": True,
            },
        )
    assert res.status_code == 200
    assert res.json()["current"] is None
    assert provider.calls == 0


# --- end to end through the real route, against a real Postgres --------------


def _dsn() -> str:
    dsn = os.environ.get("ROLE_SYNTHESIS_TEST_DSN", "").strip()
    if not dsn:
        pytest.skip("ROLE_SYNTHESIS_TEST_DSN not set")
    return dsn


class RealPool:
    """A pool that hands the route a real connection, opened per acquire."""

    def __init__(self, dsn: str) -> None:
        self.dsn = dsn

    def acquire(self) -> Any:
        dsn = self.dsn

        class Ctx:
            async def __aenter__(self) -> Any:
                import asyncpg

                self.conn = await asyncpg.connect(dsn, timeout=5)
                return self.conn

            async def __aexit__(self, *_exc: Any) -> bool:
                await self.conn.close()
                return False

        return Ctx()


async def _clean(dsn: str) -> None:
    import asyncpg

    conn = await asyncpg.connect(dsn, timeout=5)
    try:
        await conn.execute("DELETE FROM role_level_synthesis")
        await conn.execute("DELETE FROM role_aliases WHERE source = 'llm_synthesis'")
        await conn.execute("DELETE FROM role_level_skills WHERE source = 'llm_synthesis'")
        await conn.execute("DELETE FROM role_levels WHERE is_synthetic")
        await conn.execute("DELETE FROM role_tracks WHERE is_synthetic")
        await conn.execute("DELETE FROM skills WHERE verified = false")
    finally:
        await conn.close()


@pytest.fixture
def real_db_route(monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
    """Point the route's pool at the scratch database, and clean up after.

    The taxonomy caches are restored on the way out because the synthesis path
    deliberately invalidates them and reloads from Postgres, and the rest of the
    suite expects the JSON catalog.
    """
    dsn = _dsn()

    async def fake_get_pool() -> Any:
        return RealPool(dsn)

    monkeypatch.setattr("app.routers.internal_taxonomy.get_pool", fake_get_pool)

    # Skip, don't error, when the DSN is set but nothing is listening -- the
    # scratch database lives in Docker and Docker is not always running. An
    # unreachable database is a missing prerequisite, not a failing test.
    try:
        asyncio.run(_clean(dsn))
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"scratch Postgres unreachable: {type(exc).__name__}")
    try:
        yield dsn
    finally:
        asyncio.run(_clean(dsn))
        load_taxonomy_from_json()
        load_role_level_skills_from_json()


def test_an_uncovered_title_is_synthesized_and_returned_as_an_ordinary_leg(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": ["communication"],
                "years_experience": 2,
                "industry": "Legal",
                "professional_function": "Legal",
                "allow_synthesis": True,
                "resolve_target": False,
                "user_id": "11111111-1111-1111-1111-111111111111",
            },
        )

    assert res.status_code == 200
    current = res.json()["current"]
    assert current is not None
    assert current["level_id"] == "synth_legal.junior_legal_associate"
    assert current["track_id"] == "synth_legal"
    assert current["method"] == "llm_synthesized"
    assert current["confidence"] == "low"
    assert current["score"] == 0.0
    assert provider.calls == 1
    # The user id was used for the cap and attribution; it does not come back.
    assert "user_id" not in current


def test_the_second_resolution_hits_tier_one_with_no_llm_call(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    """The alias row *is* the cache. Second user, same title, zero LLM calls.

    This is also what proves the write is visible to the running process: a bare
    cache invalidation would send the loader back to the JSON file baked into
    the image, which contains no synthetic rows, and this would come back
    `llm_synthesized` a second time.
    """
    provider = CountingProvider()
    payload = {
        "current_role": UNCOVERED_TITLE,
        "target_role": "",
        "skill_keys": ["communication"],
        "years_experience": 2,
        "allow_synthesis": True,
        "resolve_target": False,
        "user_id": "11111111-1111-1111-1111-111111111111",
    }
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        first = synthesis_client.post(RESOLVE_URL, headers=KEY_HEADER, json=payload)
        assert first.status_code == 200
        assert first.json()["current"]["method"] == "llm_synthesized"
        assert provider.calls == 1

        second = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={**payload, "user_id": "22222222-2222-2222-2222-222222222222"},
        )

    assert second.status_code == 200
    current = second.json()["current"]
    assert current is not None
    assert current["level_id"] == "synth_legal.junior_legal_associate"
    # The plan's T12 says this comes back `alias_exact`. It comes back
    # `alias_plus_skill` when the request carries skill keys, because phase 1
    # reports an exact alias hit that skills corroborate under that name. Both
    # are tier-1 alias resolutions and neither touches an LLM, which is the
    # property that matters; see the no-skills case below for a bare
    # `alias_exact`.
    assert current["method"] in ("alias_exact", "alias_plus_skill"), current["method"]
    assert current["method"] != "llm_synthesized"
    assert provider.calls == 1, "the second request called the provider"


def test_the_second_resolution_without_skills_is_a_bare_alias_exact(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    provider = CountingProvider()
    payload = {
        "current_role": UNCOVERED_TITLE,
        "target_role": "",
        "skill_keys": [],
        "allow_synthesis": True,
        "resolve_target": False,
    }
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        first = synthesis_client.post(RESOLVE_URL, headers=KEY_HEADER, json=payload)
        assert first.json()["current"]["method"] == "llm_synthesized"
        second = synthesis_client.post(RESOLVE_URL, headers=KEY_HEADER, json=payload)

    assert second.json()["current"]["method"] == "alias_exact"
    assert provider.calls == 1


def test_the_target_leg_is_never_synthesized(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    """An aspirational goal must stay null, or the Reality Check scores it against the user.

    "VP Engineering" is deliberately absent from this list: it resolves on the
    target leg today for reasons that predate this work, pinned by
    test_role_synthesis_isolation.test_known_phase1_gap_leadership_titles_containing_engineer.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        for title in ("CTO", "CEO", "CFO", "Chief Banana Officer"):
            res = synthesis_client.post(
                RESOLVE_URL,
                headers=KEY_HEADER,
                json={
                    "current_role": "SDE-1",
                    "target_role": title,
                    "skill_keys": ["python"],
                    "years_experience": 5,
                    "allow_synthesis": True,
                    "resolve_target": True,
                },
            )
            assert res.status_code == 200, title
            assert res.json()["target"] is None, f"{title} resolved on the target leg"

    # The current leg resolved on tier 1, so nothing was synthesized at all.
    assert provider.calls == 0


def test_a_resolved_current_leg_is_never_overridden_by_synthesis(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": "",
                "skill_keys": [],
                "allow_synthesis": True,
                "resolve_target": False,
            },
        )
    body = res.json()
    assert body["current"]["level_id"] == "product_ic_eng.sde_1"
    assert body["current"]["method"] != "llm_synthesized"
    assert provider.calls == 0


def test_a_timeout_degrades_to_an_unresolved_leg(
    monkeypatch: pytest.MonkeyPatch, real_db_route: str
) -> None:
    """Bounded by role_synthesis_timeout_seconds, inside the backend's own 15 s fetch timeout."""
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    monkeypatch.setenv("ROLE_SYNTHESIS_ENABLED", "true")
    monkeypatch.setenv("ROLE_SYNTHESIS_TIMEOUT_SECONDS", "0.25")
    get_settings.cache_clear()
    try:
        provider = SlowProvider()
        with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
            res = TestClient(app).post(
                RESOLVE_URL,
                headers=KEY_HEADER,
                json={
                    "current_role": UNCOVERED_TITLE,
                    "target_role": "",
                    "skill_keys": [],
                    "allow_synthesis": True,
                    "resolve_target": False,
                },
            )
        assert res.status_code == 200, "a timeout must not become a 500"
        assert res.json()["current"] is None
        assert provider.calls == 1
    finally:
        get_settings.cache_clear()


def test_a_provider_failure_degrades_instead_of_erroring(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    provider = BrokenProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": [],
                "allow_synthesis": True,
                "resolve_target": False,
            },
        )
    assert res.status_code == 200
    assert res.json()["current"] is None
    assert provider.calls == 1


def test_a_stage_failure_emits_a_countable_event(
    synthesis_client: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: Any
) -> None:
    """A degradation nobody can count looks identical to the feature being off.

    Found on dev: the write failed on a missing column, the router logged a
    traceback, and `taxonomy.synthesis.failed` stayed at zero -- which is the
    event the runbook's failure-rate alert reads.
    """
    import logging

    async def boom_pool() -> Any:
        raise RuntimeError("pool exploded")

    monkeypatch.setattr("app.routers.internal_taxonomy.get_pool", boom_pool)

    with caplog.at_level(logging.INFO, logger="app.routers.internal_taxonomy"):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": [],
                "allow_synthesis": True,
                "resolve_target": False,
            },
        )

    assert res.status_code == 200, "a stage failure must not become a 500"
    assert res.json()["current"] is None

    events = []
    for record in caplog.records:
        try:
            events.append(json.loads(record.getMessage())["event"])
        except Exception:
            continue
    assert "taxonomy.synthesis.failed" in events, events
