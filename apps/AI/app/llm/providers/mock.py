from typing import List
from ..base import ChatProvider, EmbeddingProvider


class MockEmbeddingProvider(EmbeddingProvider):
    """Deterministic zero vectors; width matches ``effective_embedding_dimension()``."""

    model_id = "mock-embed"

    def __init__(self, *, dimension: int) -> None:
        self.dimension = int(dimension)

    async def embed(self, texts: List[str]) -> List[List[float]]:
        return [[0.0] * self.dimension for _ in texts]


class MockChatProvider(ChatProvider):
    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        return "mock: provider not configured"
