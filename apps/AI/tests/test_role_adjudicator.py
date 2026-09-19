"""The adjudicator picks from the shortlist or declines. Nothing else."""

import json

import pytest

from app.services.taxonomy.role_adjudicator import parse_adjudication_verdict

ALLOWED = frozenset({"product_management.director", "product_management.pm"})


@pytest.fixture(autouse=True)
def no_real_db(monkeypatch):
    """No test in this file may reach the real Postgres-backed verdict cache.

    ``adjudicate`` -> ``_cache_get_safe`` -> ``_cache_get`` -> ``get_pool()``
    reads ``role_resolution_adjudication`` in the local docker Postgres that
    ``apps/AI/.env`` points ``DATABASE_URL`` at. Several tests in this file
    (e.g. ``test_no_chat_provider_returns_none``,
    ``test_an_off_shortlist_answer_triggers_a_second_attempt``) call
    ``adjudicate()`` without patching the cache, so unpatched they hit that
    real database: a row left behind by an earlier run, or by a hand-run
    verification script, changes the outcome of a later run. On a machine
    with no database reachable, ``_cache_get_safe`` swallows the connection
    error and returns ``None``, so the same bug is invisible there and looks
    like an ordinary flake wherever it does surface. It also writes:
    ``_cache_put`` persists verdicts from test runs into that real table.

    This mirrors the ``no_real_redis`` fixture in ``test_grounding_cache.py``:
    patch the module-level seam every path goes through so no test can reach
    the real backend by default, while a test that explicitly monkeypatches
    ``_cache_get``, ``_cache_get_safe``, or ``_cache_put`` itself still wins --
    pytest runs autouse fixtures before the test body, and a test's own
    ``monkeypatch.setattr`` calls happen later, during the body, so the last
    write to the attribute is always the test's own.

    Default behaviour is a cache miss on read and a no-op on write -- an
    unpatched test behaves exactly as if the cache were cold and empty, never
    as if it were broken. A raising default would silently exercise the
    fail-soft path (the ``except Exception`` in ``_cache_get_safe``/
    ``_cache_put``) on every test in the file instead of leaving it untested,
    which is a different bug than the one this fixture fixes.

    Belt and suspenders: also patch ``app.db.get_pool`` itself to raise. Since
    ``_cache_get``/``_cache_put`` do ``from ...db import get_pool`` inside the
    function body, this binds to the current attribute on ``app.db`` at call
    time, so it is a structural guard against the real pool ever being
    reached -- not just a timing argument, which a fast ``ENETUNREACH`` could
    make look passing while the underlying bug survived.
    """

    async def _pool_unreachable():
        raise AssertionError("no_real_db: real Postgres pool reached in a test")

    monkeypatch.setattr("app.db.get_pool", _pool_unreachable)

    from app.services.taxonomy import role_adjudicator as ra

    async def _cache_get_default(_normalized_title, _fingerprint):
        return None

    async def _cache_put_default(*_args, **_kwargs):
        return None

    monkeypatch.setattr(ra, "_cache_get", _cache_get_default)
    monkeypatch.setattr(ra, "_cache_put", _cache_put_default)


def test_a_level_on_the_shortlist_is_accepted() -> None:
    text = json.dumps(
        {"level_id": "product_management.pm", "confidence": "high", "reason": "first-line scope"}
    )
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert errors == []
    assert verdict is not None
    assert verdict.level_id == "product_management.pm"


def test_a_level_off_the_shortlist_is_rejected() -> None:
    """The shortlist is the only permissible answer set. A model naming
    anything else must be re-prompted, never stored."""
    text = json.dumps(
        {"level_id": "engineering_management.em", "confidence": "high", "reason": "x"}
    )
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is False
    assert verdict is None
    assert any("level_id" in e for e in errors)


def test_null_is_a_valid_answer() -> None:
    """"None of these fits" returns the leg to unresolved, which the pipeline
    already handles. It is not a failure."""
    text = json.dumps({"level_id": None, "confidence": "low", "reason": "none match"})
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert verdict.level_id is None


def test_a_blank_level_id_is_read_as_null() -> None:
    text = json.dumps({"level_id": "  ", "confidence": "low", "reason": "r"})
    ok, verdict, _ = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert verdict.level_id is None


def test_an_unknown_confidence_is_rejected() -> None:
    text = json.dumps({"level_id": None, "confidence": "certain", "reason": "r"})
    ok, _verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is False
    assert errors


def test_malformed_json_is_rejected_with_an_error() -> None:
    ok, verdict, errors = parse_adjudication_verdict("not json", allowed_level_ids=ALLOWED)
    assert ok is False
    assert verdict is None
    assert errors


def test_the_reason_is_truncated() -> None:
    text = json.dumps({"level_id": None, "confidence": "low", "reason": "x" * 500})
    ok, verdict, _ = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert len(verdict.reason) <= 200


@pytest.mark.asyncio
async def test_no_chat_provider_returns_none(monkeypatch) -> None:
    """The caller floors to the deterministic pick; this must not raise."""
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    monkeypatch.setattr(ra, "get_chat_provider", lambda: None)
    req = AdjudicationRequest(
        title="Group Product Manager",
        candidates=(
            AdjudicationCandidate("product_management.director", "Director", "product_management", 6, (), 36.3),
            AdjudicationCandidate("product_management.pm", "Product Manager", "product_management", 4, (), 34.6),
        ),
        deterministic_level_id="product_management.director",
        reason="near_tie",
    )
    assert await ra.adjudicate(req) is None


class _FakeChat:
    """Minimal ChatProvider: returns each of ``responses`` in turn, recording
    every call so the test can assert the re-prompt loop actually ran."""

    def __init__(self, responses) -> None:
        self._responses = list(responses)
        self.calls: list[list[dict]] = []

    async def complete(self, messages, **kwargs):
        self.calls.append(messages)
        return self._responses[len(self.calls) - 1]


@pytest.mark.asyncio
async def test_an_off_shortlist_answer_triggers_a_second_attempt(monkeypatch) -> None:
    """A6: an off-shortlist level_id must cause another attempt, not merely
    get rejected by the parser. Exercises the full adjudicate() body -- the
    allowed derivation, _render_request, the argument order into
    complete_with_schema_reflection, and the 2-tuple unpack -- none of which
    any other test reaches past the ``chat is None`` early return."""
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    off_shortlist = json.dumps(
        {"level_id": "engineering_management.em", "confidence": "high", "reason": "wrong"}
    )
    valid = json.dumps(
        {"level_id": "product_management.pm", "confidence": "high", "reason": "first-line scope"}
    )
    fake_chat = _FakeChat([off_shortlist, valid])
    monkeypatch.setattr(ra, "get_chat_provider", lambda: fake_chat)

    req = AdjudicationRequest(
        title="Group Product Manager",
        candidates=(
            AdjudicationCandidate("product_management.director", "Director", "product_management", 6, (), 36.3),
            AdjudicationCandidate("product_management.pm", "Product Manager", "product_management", 4, (), 34.6),
        ),
        deterministic_level_id="product_management.director",
        reason="near_tie",
    )
    verdict = await ra.adjudicate(req)
    assert verdict is not None
    assert verdict.level_id == "product_management.pm"
    assert len(fake_chat.calls) == 2


def test_render_request_hides_the_deterministic_id_and_scores() -> None:
    """The module's core invariant: neither deterministic_level_id nor any
    candidate score may reach the prompt (FIX 2's regression guard)."""
    from app.services.taxonomy.role_adjudicator import _render_request
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    req = AdjudicationRequest(
        title="Group Product Manager",
        candidates=(
            AdjudicationCandidate("product_management.director", "Director", "product_management", 6, (), 36.3),
            AdjudicationCandidate("product_management.pm", "Product Manager", "product_management", 4, (), 34.6),
        ),
        # Deliberately NOT one of the two candidates above, so its absence
        # from the rendered text is unambiguous rather than a coincidence of
        # also being a legitimate candidate level_id.
        deterministic_level_id="product_management.vp",
        reason="near_tie",
    )
    rendered = _render_request(req)
    assert "product_management.vp" not in rendered
    assert "36.3" not in rendered
    assert "34.6" not in rendered


def test_the_fingerprint_depends_on_the_candidate_set() -> None:
    """The same title against a different shortlist is a different question."""
    from app.services.taxonomy.role_adjudicator import shortlist_fingerprint
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    def req(ids):
        return AdjudicationRequest(
            title="Group Product Manager",
            candidates=tuple(
                AdjudicationCandidate(i, i, "t", 1, (), 1.0) for i in ids
            ),
            deterministic_level_id=ids[0],
            reason="near_tie",
        )

    a = shortlist_fingerprint(req(["x.a", "x.b"]))
    b = shortlist_fingerprint(req(["x.a", "x.c"]))
    same_order = shortlist_fingerprint(req(["x.b", "x.a"]))
    assert a != b
    assert a == same_order, "order must not change the identity of the question"


@pytest.mark.asyncio
async def test_cache_get_safe_swallows_a_cache_failure(monkeypatch) -> None:
    """No pool, no table, unreachable DB -- _cache_get_safe answers with
    None rather than raising. Renamed from
    test_a_cache_failure_does_not_break_adjudication: that name claimed
    adjudicate() coverage this test never exercised (it never calls
    adjudicate). adjudicate() itself is exercised by the cache-hit/miss
    tests below, which is where a real cache-failure-during-adjudicate
    scenario belongs conceptually -- but a broken _cache_get_safe is exactly
    what those already cover via monkeypatching it directly, so no separate
    test is added here."""
    from app.services.taxonomy import role_adjudicator as ra

    async def boom(*_a, **_k):
        raise RuntimeError("no pool")

    monkeypatch.setattr(ra, "_cache_get", boom)
    assert await ra._cache_get_safe("t", "f") is None


def _adjudication_request():
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    return AdjudicationRequest(
        title="Group Product Manager",
        candidates=(
            AdjudicationCandidate("product_management.director", "Director", "product_management", 6, (), 36.3),
            AdjudicationCandidate("product_management.pm", "Product Manager", "product_management", 4, (), 34.6),
        ),
        deterministic_level_id="product_management.director",
        reason="near_tie",
    )


class _RaisingChat:
    """A chat provider whose complete() raises if invoked at all. Used to
    prove a cache hit never reaches the LLM -- failing loudly beats a call
    counter, which only fails quietly if someone forgets to assert on it."""

    async def complete(self, *_a, **_k):
        raise AssertionError("get_chat_provider().complete() must not be called on a cache hit")


@pytest.mark.asyncio
async def test_a_cache_hit_skips_the_llm_entirely(monkeypatch) -> None:
    """FIX 1.1: a cache hit must short-circuit before get_chat_provider() is
    even consulted. If the lookup were deleted, moved below
    get_chat_provider(), or the hit branch dropped, this test fails."""
    from app.services.taxonomy import role_adjudicator as ra

    cached_verdict = ra.AdjudicationVerdict(
        level_id="product_management.pm", confidence="high", reason="cached"
    )

    async def fake_cache_get_safe(_normalized, _fingerprint):
        return cached_verdict

    def explode():
        raise AssertionError("get_chat_provider() must not be called on a cache hit")

    monkeypatch.setattr(ra, "_cache_get_safe", fake_cache_get_safe)
    monkeypatch.setattr(ra, "get_chat_provider", explode)

    verdict = await ra.adjudicate(_adjudication_request())
    assert verdict is cached_verdict


@pytest.mark.asyncio
async def test_a_cached_null_verdict_round_trips_as_a_hit(monkeypatch) -> None:
    """FIX 1.2: a cached "none of these fits" answer is exactly as much of a
    hit as a cached level_id, and is the case a future `if cached:`
    truthiness guard would silently break (AdjudicationVerdict(level_id=None)
    is falsy-adjacent in intent but must still short-circuit)."""
    from app.services.taxonomy import role_adjudicator as ra

    null_verdict = ra.AdjudicationVerdict(level_id=None, confidence="low", reason="none match")

    async def fake_cache_get_safe(_normalized, _fingerprint):
        return null_verdict

    monkeypatch.setattr(ra, "_cache_get_safe", fake_cache_get_safe)
    monkeypatch.setattr(ra, "get_chat_provider", lambda: _RaisingChat())

    verdict = await ra.adjudicate(_adjudication_request())
    assert verdict is not None
    assert verdict.level_id is None
    assert verdict.confidence == "low"


@pytest.mark.asyncio
async def test_a_cache_miss_writes_the_verdict_to_the_cache(monkeypatch) -> None:
    """FIX 1.3: a miss must drive a real LLM call and persist the result via
    _cache_put, with the same verdict that was returned to the caller."""
    from app.services.taxonomy import role_adjudicator as ra

    valid = json.dumps(
        {"level_id": "product_management.pm", "confidence": "high", "reason": "first-line scope"}
    )
    fake_chat = _FakeChat([valid])
    put_calls: list[tuple] = []

    async def fake_cache_get_safe(_normalized, _fingerprint):
        return None

    async def fake_cache_put(normalized, fingerprint, verdict, *, model):
        put_calls.append((normalized, fingerprint, verdict, model))

    monkeypatch.setattr(ra, "_cache_get_safe", fake_cache_get_safe)
    monkeypatch.setattr(ra, "get_chat_provider", lambda: fake_chat)
    monkeypatch.setattr(ra, "_cache_put", fake_cache_put)

    verdict = await ra.adjudicate(_adjudication_request())

    assert verdict is not None
    assert verdict.level_id == "product_management.pm"
    assert len(put_calls) == 1
    assert put_calls[0][2] == verdict


@pytest.mark.asyncio
async def test_an_llm_failure_floors_to_the_deterministic_pick(monkeypatch) -> None:
    """Never unresolved-by-failure. A degraded answer is today's answer."""
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.llm_schema_reflect import SchemaReflectionExhausted

    async def boom(_req, **_kwargs):
        raise SchemaReflectionExhausted("exhausted")

    monkeypatch.setattr(ra, "adjudicate", boom)
    roles = await ra.resolve_profile_roles_adjudicated(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management", "team_leadership", "strategic_thinking"),
        years_experience=10,
    )
    assert roles.start is not None, "the deterministic pick must survive an LLM failure"


@pytest.mark.asyncio
async def test_an_unambiguous_title_never_calls_the_model(monkeypatch) -> None:
    from app.services.taxonomy import role_adjudicator as ra

    called = []

    async def spy(req, **_kwargs):
        called.append(req)
        return None

    monkeypatch.setattr(ra, "adjudicate", spy)
    roles = await ra.resolve_profile_roles_adjudicated(
        "SDE-1",
        "Staff Engineer",
        skill_keys=("python", "javascript", "problem_solving"),
        years_experience=2,
    )
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_1"
    assert called == [], "an exact alias must not reach the adjudicator"


@pytest.mark.asyncio
async def test_a_null_verdict_returns_the_leg_to_unresolved(monkeypatch) -> None:
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_adjudicator import AdjudicationVerdict

    async def declines(_req, **_kwargs):
        return AdjudicationVerdict(level_id=None, confidence="low", reason="none fit")

    monkeypatch.setattr(ra, "adjudicate", declines)
    roles = await ra.resolve_profile_roles_adjudicated(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management", "team_leadership", "strategic_thinking"),
        years_experience=10,
    )
    assert roles.start is None


@pytest.mark.asyncio
async def test_both_legs_run_concurrently_not_sequentially(monkeypatch) -> None:
    """FIX 4: the two legs are independent and must run concurrently via
    ``asyncio.gather``, not one after the other. Each fake leg sleeps for
    longer than either leg alone would tolerate sequentially within the
    generous timeout used here; if they ran sequentially the total wall clock
    would exceed the timeout and the call would floor (or the test would be
    flaky under a tight bound) -- run concurrently, both comfortably finish."""
    import asyncio as _asyncio

    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_resolution import resolve_profile_roles

    class _Settings:
        role_resolution_adjudicate_timeout_seconds = 1.0

    monkeypatch.setattr(ra, "get_settings", lambda: _Settings())

    async def slow_leg(title, leg, resolution, *, profile_keys, years_experience):
        await _asyncio.sleep(0.3)
        return leg

    monkeypatch.setattr(ra, "_adjudicated_leg", slow_leg)

    deterministic = resolve_profile_roles(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management",),
        years_experience=10,
    )

    start = _asyncio.get_event_loop().time()
    roles = await ra.resolve_profile_roles_adjudicated(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management",),
        years_experience=10,
    )
    elapsed = _asyncio.get_event_loop().time() - start
    # ``slow_leg`` returns ``leg`` unchanged (the deterministic pick passed in),
    # so a correct concurrent run reproduces the deterministic resolution
    # exactly -- this pins that neither leg's outcome was corrupted by running
    # them together.
    assert roles.start == deterministic.start
    assert roles.target == deterministic.target
    # Concurrent: ~0.3s. Sequential would be ~0.6s. Comfortable margin either
    # side of the 1.0s timeout so this is not a race against the timeout path.
    assert elapsed < 0.55, "legs appear to have run sequentially, not concurrently"


@pytest.mark.asyncio
async def test_a_timeout_floors_both_legs_rather_than_raising_or_unresolving(
    monkeypatch,
) -> None:
    """FIX 4: when the whole adjudication step exceeds
    ``role_resolution_adjudicate_timeout_seconds``, both legs must floor to
    their deterministic pick -- never raise, and never come back
    unresolved-by-timeout (unresolved is reserved for a genuine null
    verdict)."""
    import asyncio as _asyncio

    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_resolution import resolve_profile_roles

    class _Settings:
        role_resolution_adjudicate_timeout_seconds = 0.05

    monkeypatch.setattr(ra, "get_settings", lambda: _Settings())

    async def hangs_forever(*_args, **_kwargs):
        await _asyncio.sleep(10)

    monkeypatch.setattr(ra, "_adjudicated_leg", hangs_forever)

    deterministic = resolve_profile_roles(
        "SDE-1",
        "Staff Engineer",
        skill_keys=("python", "javascript", "problem_solving"),
        years_experience=2,
    )

    roles = await ra.resolve_profile_roles_adjudicated(
        "SDE-1",
        "Staff Engineer",
        skill_keys=("python", "javascript", "problem_solving"),
        years_experience=2,
    )
    # Floors to exactly the deterministic pick -- not raised, not unresolved.
    assert roles.start == deterministic.start
    assert roles.target == deterministic.target


def test_gap_is_computed_on_raw_score_not_ranking_position() -> None:
    """Regression for the latent bug documented in Task 4: with a non-zero
    function prior, ``ranked`` is sorted by the prior-boosted ranking_score
    (index 2), not by raw score (index 1). The old ``gap = ranked[0][1] -
    ranked[1][1]`` therefore assumed an ordering it did not have, and could go
    negative -- firing ``near_tie`` on a genuinely WIDE raw separation.

    Constructed here directly on ``ranked`` tuples rather than by driving
    ``_rank_levels_by_skills`` through a real prior, so the assertion is about
    ``adjudication_request_for``'s own gap arithmetic, not about reproducing a
    particular prior bonus magnitude.
    """
    from app.services.taxonomy.loader import get_level_by_id
    from app.services.taxonomy.role_resolution import adjudication_request_for

    # Two real levels on different tracks. `level_b` is boosted (by a
    # hypothetical function prior) to rank first even though its RAW score is
    # 40 points behind `level_a`'s.
    level_a = get_level_by_id("product_ic_eng.sde_1")
    level_b = get_level_by_id("product_management.pm")
    assert level_a is not None and level_b is not None
    assert level_a.track_id != level_b.track_id

    ranked = [
        (level_b, 50.0, 60.0),  # ranking_score 60 (50 raw + 10 prior bonus) -- ranks first
        (level_a, 90.0, 90.0),  # highest RAW score, but ranks second
    ]

    req = adjudication_request_for("Ambiguous Title", ranked, resolved=None)

    # Raw gap is 90 - 50 = 40, far past both the near_tie margin (5) and the
    # cross_track margin (10) even though the two levels are on different
    # tracks -- so this must NOT escalate. Under the old positional bug,
    # gap = 50 - 90 = -40, which is < margin and incorrectly escalates.
    assert req is None
