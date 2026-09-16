"""The default Vertex chat provider must trace the *real* models, not the
fallback chain.

Regression guard for a Langfuse observability bug: when the primary/fallback
chain (``FallbackChatProvider``) was itself wrapped by the tracing layer,
every generation was recorded with model ``"FallbackChatProvider"`` — no
per-model cost, and no way to tell whether the primary or the fallback
answered. The factory must wrap each ``VertexGeminiChatProvider`` individually
and return the chain unwrapped.
"""

from types import SimpleNamespace

from app.llm import factory
from app.llm.providers.fallback import FallbackChatProvider


class _StubVertex:
    """Stands in for VertexGeminiChatProvider so no genai client is built."""

    def __init__(self, *, project, location, model, **_retry):
        self.project = project
        self.location = location
        self._model = model


class _Traced:
    """Marker wrapper standing in for TracedChatProvider."""

    def __init__(self, inner):
        self.inner = inner


def _settings(primary: str, fallback: str) -> SimpleNamespace:
    return SimpleNamespace(
        llm_chat_provider="vertex",
        google_cloud_project="proj",
        google_cloud_location="global",
        gemini_chat_model=primary,
        gemini_fallback_chat_model=fallback,
        llm_retry_max_attempts=5,
        llm_retry_initial_delay_s=1.0,
        llm_retry_max_delay_s=32.0,
        llm_retry_multiplier=2.0,
    )


def _build_default(monkeypatch, primary: str, fallback: str):
    monkeypatch.setattr(factory, "get_settings", lambda: _settings(primary, fallback))
    monkeypatch.setattr(factory, "VertexGeminiChatProvider", _StubVertex)
    monkeypatch.setattr(factory, "maybe_wrap_traced_chat", _Traced)
    # Bypass the lru_cache so each test builds fresh from its own settings.
    return factory._get_default_chat_provider.__wrapped__()


def test_fallback_chain_traces_each_model_not_the_chain(monkeypatch):
    provider = _build_default(monkeypatch, "gemini-3.8-flash", "gemini-3.5-flash")

    assert isinstance(provider, FallbackChatProvider)
    # The chain itself is NOT traced (that is what produced model="FallbackChatProvider").
    assert not isinstance(provider, _Traced)
    # ...but both legs are, each carrying its own real model.
    assert isinstance(provider._primary, _Traced)
    assert provider._primary.inner._model == "gemini-3.8-flash"
    assert isinstance(provider._fallback, _Traced)
    assert provider._fallback.inner._model == "gemini-3.5-flash"
    # Both legs share the one configured location (3.8 Flash is global-only).
    assert provider._primary.inner.location == "global"
    assert provider._fallback.inner.location == "global"


def test_single_model_is_traced_exactly_once(monkeypatch):
    # Fallback equal to the primary disables the chain; the lone provider must
    # still be traced — and only once.
    provider = _build_default(monkeypatch, "gemini-3.8-flash", "gemini-3.8-flash")

    assert isinstance(provider, _Traced)
    assert not isinstance(provider.inner, _Traced)
    assert provider.inner._model == "gemini-3.8-flash"


def test_blank_fallback_disables_chain(monkeypatch):
    provider = _build_default(monkeypatch, "gemini-3.8-flash", "")

    assert isinstance(provider, _Traced)
    assert provider.inner._model == "gemini-3.8-flash"
