from typing import List
from ..base import ChatProvider, EmbeddingProvider


class MockEmbeddingProvider(EmbeddingProvider):
    dimension = 1536
    model_id = "mock-embed"

    async def embed(self, texts: List[str]) -> List[List[float]]:
        return [[0.0] * self.dimension for _ in texts]


class MockChatProvider(ChatProvider):
    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        return "mock: provider not configured"
