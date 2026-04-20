from functools import lru_cache
from .base import ChatProvider, EmbeddingProvider
from .providers.mock import MockChatProvider, MockEmbeddingProvider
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
    raise NotImplementedError(f"Chat provider not implemented: {p}")
