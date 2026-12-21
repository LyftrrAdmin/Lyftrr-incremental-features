from functools import lru_cache

from ..config import effective_embedding_dimension, get_settings
from .base import ChatProvider, EmbeddingProvider
from .providers.fallback import FallbackChatProvider
from .providers.mock import MockChatProvider, MockEmbeddingProvider
from .providers.ollama import OllamaChatProvider
from .providers.openai_compatible import OpenAICompatibleChatProvider
from .providers.vertex_gemini import (
    VertexGeminiChatProvider,
    VertexGeminiEmbeddingProvider,
)
from .tracing import maybe_wrap_traced_chat
from .model_registry import ModelChoice, get_active_model_override


@lru_cache
def get_embedding_provider() -> EmbeddingProvider:
    s = get_settings()
    p = (s.llm_embedding_provider or "vertex").lower()
    if p == "mock":
        return MockEmbeddingProvider(dimension=effective_embedding_dimension(s))
    if p in ("vertex", "vertex_gemini", "gemini"):
        project = (s.google_cloud_project or "").strip()
        location = (s.google_cloud_location or "").strip()
        if not project:
            raise ValueError(
                "Vertex embeddings require GOOGLE_CLOUD_PROJECT. "
                "Set LLM_EMBEDDING_PROVIDER=mock for offline dev, or configure GCP."
            )
        if not location:
            raise ValueError(
                "Vertex embeddings require GOOGLE_CLOUD_LOCATION (e.g. us-central1)."
            )
        model = (s.gemini_embedding_model or "text-embedding-004").strip()
        return VertexGeminiEmbeddingProvider(
            project=project,
            location=location,
            model=model,
            dimension=effective_embedding_dimension(s),
            output_dimensionality=s.gemini_embedding_output_dimensionality,
        )
    raise NotImplementedError(f"Embedding provider not implemented: {p}")


def get_chat_provider() -> ChatProvider:
    """Return the active chat provider for this call.

    If an internal caller activated a per-request model override (see
    ``llm/model_registry.py``), that model is built fresh and used instead
    of the globally-configured default below. Everyone else — the large
    majority of call sites — is unaffected.
    """
    override = get_active_model_override()
    if override is not None:
        return maybe_wrap_traced_chat(_build_chat_provider_for_choice(override))
    return _get_default_chat_provider()


def _build_chat_provider_for_choice(choice: ModelChoice) -> ChatProvider:
    s = get_settings()
    if choice.provider in ("vertex", "vertex_gemini", "gemini"):
        project = (s.google_cloud_project or "").strip()
        location = (s.google_cloud_location or "").strip()
        if not project or not location:
            raise ValueError(
                f"Model override {choice.key!r} requires GOOGLE_CLOUD_PROJECT and "
                "GOOGLE_CLOUD_LOCATION to be configured."
            )
        return VertexGeminiChatProvider(
            project=project,
            location=location,
            model=choice.model,
            max_retries=s.llm_retry_max_attempts,
            retry_initial_delay_s=s.llm_retry_initial_delay_s,
            retry_max_delay_s=s.llm_retry_max_delay_s,
            retry_multiplier=s.llm_retry_multiplier,
        )
    if choice.provider in ("openai_compatible", "vllm", "openai"):
        base = (choice.base_url or s.openai_compatible_base_url or "").strip().rstrip("/")
        if not base:
            raise ValueError(
                f"Model override {choice.key!r} has no base_url and "
                "OPENAI_COMPATIBLE_BASE_URL is not configured."
            )
        return OpenAICompatibleChatProvider(
            base_url=base, model=choice.model, api_key=s.openai_compatible_api_key
        )
    raise NotImplementedError(f"Model override provider not implemented: {choice.provider}")


@lru_cache
def _get_default_chat_provider() -> ChatProvider:
    s = get_settings()
    p = (s.llm_chat_provider or "mock").lower()
    if p == "mock":
        provider: ChatProvider = MockChatProvider()
    elif p == "ollama":
        base = (s.ollama_base_url or "http://127.0.0.1:11434").rstrip("/")
        provider = OllamaChatProvider(base_url=base, model=s.ollama_chat_model)
    elif p in ("openai_compatible", "vllm", "openai"):
        base = (s.openai_compatible_base_url or "").strip().rstrip("/")
        model = (s.openai_compatible_model or "").strip()
        if not base or not model:
            raise ValueError(
                "openai_compatible_base_url and openai_compatible_model are required "
                "(env OPENAI_COMPATIBLE_BASE_URL, OPENAI_COMPATIBLE_MODEL)"
            )
        provider = OpenAICompatibleChatProvider(
            base_url=base,
            model=model,
            api_key=s.openai_compatible_api_key,
            chat_path=(s.openai_compatible_chat_path or "").strip() or None,
            **_retry_kwargs(s),
        )
        fallback_choice = (s.llm_chat_fallback_provider or "").strip().lower()
        if fallback_choice:
            if fallback_choice not in ("vertex", "vertex_gemini", "gemini"):
                raise ValueError(
                    f"LLM_CHAT_FALLBACK_PROVIDER={fallback_choice!r} is not supported "
                    "(only 'vertex', which uses GEMINI_CHAT_MODEL / "
                    "GEMINI_FALLBACK_CHAT_MODEL)"
                )
            # The non-Vertex primary has already retried internally; once it is
            # rate-limited or unavailable (e.g. no Zero Data Retention endpoint
            # on OpenRouter, out of credits), the same call goes to the Vertex
            # Gemini chain. Each real model is traced individually (see below).
            vertex_chain = _build_vertex_chat_chain(s)
            return FallbackChatProvider(
                maybe_wrap_traced_chat(provider),
                vertex_chain,
                primary_model=model,
                fallback_model=(s.gemini_chat_model or "gemini-3.8-flash").strip(),
            )
    elif p in ("vertex", "vertex_gemini", "gemini"):
        return _build_vertex_chat_chain(s)
    else:
        raise NotImplementedError(f"Chat provider not implemented: {p}")
    return maybe_wrap_traced_chat(provider)


def _retry_kwargs(s) -> dict:
    return dict(
        max_retries=s.llm_retry_max_attempts,
        retry_initial_delay_s=s.llm_retry_initial_delay_s,
        retry_max_delay_s=s.llm_retry_max_delay_s,
        retry_multiplier=s.llm_retry_multiplier,
    )


def _build_vertex_chat_chain(s) -> ChatProvider:
    """Vertex Gemini primary (GEMINI_CHAT_MODEL), optionally backed by
    GEMINI_FALLBACK_CHAT_MODEL. Returned already traced — callers must not
    wrap the result again."""
    project = (s.google_cloud_project or "").strip()
    location = (s.google_cloud_location or "").strip()
    if not project:
        raise ValueError(
            "Vertex AI requires GOOGLE_CLOUD_PROJECT (GCP project ID). "
            "Set LLM_CHAT_PROVIDER=vertex and configure project/location."
        )
    if not location:
        raise ValueError(
            "Vertex AI requires GOOGLE_CLOUD_LOCATION (e.g. us-central1)."
        )
    primary_model = (s.gemini_chat_model or "gemini-3.8-flash").strip()
    fallback_model = (s.gemini_fallback_chat_model or "").strip()
    retry_kwargs = _retry_kwargs(s)
    primary_provider = VertexGeminiChatProvider(
        project=project,
        location=location,
        model=primary_model,
        **retry_kwargs,
    )
    if fallback_model and fallback_model != primary_model:
        # GCP retry guidance: exhaust backoff against the primary model
        # first (handled inside VertexGeminiChatProvider); only once
        # that's still rate-limited do we shed the request onto a
        # secondary model instead of failing it.
        fallback_provider = VertexGeminiChatProvider(
            project=project,
            location=location,
            model=fallback_model,
            **retry_kwargs,
        )
        # Trace each real model, not the chain: the Langfuse generation
        # must carry the model that actually answered (primary or
        # fallback). Wrapping FallbackChatProvider itself records the
        # wrapper's class name as the model and loses per-model cost.
        return FallbackChatProvider(
            maybe_wrap_traced_chat(primary_provider),
            maybe_wrap_traced_chat(fallback_provider),
            primary_model=primary_model,
            fallback_model=fallback_model,
        )
    return maybe_wrap_traced_chat(primary_provider)


# Back-compat: existing call sites (rag_job_runner's per-event-loop cache reset,
# test_llm_tracing's fixture) call `get_chat_provider.cache_clear()` expecting the
# same lru_cache semantics get_chat_provider used to have directly. Delegate so
# they keep working unchanged.
get_chat_provider.cache_clear = _get_default_chat_provider.cache_clear  # type: ignore[attr-defined]
get_chat_provider.cache_info = _get_default_chat_provider.cache_info  # type: ignore[attr-defined]
