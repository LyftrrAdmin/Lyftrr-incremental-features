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
import logging
import os
import time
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


# --- phase 3: the target leg, for the questionnaire only ---------------------

TARGET_TITLE = "Chief Legal Officer"


@pytest.fixture
def target_synthesis_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """Both kill switches on: phase 2's and phase 3's."""
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    monkeypatch.setenv("ROLE_SYNTHESIS_ENABLED", "true")
    monkeypatch.setenv("ROLE_SYNTHESIS_TARGET_ENABLED", "true")
    get_settings.cache_clear()
    yield TestClient(app)
    get_settings.cache_clear()


def test_target_synthesis_without_the_request_flag_is_off(
    target_synthesis_client: TestClient,
) -> None:
    """allow_target_synthesis defaults False, so an un-updated caller is unaffected.

    Deliberately separate from allow_synthesis: widening that field would have
    switched target synthesis on for every existing caller.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": TARGET_TITLE,
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["questionnaire_target"] is None
    assert body["target"] is None
    assert provider.calls == 0


def test_target_synthesis_with_the_setting_off_is_off(
    synthesis_client: TestClient,
) -> None:
    """Both conditions required. `synthesis_client` leaves TARGET_ENABLED unset."""
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": TARGET_TITLE,
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200
    assert res.json()["questionnaire_target"] is None
    assert provider.calls == 0


def test_an_empty_target_role_synthesizes_nothing(
    target_synthesis_client: TestClient,
) -> None:
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": "   ",
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200
    assert res.json()["questionnaire_target"] is None
    assert provider.calls == 0


def test_the_target_leg_reaches_questionnaire_target_and_never_target(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """Invariant I1, at the boundary that decides it.

    An aspirational title now yields a level -- but only for the questionnaire.
    `target` stays null, because the Reality Check scores the user's goal against
    `resolved_target_level_id` and a synthesized level there would score the goal
    against a level the user already holds.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": TARGET_TITLE,
                "skill_keys": ["python"],
                "years_experience": 5,
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
                "user_id": "11111111-1111-1111-1111-111111111111",
            },
        )

    assert res.status_code == 200
    body = res.json()

    # I1: the trajectory leg is untouched.
    assert body["target"] is None, "a synthesized level leaked into the trajectory target"

    qt = body["questionnaire_target"]
    assert qt is not None
    assert qt["method"] == "llm_synthesized"
    assert qt["confidence"] == "low"
    assert qt["score"] == 0.0
    assert qt["track_id"].startswith("synth_")

    # The current leg resolved on tier 1, so exactly one synthesis happened.
    assert body["current"] is not None
    assert body["current"]["method"] != "llm_synthesized"
    assert provider.calls == 1


def test_the_provenance_row_records_the_target_origin(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """T11: the editorial queue can be triaged target-first."""
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": TARGET_TITLE,
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200

    async def _read() -> List[Any]:
        import asyncpg

        conn = await asyncpg.connect(real_db_route, timeout=5)
        try:
            return await conn.fetch(
                "SELECT normalized_title, synthesis_origin FROM role_level_synthesis"
            )
        finally:
            await conn.close()

    rows = asyncio.run(_read())
    assert len(rows) == 1
    assert rows[0]["synthesis_origin"] == "target"


def test_a_target_stage_failure_degrades_and_stays_countable(
    target_synthesis_client: TestClient,
    real_db_route: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A broken provider must not 500, and must not fail silently either.

    Note where the failure is actually caught: `synthesize_level` handles a
    provider error itself and emits `taxonomy.synthesis.failed
    reason=provider_error` at WARNING, then returns None. The router's own
    `reason=stage_error` branch is for everything *outside* that call -- a failed
    write, a dead pool. So the assertion here is on the countable event, not on
    which of the two layers produced it. Either way the requirement is the same:
    the degradation is visible in a counter, because a degradation nobody can
    count is indistinguishable from the feature being switched off.
    """
    provider = BrokenProvider()
    caplog.set_level(logging.WARNING)
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": TARGET_TITLE,
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200
    assert res.json()["questionnaire_target"] is None
    # The current leg is unaffected by the target leg's failure.
    assert res.json()["current"] is not None
    failures = [
        r.getMessage()
        for r in caplog.records
        if "taxonomy.synthesis.failed" in r.getMessage()
    ]
    assert failures, "the target-leg failure was not counted anywhere"
    # And it names the leg's own title, so the two legs are distinguishable in
    # aggregate rather than being one undifferentiated failure rate.
    assert any("chieflegalofficer" in m for m in failures)
    assert provider.calls >= 1


# --- phase 3 T9/T10: concurrency, one reload, dedupe ------------------------

UNCOVERED_TARGET_TITLE = "Regional Compliance Director"


class DistinctSlowProvider:
    """A valid synthesis per call, each a *different* level, after a delay.

    Distinct canonical titles matter: two legs that synthesized to the same
    canonical title would write the same level_id and the test would be
    measuring conflict handling instead of concurrency.
    """

    def __init__(self, delay: float = 0.6) -> None:
        self.calls = 0
        self.delay = delay

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        # Capture the sequence number BEFORE awaiting. Reading self.calls after
        # the sleep gives both concurrent callers the same value -- which is
        # itself evidence that they overlap, but it makes for a useless mock.
        self.calls += 1
        n = self.calls
        await asyncio.sleep(self.delay)
        payload = _synthesis_payload()
        payload["canonical_title"] = f"Synthesized Role {n}"
        return json.dumps(payload)


def test_two_legs_run_concurrently_not_sequentially(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """T9: two-leg wall clock is about one synthesis, not two.

    This is not a micro-optimisation. Sequential legs at phase 2's measured p95
    (10.1 s each) exceed the backend's fetch abort, and the abort discards the
    response *after* the AI service has already committed both levels -- the
    worst failure shape available, because the work is done and thrown away.
    """
    delay = 0.6
    provider = DistinctSlowProvider(delay=delay)
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        started = time.perf_counter()
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": UNCOVERED_TARGET_TITLE,
                "skill_keys": ["communication"],
                "years_experience": 4,
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
        elapsed = time.perf_counter() - started

    assert res.status_code == 200
    body = res.json()
    assert body["current"] is not None
    assert body["current"]["method"] == "llm_synthesized"
    assert body["questionnaire_target"] is not None
    assert body["questionnaire_target"]["method"] == "llm_synthesized"
    # Still two distinct levels, and still not in the trajectory leg.
    assert body["current"]["level_id"] != body["questionnaire_target"]["level_id"]
    assert body["target"] is None
    assert provider.calls == 2

    # Sequential would be >= 2 * delay. Allow generous headroom for the DB work
    # either side of the sleeps; the point is to catch a return to sequential
    # awaits, not to benchmark.
    assert elapsed < delay * 1.8, f"two legs took {elapsed:.2f}s, delay={delay}s"


def test_the_taxonomy_is_reloaded_once_per_request_not_once_per_leg(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """T9: concurrent reloads race, and the loser leaves a committed level invisible.

    Each reload rebuilds the module-global indexes from its own snapshot, so a
    reload that reads before the other leg commits and writes after it finishes
    silently drops that level until the process restarts.
    """
    from app.services.taxonomy import loader as loader_mod

    real = loader_mod.load_taxonomy_from_postgres
    calls = {"n": 0}

    async def counting(conn: Any) -> bool:
        calls["n"] += 1
        return await real(conn)

    provider = DistinctSlowProvider(delay=0.05)
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        with patch.object(loader_mod, "load_taxonomy_from_postgres", counting):
            res = target_synthesis_client.post(
                RESOLVE_URL,
                headers=KEY_HEADER,
                json={
                    "current_role": UNCOVERED_TITLE,
                    "target_role": UNCOVERED_TARGET_TITLE,
                    "skill_keys": ["communication"],
                    "allow_synthesis": True,
                    "allow_target_synthesis": True,
                    "resolve_target": True,
                },
            )

    assert res.status_code == 200
    assert provider.calls == 2, "both legs should have synthesized"
    assert calls["n"] == 1, f"taxonomy reloaded {calls['n']} times for one request"


def test_identical_normalized_titles_synthesize_once(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """T10: one title, one synthesis -- even when both legs name it.

    Without the dedupe the two stages contend on the same
    pg_advisory_xact_lock(hashtext(normalized_title)) and serialize on each
    other for a full synthesis, which is exactly the wall clock T9 removed.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                # Same title, different casing and punctuation: normalize_role_token
                # collapses both to "juniorlegalassociate".
                "current_role": UNCOVERED_TITLE,
                "target_role": "  junior legal-associate  ",
                "skill_keys": ["communication"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )

    assert res.status_code == 200
    body = res.json()
    assert provider.calls == 1, f"{provider.calls} syntheses for one normalized title"

    # Both legs still get an answer, and it is the same level.
    assert body["current"] is not None
    assert body["questionnaire_target"] is not None
    assert body["current"]["level_id"] == body["questionnaire_target"]["level_id"]
    assert body["target"] is None

    async def _rows() -> List[Any]:
        import asyncpg

        conn = await asyncpg.connect(real_db_route, timeout=5)
        try:
            return await conn.fetch("SELECT normalized_title FROM role_level_synthesis")
        finally:
            await conn.close()

    assert len(asyncio.run(_rows())) == 1


def test_a_synthesized_target_does_not_leak_into_target_on_the_second_call(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """I1 on the SECOND call, which is where it is actually at risk.

    The first call synthesizes and writes a `role_aliases` row for the target
    title. Synthetic levels stay out of the fuzzy and skills-ranking pools, but
    exact normalized alias lookup is deliberately left reachable -- that alias
    row *is* the synthesis cache. So on the next call the resolver resolves the
    aspirational title on tier 1, and if `target` is filled from the resolver
    result unconditionally, the trajectory silently starts scoring the user's
    goal against a level nobody holds.
    """
    payload = {
        "current_role": "SDE-1",
        "target_role": TARGET_TITLE,
        "skill_keys": ["python"],
        "years_experience": 5,
        "allow_synthesis": True,
        "allow_target_synthesis": True,
        "resolve_target": True,
    }
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        first = target_synthesis_client.post(RESOLVE_URL, headers=KEY_HEADER, json=payload)
        assert first.status_code == 200
        assert first.json()["questionnaire_target"] is not None
        assert first.json()["target"] is None

        second = target_synthesis_client.post(RESOLVE_URL, headers=KEY_HEADER, json=payload)

    assert second.status_code == 200
    body = second.json()
    assert body["questionnaire_target"] is not None, "the cache should still serve the questionnaire"
    assert body["target"] is None, (
        "a synthesized aspirational level reached resolved_target_level_id on the "
        "second call -- the trajectory would score the goal against it"
    )
    # And the alias is the cache: no second model call.
    assert provider.calls == 1


def test_phase2_regression_a_synthetic_current_level_can_leak_into_the_target_leg(
    synthesis_client: TestClient, real_db_route: str
) -> None:
    """Is the second-call leak phase-3's fault, or was it already there?

    Phase 2 never synthesizes the target leg, so it reasoned that
    `resolved_target_level_id` can never hold a synthetic level. But synthesis
    writes a `role_aliases` row, and exact normalized alias lookup is reachable
    by design -- for either leg. So a user whose *current* role was synthesized,
    who then names that same title as a target, resolves the target onto the
    synthetic level with no phase-3 code involved at all.

    Uses `synthesis_client`, i.e. ROLE_SYNTHESIS_TARGET_ENABLED unset and
    allow_target_synthesis absent: pure phase-2 behaviour.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        # Phase 2: synthesize the CURRENT leg only.
        first = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": ["communication"],
                "allow_synthesis": True,
                "resolve_target": False,
            },
        )
        assert first.status_code == 200
        assert first.json()["current"] is not None

        # A different user now names that title as their GOAL.
        second = synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": UNCOVERED_TITLE,
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "resolve_target": True,
            },
        )

    assert second.status_code == 200
    assert second.json()["target"] is None, (
        "PHASE 2 DEFECT: a synthetic level reached the trajectory target leg "
        "with no phase-3 code involved"
    )


def test_a_curated_target_serves_both_legs_with_no_synthesis(
    target_synthesis_client: TestClient,
) -> None:
    """Ladder tier 1: a curated target is the trajectory target AND the questionnaire's.

    No model call, because nothing needed synthesizing. This is the common case
    and it must stay free.
    """
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": "Engineering Manager",
                "skill_keys": ["python"],
                "years_experience": 5,
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": True,
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["target"] is not None
    assert body["questionnaire_target"] is not None
    # Same level, and it is curated -- so the trajectory keeps it.
    assert body["target"]["level_id"] == body["questionnaire_target"]["level_id"]
    assert body["target"]["method"] != "llm_synthesized"
    assert provider.calls == 0


def test_a_lifter_resolving_no_target_gets_neither_leg(
    target_synthesis_client: TestClient,
) -> None:
    """resolve_target=False must not acquire a questionnaire target by accident."""
    provider = CountingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE-1",
                "target_role": "Engineering Manager",
                "skill_keys": ["python"],
                "allow_synthesis": True,
                "allow_target_synthesis": True,
                "resolve_target": False,
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["target"] is None
    assert body["questionnaire_target"] is None
    assert provider.calls == 0


# --- the prompt the target leg actually sends -------------------------------


class PromptCapturingProvider:
    """Records the messages it was asked to complete.

    Every other provider double in this file ignores the prompt and returns a
    fixed payload, which is why they could not catch the defect this class
    exists for: the target leg was being handed the user's *current* industry,
    function, experience band and skill list, and the model dutifully
    synthesized the role the user already had instead of the one they were
    aiming at.
    """

    def __init__(self) -> None:
        self.calls: List[List[dict]] = []

    async def complete(self, messages: List[dict], **_kwargs: object) -> str:
        self.calls.append(messages)
        return json.dumps(_synthesis_payload())

    @property
    def last_text(self) -> str:
        return "\n".join(
            str(m.get("content", "")) for m in self.calls[-1]
        )


def test_the_target_prompt_carries_the_goal_title_and_none_of_the_current_role(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """A career switcher's target must not be synthesized from their current job.

    This is the central case for the whole phase: someone leaving engineering
    for fashion. If the prompt says "Professional function: Software
    Engineering" and lists python/react/system_design, the title is outvoted
    four to one and the result is an engineering level -- which is the exact
    opposite of a readiness check for the goal.
    """
    provider = PromptCapturingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": "SDE",
                "target_role": "Fashion Designer",
                "skill_keys": ["python", "react", "system_design"],
                "years_experience": 4,
                "industry": "Technology",
                "professional_function": "Software Engineering",
                "resolve_target": True,
                "allow_synthesis": True,
                "allow_target_synthesis": True,
            },
        )

    assert res.status_code == 200
    assert len(provider.calls) == 1, "the target leg should have synthesized once"
    text = provider.last_text

    # The goal is named.
    assert "Role title: Fashion Designer" in text

    # And none of the current role leaks in.
    assert "Software Engineering" not in text
    assert "Industry: Technology" not in text
    for skill in ("python", "react", "system_design"):
        assert f"Skills the user listed: {skill}" not in text
    assert "Skills the user listed: none" in text
    assert "Experience band: unknown" in text

    # The catalog grounding survives -- dropping the user's skills must not cost
    # the model its list of real skill keys.
    assert "Known skill catalog" in text


def test_the_current_prompt_still_carries_the_full_context(
    target_synthesis_client: TestClient, real_db_route: str
) -> None:
    """The other half of the same rule: phase 2's behaviour is unchanged.

    For the leg describing the job the user actually holds, industry, function,
    experience and skills corroborate the title and measurably improve the
    synthesis. Only the target leg drops them.
    """
    provider = PromptCapturingProvider()
    with patch.object(role_synthesis, "get_chat_provider", return_value=provider):
        res = target_synthesis_client.post(
            RESOLVE_URL,
            headers=KEY_HEADER,
            json={
                "current_role": UNCOVERED_TITLE,
                "target_role": "",
                "skill_keys": ["communication", "critical_thinking"],
                "years_experience": 2,
                "industry": "Legal Services",
                "professional_function": "Legal",
                "resolve_target": False,
                "allow_synthesis": True,
                "allow_target_synthesis": True,
            },
        )

    assert res.status_code == 200
    assert len(provider.calls) == 1
    text = provider.last_text
    assert f"Role title: {UNCOVERED_TITLE}" in text
    assert "Industry: Legal Services" in text
    assert "Professional function: Legal" in text
    assert "Experience band: 0-2" in text
    assert "communication" in text
