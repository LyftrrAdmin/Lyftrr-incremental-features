"""Chat completions via OpenAI-compatible HTTP API (vLLM, LM Studio, Groq,
OpenRouter, Google AI Studio, etc.).

Swapping providers should be plug-and-play: change OPENAI_COMPATIBLE_BASE_URL,
OPENAI_COMPATIBLE_MODEL and OPENAI_COMPATIBLE_API_KEY and it should just work.
The one wrinkle is that "OpenAI-compatible" hosts don't all mount the chat
endpoint at the same path relative to their base URL:

  - vLLM / LM Studio / Groq / OpenRouter: {base}/v1/chat/completions
    (base URL is given WITHOUT a trailing /v1, e.g. https://api.groq.com/openai)
  - Google AI Studio's OpenAI-compat surface: {base}/chat/completions
    (base URL already ends in /openai, e.g.
     https://generativelanguage.googleapis.com/v1beta/openai)

Rather than hardcode one shape, we auto-detect from the base URL, with an
optional explicit override (OPENAI_COMPATIBLE_CHAT_PATH) for anything unusual.
"""

from typing import List, Optional

import httpx

from ..base import ChatProvider

_DEFAULT_CHAT_PATH = "/v1/chat/completions"


def _resolve_chat_url(base_url: str, chat_path: Optional[str] = None) -> str:
    base = base_url.rstrip("/")

    # Caller already gave the full endpoint — use it verbatim.
    if base.endswith("/chat/completions"):
        return base

    # Explicit override wins (e.g. set OPENAI_COMPATIBLE_CHAT_PATH=/chat/completions
    # for providers, like Google AI Studio, that don't use the /v1 prefix).
    if chat_path:
        return f"{base}/{chat_path.strip('/')}"

    # Google's Gemini OpenAI-compatibility layer mounts endpoints directly
    # under .../openai/ with no extra /v1 segment — detect it automatically
    # so no manual override is needed for the common case.
    if base.endswith("/openai") and "generativelanguage.googleapis.com" in base:
        return f"{base}/chat/completions"

    # Default: standard OpenAI-compatible shape used by vLLM, LM Studio,
    # Groq, OpenRouter, Together, etc.
    return f"{base}{_DEFAULT_CHAT_PATH}"


class OpenAICompatibleChatProvider(ChatProvider):
    """POST {base_url}/v1/chat/completions (or the provider's equivalent) —
    same request/response schema as OpenAI's Chat Completions API."""

    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: Optional[str] = None,
        timeout_s: float = 120.0,
        chat_path: Optional[str] = None,
    ) -> None:
        self._url = _resolve_chat_url(base_url, chat_path)
        self._model = model
        self._api_key = api_key
        self._timeout = timeout_s

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"

        payload: dict = {
            "model": self._model,
            "messages": messages,
            "stream": False,
            # Explicit output budget: some hosted OpenAI-compatible gateways
            # default to a small completion limit, truncating large JSON
            # documents (trajectory generation) mid-string.
            "max_tokens": 8192,
        }
        temperature = kwargs.get("temperature")
        if isinstance(temperature, (int, float)):
            payload["temperature"] = float(temperature)

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            r = await client.post(self._url, json=payload, headers=headers)
            r.raise_for_status()
            data = r.json()

        choices = data.get("choices") or []
        if not choices:
            return ""
        msg = (choices[0] or {}).get("message") or {}
        content = msg.get("content")
        if content is None:
            return ""
        return str(content).strip()
