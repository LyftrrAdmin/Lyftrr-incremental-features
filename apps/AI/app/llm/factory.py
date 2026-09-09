from functools import lru_cache

from ..config import effective_embedding_dimension, get_settings
from .base import ChatProvider, EmbeddingProvider
from .providers.mock import MockChatProvider, MockEmbeddingProvider
from .providers.ollama import OllamaChatProvider
from .providers.openai_compatible import OpenAICompatibleChatProvider
from .providers.vertex_gemini import (
    VertexGeminiChatProvider,
    VertexGeminiEmbeddingProvider,
)
from .tracing import maybe_wrap_traced_chat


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


@lru_cache
def get_chat_provider() -> ChatProvider:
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
        )
    elif p in ("vertex", "vertex_gemini", "gemini"):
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
        model = (s.gemini_chat_model or "gemini-2.5-flash").strip()
        provider = VertexGeminiChatProvider(
            project=project,
            location=location,
            model=model,
        )
    else:
        raise NotImplementedError(f"Chat provider not implemented: {p}")
    return maybe_wrap_traced_chat(provider)
