"""Factory wiring for an OpenAI-compatible primary (e.g. OpenRouter) with an
optional Vertex Gemini fallback chain (LLM_CHAT_FALLBACK_PROVIDER=vertex)."""

from types import SimpleNamespace

import pytest

from app.llm import factory
from app.llm.providers.fallback import FallbackChatProvider
from app.llm.providers.openai_compatible import OpenAICompatibleChatProvider


class _StubVertex:
    def __init__(self, *, project, location, model, **_retry):
        self.location = location
        self._model = model


class _Traced:
    def __init__(self, inner):
        self.inner = inner


def _settings(fallback_provider: str, gemini: str = "gemini-3.1-flash-lite", gemini_fallback: str = "gemini-3.8-flash"):
    return SimpleNamespace(
        llm_chat_provider="openai_compatible",
        openai_compatible_base_url="https://openrouter.ai/api",
        openai_compatible_model="deepseek/deepseek-v4.1-flash",
        openai_compatible_api_key="k",
        openai_compatible_chat_path=None,
        llm_chat_fallback_provider=fallback_provider,
        google_cloud_project="proj",
        google_cloud_location="global",
        gemini_chat_model=gemini,
        gemini_fallback_chat_model=gemini_fallback,
        llm_retry_max_attempts=4,
        llm_retry_initial_delay_s=1.0,
        llm_retry_max_delay_s=32.0,
        llm_retry_multiplier=2.0,
    )


def _build(monkeypatch, settings):
    monkeypatch.setattr(factory, "get_settings", lambda: settings)
    monkeypatch.setattr(factory, "VertexGeminiChatProvider", _StubVertex)
    monkeypatch.setattr(factory, "maybe_wrap_traced_chat", _Traced)
    return factory._get_default_chat_provider.__wrapped__()


def test_openrouter_primary_with_vertex_fallback_chain(monkeypatch):
    provider = _build(monkeypatch, _settings("vertex"))

    assert isinstance(provider, FallbackChatProvider)
    assert not isinstance(provider, _Traced)
    # Primary leg: the OpenRouter provider, traced once, with the shared retry budget.
    assert isinstance(provider._primary, _Traced)
    primary = provider._primary.inner
    assert isinstance(primary, OpenAICompatibleChatProvider)
    assert primary._model == "deepseek/deepseek-v4.1-flash"
    assert primary._is_openrouter is True
    assert primary._max_retries == 4
    # Fallback leg: the full Vertex chain (Flash-Lite, then 3.8 Flash), each model traced.
    chain = provider._fallback
    assert isinstance(chain, FallbackChatProvider)
    assert chain._primary.inner._model == "gemini-3.1-flash-lite"
    assert chain._fallback.inner._model == "gemini-3.8-flash"
    assert provider._fallback_model == "gemini-3.1-flash-lite"


def test_single_gemini_fallback_when_no_second_gemini(monkeypatch):
    provider = _build(monkeypatch, _settings("vertex", gemini_fallback=""))

    assert isinstance(provider, FallbackChatProvider)
    assert isinstance(provider._fallback, _Traced)
    assert provider._fallback.inner._model == "gemini-3.1-flash-lite"


def test_no_fallback_configured_keeps_previous_behaviour(monkeypatch):
    provider = _build(monkeypatch, _settings(""))

    assert isinstance(provider, _Traced)
    assert isinstance(provider.inner, OpenAICompatibleChatProvider)


def test_unknown_fallback_provider_is_rejected(monkeypatch):
    with pytest.raises(ValueError, match="LLM_CHAT_FALLBACK_PROVIDER"):
        _build(monkeypatch, _settings("ollama"))


def test_vertex_primary_is_unchanged(monkeypatch):
    s = _settings("")
    s.llm_chat_provider = "vertex"
    provider = _build(monkeypatch, s)

    assert isinstance(provider, FallbackChatProvider)
    assert provider._primary.inner._model == "gemini-3.1-flash-lite"
    assert provider._fallback.inner._model == "gemini-3.8-flash"
