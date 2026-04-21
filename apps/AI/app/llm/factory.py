from functools import lru_cache
from .base import ChatProvider, EmbeddingProvider
from .providers.mock import MockChatProvider, MockEmbeddingProvider
from .providers.ollama import OllamaChatProvider
from .providers.openai_compatible import OpenAICompatibleChatProvider
from ..config import get_settings


@lru_cache
def get_embedding_provider() -> EmbeddingProvider:
    s = get_settings()
    p = (s.llm_embedding_provider or "mock").lower()
    if p == "mock":
        return MockEmbeddingProvider()
    raise NotImplementedError(f"Embedding provider not implemented: {p}")


@lru_cache
def get_chat_provider() -> ChatProvider:
    s = get_settings()
    p = (s.llm_chat_provider or "mock").lower()
    if p == "mock":
        return MockChatProvider()
    if p == "ollama":
        base = (s.ollama_base_url or "http://127.0.0.1:11434").rstrip("/")
        return OllamaChatProvider(base_url=base, model=s.ollama_chat_model)
    if p in ("openai_compatible", "vllm", "openai"):
        base = (s.openai_compatible_base_url or "").strip().rstrip("/")
        model = (s.openai_compatible_model or "").strip()
        if not base or not model:
            raise ValueError(
                "openai_compatible_base_url and openai_compatible_model are required "
                "(env OPENAI_COMPATIBLE_BASE_URL, OPENAI_COMPATIBLE_MODEL)"
            )
        return OpenAICompatibleChatProvider(
            base_url=base,
            model=model,
            api_key=s.openai_compatible_api_key,
        )
    if p == "gemini":
        raise ValueError(
            "Gemini chat is planned but not implemented yet. "
            "Use LLM_CHAT_PROVIDER=vllm with OPENAI_COMPATIBLE_BASE_URL and OPENAI_COMPATIBLE_MODEL "
            "(see apps/AI/.env.example). Reserve GOOGLE_API_KEY for when the gemini provider lands."
        )
    raise NotImplementedError(f"Chat provider not implemented: {p}")
