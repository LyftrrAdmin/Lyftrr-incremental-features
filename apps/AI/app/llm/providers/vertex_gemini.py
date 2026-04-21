"""Vertex AI Gemini chat via Google Gen AI SDK (google-genai)."""

from typing import List, Optional

from google import genai
from google.genai import types

from ..base import ChatProvider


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
    ) -> None:
        self._model = model
        self._client = genai.Client(
            vertexai=True,
            project=project.strip(),
            location=location.strip(),
            http_options=types.HttpOptions(timeout=int(timeout_s * 1000)),
        )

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

        config = (
            types.GenerateContentConfig(**config_kwargs) if config_kwargs else None
        )

        response = await self._client.aio.models.generate_content(
            model=self._model,
            contents=contents,
            config=config,
        )
        text = getattr(response, "text", None)
        if text is None:
            return ""
        return str(text).strip()
