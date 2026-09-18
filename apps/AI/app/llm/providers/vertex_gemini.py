"""Vertex AI Gemini chat via Google Gen AI SDK (google-genai)."""

from typing import List, Optional

from google import genai
from google.genai import types

from ..base import ChatProvider, EmbeddingProvider
from ..retry import (
    ModelUnavailableError,
    RateLimitExceeded,
    is_model_unavailable_error,
    is_rate_limit_error,
    is_retryable_error,
    retry_with_backoff,
)


def _openai_messages_to_gemini(
    messages: List[dict],
) -> tuple[Optional[str], List[types.Content]]:
    system_chunks: List[str] = []
    contents: List[types.Content] = []
    for msg in messages:
        role = str(msg.get("role") or "user").strip().lower()
        text = str(msg.get("content") or "")
        if role == "system":
            system_chunks.append(text)
            continue
        gemini_role = "model" if role in ("assistant", "model") else "user"
        contents.append(
            types.Content(role=gemini_role, parts=[types.Part(text=text)])
        )
    system_instruction = "\n\n".join(system_chunks) if system_chunks else None
    return system_instruction, contents


class VertexGeminiChatProvider(ChatProvider):
    """Gemini on Vertex AI (Application Default Credentials)."""

    def __init__(
        self,
        *,
        project: str,
        location: str,
        model: str,
        timeout_s: float = 120.0,
        max_retries: int = 5,
        retry_initial_delay_s: float = 1.0,
        retry_max_delay_s: float = 32.0,
        retry_multiplier: float = 2.0,
    ) -> None:
        self._model = model
        self._client = genai.Client(
            vertexai=True,
            project=project.strip(),
            location=location.strip(),
            http_options=types.HttpOptions(timeout=int(timeout_s * 1000)),
        )
        # GCP-recommended truncated exponential backoff (see llm/retry.py) for
        # 429 rate-limit and transient 5xx errors from this model.
        self._max_retries = max_retries
        self._retry_initial_delay_s = retry_initial_delay_s
        self._retry_max_delay_s = retry_max_delay_s
        self._retry_multiplier = retry_multiplier

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        system_instruction, contents = _openai_messages_to_gemini(messages)
        if not contents:
            raise ValueError(
                "No user or assistant messages to send to Gemini after extracting system prompts."
            )

        config_kwargs: dict = {}
        if system_instruction:
            config_kwargs["system_instruction"] = system_instruction
        temperature = kwargs.get("temperature")
        if isinstance(temperature, (int, float)):
            config_kwargs["temperature"] = float(temperature)

        # Gemini 3-family reasoning-depth control. "low" is for cheap,
        # single-answer judgment/classification calls (e.g. the reflexion
        # domain-match checks) that don't need multi-step reasoning; "high"
        # (or leaving this unset, the default) is for calls that actually
        # need to reason through a search result or compose a real answer.
        # Unset means "let the model decide" -- exactly today's behavior for
        # every call site that doesn't pass this.
        thinking_level = kwargs.get("thinking_level")
        if isinstance(thinking_level, str) and thinking_level:
            config_kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_level=thinking_level
            )

        # Hard cap on response length. Mainly for terse classification/judge
        # calls that only ever need to emit a small JSON object -- without a
        # cap, nothing stops the model from padding its answer with extra
        # tokens, which is pure added latency for those call sites.
        max_output_tokens = kwargs.get("max_output_tokens")
        if isinstance(max_output_tokens, int) and max_output_tokens > 0:
            config_kwargs["max_output_tokens"] = max_output_tokens

        config = (
            types.GenerateContentConfig(**config_kwargs) if config_kwargs else None
        )

        async def _call():
            return await self._client.aio.models.generate_content(
                model=self._model,
                contents=contents,
                config=config,
            )

        try:
            response = await retry_with_backoff(
                _call,
                max_attempts=self._max_retries,
                initial_delay_s=self._retry_initial_delay_s,
                max_delay_s=self._retry_max_delay_s,
                multiplier=self._retry_multiplier,
                is_retryable=is_retryable_error,
            )
        except Exception as exc:
            # Retries are exhausted (or the error wasn't retryable at all).
            # Surface distinct, catchable exceptions for the two cases where
            # trying a DIFFERENT model is worth it — genuine rate limiting,
            # and the configured model itself being unavailable (wrong name,
            # not released, or no project/region access) — so a caller
            # wrapping this in FallbackChatProvider can decide to switch
            # models. Any other error (e.g. a bad request) propagates as-is:
            # a different model would not fix it.
            if is_rate_limit_error(exc):
                raise RateLimitExceeded(
                    f"Vertex model {self._model!r} still rate-limited after "
                    f"{self._max_retries} attempt(s): {exc}"
                ) from exc
            if is_model_unavailable_error(exc):
                raise ModelUnavailableError(
                    f"Vertex model {self._model!r} is unavailable "
                    f"(not found or no project/region access): {exc}"
                ) from exc
            raise
        text = getattr(response, "text", None)
        if text is None:
            return ""
        return str(text).strip()


class VertexGeminiEmbeddingProvider(EmbeddingProvider):
    """Text embeddings on Vertex AI (same ADC / project as Gemini chat)."""

    def __init__(
        self,
        *,
        project: str,
        location: str,
        model: str,
        dimension: int,
        output_dimensionality: Optional[int] = None,
        timeout_s: float = 120.0,
    ) -> None:
        self.model_id = model
        self.dimension = dimension
        self._output_dimensionality = output_dimensionality
        self._client = genai.Client(
            vertexai=True,
            project=project.strip(),
            location=location.strip(),
            http_options=types.HttpOptions(timeout=int(timeout_s * 1000)),
        )

    async def embed(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []

        sanitized = [t if str(t).strip() else " " for t in texts]
        embed_config: Optional[types.EmbedContentConfig] = None
        if self._output_dimensionality is not None:
            embed_config = types.EmbedContentConfig(
                output_dimensionality=self._output_dimensionality
            )

        batch_size = 100
        out: List[List[float]] = []

        for start in range(0, len(sanitized), batch_size):
            chunk = sanitized[start : start + batch_size]
            response = await self._client.aio.models.embed_content(
                model=self.model_id,
                contents=chunk,
                config=embed_config,
            )
            embeddings = getattr(response, "embeddings", None)
            if not embeddings:
                raise RuntimeError(
                    "Vertex embed_content returned no embeddings (check model name and IAM)."
                )
            for idx, emb in enumerate(embeddings):
                values = getattr(emb, "values", None)
                if values is None and isinstance(emb, dict):
                    values = emb.get("values")
                if not values:
                    raise RuntimeError(
                        f"Empty embedding values at batch offset {start + idx}"
                    )
                vec = [float(x) for x in values]
                if len(vec) != self.dimension:
                    raise RuntimeError(
                        f"Embedding length {len(vec)} does not match "
                        f"configured gemini_embedding_dimension={self.dimension}"
                    )
                out.append(vec)

        if len(out) != len(texts):
            raise RuntimeError("Embedding count does not match input text count")
        return out
