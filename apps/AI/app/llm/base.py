from typing import Protocol, runtime_checkable, List


@runtime_checkable
class EmbeddingProvider(Protocol):
    """Pluggable embeddings (OpenAI, Gemini, Ollama, …)."""

    dimension: int
    model_id: str

    async def embed(self, texts: List[str]) -> List[List[float]]:
        ...


@runtime_checkable
class ChatProvider(Protocol):
    """Pluggable chat completions (OpenAI, Gemini, Ollama, …)."""

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        ...
