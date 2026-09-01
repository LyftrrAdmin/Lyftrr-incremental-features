"""Chat completions via OpenAI-compatible HTTP API (vLLM, LM Studio, etc.)."""

from typing import List, Optional

import httpx

from ..base import ChatProvider


class OpenAICompatibleChatProvider(ChatProvider):
    """POST {base_url}/v1/chat/completions — same schema as OpenAI."""

    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: Optional[str] = None,
        timeout_s: float = 120.0,
    ) -> None:
        base = base_url.rstrip("/")
        self._url = f"{base}/v1/chat/completions"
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
