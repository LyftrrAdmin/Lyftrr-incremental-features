"""Chat completions via local Ollama (/api/chat)."""

from typing import List

import httpx

from ..base import ChatProvider


class OllamaChatProvider(ChatProvider):
    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_s: float = 120.0,
    ) -> None:
        base = base_url.rstrip("/")
        self._url = f"{base}/api/chat"
        self._model = model
        self._timeout = timeout_s

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        payload = {
            "model": self._model,
            "messages": messages,
            "stream": False,
        }
        opts = kwargs.get("options")
        if isinstance(opts, dict):
            payload["options"] = opts

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            r = await client.post(self._url, json=payload)
            r.raise_for_status()
            data = r.json()

        msg = data.get("message") or {}
        content = msg.get("content")
        if content is None:
            return ""
        return str(content).strip()
