"""The adjudicator picks from the shortlist or declines. Nothing else."""

import json

import pytest

from app.services.taxonomy.role_adjudicator import parse_adjudication_verdict

ALLOWED = frozenset({"product_management.director", "product_management.pm"})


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
async def test_a_cache_failure_does_not_break_adjudication(monkeypatch) -> None:
    """No pool, no table, unreachable DB -- answer anyway."""
    from app.services.taxonomy import role_adjudicator as ra

    async def boom(*_a, **_k):
        raise RuntimeError("no pool")

    monkeypatch.setattr(ra, "_cache_get", boom)
    assert await ra._cache_get_safe("t", "f") is None
