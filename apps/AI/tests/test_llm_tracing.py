"""Tests for Langfuse / Vertex LLM observability layer."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator, List
from unittest.mock import MagicMock, patch

import pytest

from app.llm.factory import get_chat_provider
from app.llm.providers.mock import MockChatProvider
from app.llm.tracing import (
    TracedChatProvider,
    bootstrap_llm_tracing,
    maybe_wrap_traced_chat,
    reset_tracing_state_for_tests,
    set_langfuse_client_for_tests,
    tracing_configured,
)


class _FakeGeneration:
    def __init__(self) -> None:
        self.updates: List[dict] = []

    def update(self, **kwargs: Any) -> None:
        self.updates.append(kwargs)


class _FakeLangfuse:
    def __init__(self) -> None:
        self.observations: List[dict] = []
        self.scores: List[dict] = []

    @contextmanager
    def start_as_current_observation(self, **kwargs: Any) -> Iterator[_FakeGeneration]:
        self.observations.append(kwargs)
        gen = _FakeGeneration()
        yield gen
        self.observations[-1]["_generation"] = gen

    def create_score(self, **kwargs: Any) -> None:
        self.scores.append(kwargs)


@pytest.fixture(autouse=True)
def _reset_tracing() -> Iterator[None]:
    reset_tracing_state_for_tests()
    get_chat_provider.cache_clear()
    yield
    reset_tracing_state_for_tests()
    get_chat_provider.cache_clear()


def test_tracing_configured_false_by_default() -> None:
    assert tracing_configured() is False


def test_maybe_wrap_identity_when_tracing_disabled() -> None:
    inner = MockChatProvider()
    wrapped = maybe_wrap_traced_chat(inner)
    assert wrapped is inner


@pytest.mark.asyncio
async def test_traced_complete_is_noop_when_disabled() -> None:
    inner = MockChatProvider()
    traced = TracedChatProvider(inner, model_id="mock")
    text = await traced.complete([{"role": "user", "content": "hi"}])
    assert text.startswith("mock:")


@pytest.mark.asyncio
async def test_traced_complete_records_generation_when_enabled() -> None:
    fake = _FakeLangfuse()
    set_langfuse_client_for_tests(fake)
    with patch("app.llm.tracing.tracing_configured", return_value=True):
        traced = TracedChatProvider(MockChatProvider(), model_id="mock-model")
        text = await traced.complete(
            [{"role": "user", "content": "hello"}],
            temperature=0.1,
            reflect_attempt=2,
            trace_route="drift-regen",
        )
    assert text.startswith("mock:")
    assert len(fake.observations) == 1
    obs = fake.observations[0]
    assert obs["name"] == "chat.complete"
    assert obs["as_type"] == "generation"
    assert obs["model"] == "mock-model"
    assert obs["metadata"]["reflect_attempt"] == 2
    assert obs["metadata"]["route"] == "drift-regen"
    gen = obs["_generation"]
    assert any("output" in u for u in gen.updates)


@pytest.mark.asyncio
async def test_factory_returns_unwrapped_mock_when_tracing_off() -> None:
    provider = get_chat_provider()
    assert isinstance(provider, MockChatProvider)
    assert not isinstance(provider, TracedChatProvider)


@pytest.mark.asyncio
async def test_factory_wraps_when_tracing_configured() -> None:
    fake = _FakeLangfuse()
    set_langfuse_client_for_tests(fake)
    with patch("app.llm.tracing.tracing_configured", return_value=True):
        get_chat_provider.cache_clear()
        provider = get_chat_provider()
        assert isinstance(provider, TracedChatProvider)
        text = await provider.complete([{"role": "user", "content": "x"}])
    assert text.startswith("mock:")
    assert fake.observations


def test_bootstrap_skips_vertex_instrumentors_for_mock_provider() -> None:
    """Mock chat provider must not attempt Vertex SDK instrumentation."""
    with patch("app.llm.tracing.tracing_configured", return_value=True):
        # Should not raise even if OpenInference packages are absent.
        bootstrap_llm_tracing(chat_provider_name="mock")


def test_bootstrap_attempts_vertex_instrumentors_when_vertex() -> None:
    google_mod = MagicMock()
    google_inst = MagicMock()
    google_mod.GoogleGenAIInstrumentor.return_value = google_inst
    vertex_mod = MagicMock()
    vertex_mod.VertexAIInstrumentor.return_value = MagicMock()

    import sys

    with patch("app.llm.tracing.tracing_configured", return_value=True):
        with patch.dict(
            sys.modules,
            {
                "openinference": MagicMock(),
                "openinference.instrumentation": MagicMock(),
                "openinference.instrumentation.google_genai": google_mod,
                "openinference.instrumentation.vertexai": vertex_mod,
            },
        ):
            reset_tracing_state_for_tests()
            set_langfuse_client_for_tests(_FakeLangfuse())
            bootstrap_llm_tracing(chat_provider_name="vertex")
    google_inst.instrument.assert_called_once()


@pytest.mark.asyncio
async def test_tracing_failure_does_not_block_complete() -> None:
    class _BrokenLangfuse:
        def start_as_current_observation(self, **kwargs: Any) -> Any:
            raise RuntimeError("langfuse down")

    set_langfuse_client_for_tests(_BrokenLangfuse())
    with patch("app.llm.tracing.tracing_configured", return_value=True):
        traced = TracedChatProvider(MockChatProvider(), model_id="mock")
        text = await traced.complete([{"role": "user", "content": "hi"}])
    assert text.startswith("mock:")
