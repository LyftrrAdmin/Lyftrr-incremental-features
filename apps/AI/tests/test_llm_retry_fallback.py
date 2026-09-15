"""Tests for the rate-limit retry/fallback strategy (manager-requested):
primary model gemini-3.5-flash, retried with GCP-style exponential backoff on
429/5xx errors, falling back to gemini-2.5-flash only once that retry budget
is exhausted because of a genuine rate limit.

These tests fake the rate-limit/transient errors rather than exhausting real
Vertex AI quota — that would be slow, costly, and not reliably reproducible
on demand. Faking the error is the standard way to test a retry/backoff path.
"""

from __future__ import annotations

import asyncio
from typing import Any, List

import pytest

from app.llm.base import ChatProvider
from app.llm.providers.fallback import FallbackChatProvider
from app.llm.retry import (
    RateLimitExceeded,
    is_rate_limit_error,
    is_retryable_error,
    is_transient_server_error,
    retry_with_backoff,
)


class _FakeRateLimitError(Exception):
    """Shaped like a google-genai 429 ClientError."""

    def __init__(self, message: str = "429 RESOURCE_EXHAUSTED: quota exceeded") -> None:
        super().__init__(message)
        self.code = 429


class _FakeServerError(Exception):
    """Shaped like a transient 503 from Vertex."""

    def __init__(self, message: str = "503 UNAVAILABLE") -> None:
        super().__init__(message)
        self.code = 503


class _FakeBadRequestError(Exception):
    """A real, non-retryable error — must never be retried or trigger fallback."""


# ─── Error classification ──────────────────────────────────────────────────


def test_is_rate_limit_error_detects_429_shapes():
    assert is_rate_limit_error(_FakeRateLimitError())
    assert is_rate_limit_error(Exception("quota exceeded for this model"))
    assert is_rate_limit_error(Exception("RESOURCE_EXHAUSTED"))
    assert not is_rate_limit_error(_FakeBadRequestError("missing required field"))


def test_is_transient_server_error_detects_5xx_shapes():
    assert is_transient_server_error(_FakeServerError())
    assert is_transient_server_error(Exception("503 UNAVAILABLE"))
    assert not is_transient_server_error(_FakeRateLimitError())


def test_is_retryable_error_covers_both():
    assert is_retryable_error(_FakeRateLimitError())
    assert is_retryable_error(_FakeServerError())
    assert not is_retryable_error(_FakeBadRequestError())


# ─── retry_with_backoff ─────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_retry_with_backoff_retries_then_succeeds(monkeypatch):
    sleeps: List[float] = []

    async def _no_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", _no_sleep)

    attempts = {"n": 0}

    async def flaky_call() -> str:
        attempts["n"] += 1
        if attempts["n"] < 3:
            raise _FakeRateLimitError()
        return "ok"

    result = await retry_with_backoff(flaky_call, max_attempts=5, initial_delay_s=1.0)

    assert result == "ok"
    assert attempts["n"] == 3
    # Retried twice before succeeding on the third attempt.
    assert len(sleeps) == 2


@pytest.mark.asyncio
async def test_retry_with_backoff_gives_up_after_max_attempts(monkeypatch):
    async def _no_sleep(seconds: float) -> None:
        return None

    monkeypatch.setattr(asyncio, "sleep", _no_sleep)

    attempts = {"n": 0}

    async def always_rate_limited() -> str:
        attempts["n"] += 1
        raise _FakeRateLimitError()

    with pytest.raises(_FakeRateLimitError):
        await retry_with_backoff(always_rate_limited, max_attempts=3, initial_delay_s=1.0)

    # Exactly max_attempts calls: the first try plus (max_attempts - 1) retries.
    assert attempts["n"] == 3


@pytest.mark.asyncio
async def test_retry_with_backoff_does_not_retry_non_retryable_errors(monkeypatch):
    async def _no_sleep(seconds: float) -> None:
        raise AssertionError("must not sleep/retry a non-retryable error")

    monkeypatch.setattr(asyncio, "sleep", _no_sleep)

    attempts = {"n": 0}

    async def bad_request() -> str:
        attempts["n"] += 1
        raise _FakeBadRequestError("invalid argument")

    with pytest.raises(_FakeBadRequestError):
        await retry_with_backoff(bad_request, max_attempts=5, initial_delay_s=1.0)

    assert attempts["n"] == 1


# ─── FallbackChatProvider (gemini-3.5-flash → gemini-2.5-flash) ────────────


class _StubProvider(ChatProvider):
    """Records calls; either returns a fixed reply or raises `to_raise`."""

    def __init__(self, name: str, *, to_raise: Exception | None = None, reply: str = "") -> None:
        self.name = name
        self._to_raise = to_raise
        self._reply = reply
        self.calls: List[List[dict]] = []

    async def complete(self, messages: List[dict], **kwargs: Any) -> str:
        self.calls.append(messages)
        if self._to_raise is not None:
            raise self._to_raise
        return self._reply


@pytest.mark.asyncio
async def test_fallback_provider_uses_primary_when_healthy():
    primary = _StubProvider("gemini-3.5-flash", reply="from primary")
    fallback = _StubProvider("gemini-2.5-flash", reply="from fallback")
    provider = FallbackChatProvider(
        primary, fallback, primary_model="gemini-3.5-flash", fallback_model="gemini-2.5-flash"
    )

    text = await provider.complete([{"role": "user", "content": "hi"}])

    assert text == "from primary"
    assert len(primary.calls) == 1
    assert len(fallback.calls) == 0


@pytest.mark.asyncio
async def test_fallback_provider_switches_to_fallback_on_rate_limit_exceeded():
    primary = _StubProvider(
        "gemini-3.5-flash",
        to_raise=RateLimitExceeded("gemini-3.5-flash still rate-limited after 5 attempts"),
    )
    fallback = _StubProvider("gemini-2.5-flash", reply="from fallback")
    provider = FallbackChatProvider(
        primary, fallback, primary_model="gemini-3.5-flash", fallback_model="gemini-2.5-flash"
    )

    text = await provider.complete([{"role": "user", "content": "hi"}])

    assert text == "from fallback"
    assert len(primary.calls) == 1
    assert len(fallback.calls) == 1


@pytest.mark.asyncio
async def test_fallback_provider_does_not_mask_non_rate_limit_errors():
    """Falling back only ever addresses capacity — a real error from the
    primary (not a rate limit) must propagate, not silently retry on a
    different model."""
    primary = _StubProvider("gemini-3.5-flash", to_raise=ValueError("bad prompt"))
    fallback = _StubProvider("gemini-2.5-flash", reply="from fallback")
    provider = FallbackChatProvider(
        primary, fallback, primary_model="gemini-3.5-flash", fallback_model="gemini-2.5-flash"
    )

    with pytest.raises(ValueError):
        await provider.complete([{"role": "user", "content": "hi"}])

    assert len(primary.calls) == 1
    assert len(fallback.calls) == 0


# ─── VertexGeminiChatProvider raises RateLimitExceeded only after exhausting
#     its own retries, and only for a genuine rate limit ───────────────────


@pytest.mark.asyncio
async def test_vertex_provider_raises_rate_limit_exceeded_after_exhausting_retries(monkeypatch):
    from app.llm.providers.vertex_gemini import VertexGeminiChatProvider

    async def _no_sleep(seconds: float) -> None:
        return None

    monkeypatch.setattr(asyncio, "sleep", _no_sleep)

    # Skip real Vertex client construction — only .complete()'s retry/raise
    # logic is under test here.
    provider = VertexGeminiChatProvider.__new__(VertexGeminiChatProvider)
    provider._model = "gemini-3.5-flash"
    provider._max_retries = 3
    provider._retry_initial_delay_s = 1.0
    provider._retry_max_delay_s = 32.0
    provider._retry_multiplier = 2.0

    calls = {"n": 0}

    class _FakeModels:
        async def generate_content(self, **kwargs: Any) -> Any:
            calls["n"] += 1
            raise _FakeRateLimitError()

    class _FakeAio:
        models = _FakeModels()

    class _FakeClient:
        aio = _FakeAio()

    provider._client = _FakeClient()

    with pytest.raises(RateLimitExceeded):
        await provider.complete([{"role": "user", "content": "hi"}])

    assert calls["n"] == 3  # exhausted the configured retry budget on this model
