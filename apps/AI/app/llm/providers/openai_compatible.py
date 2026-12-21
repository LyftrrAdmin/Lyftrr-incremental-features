"""Chat completions via OpenAI-compatible HTTP API (vLLM, LM Studio,
OpenRouter, Google AI Studio, etc.).

Swapping providers should be plug-and-play: change OPENAI_COMPATIBLE_BASE_URL,
OPENAI_COMPATIBLE_MODEL and OPENAI_COMPATIBLE_API_KEY and it should just work.
The one wrinkle is that "OpenAI-compatible" hosts don't all mount the chat
endpoint at the same path relative to their base URL:

  - vLLM / LM Studio / OpenRouter: {base}/v1/chat/completions
    (base URL is given WITHOUT a trailing /v1)
  - Google AI Studio's OpenAI-compat surface: {base}/chat/completions
    (base URL already ends in /openai, e.g.
     https://generativelanguage.googleapis.com/v1beta/openai)

Rather than hardcode one shape, we auto-detect from the base URL, with an
optional explicit override (OPENAI_COMPATIBLE_CHAT_PATH) for anything unusual.

Errors follow the same contract as the Vertex provider so this provider can
sit in front of a ``FallbackChatProvider``: transient failures are retried
with GCP-style backoff (``llm/retry.py``); once retries are exhausted, a
still-rate-limited call raises ``RateLimitExceeded`` and a "this model isn't
answering" failure (no eligible provider, out of credits, model down,
timeout, bad key) raises ``ModelUnavailableError``. A genuinely bad request
(400/422) propagates as-is — a different model would not fix it.

OpenRouter privacy: every request to an openrouter.ai URL carries
``provider: {"zdr": true, "data_collection": "deny"}`` so it can only be
routed to Zero Data Retention endpoints that do not collect prompts. This is
enforced in code, not left to configuration, so a missing env var can never
silently send user data to a retaining provider. If no ZDR endpoint can serve
the model, OpenRouter rejects the call and the fallback model answers.
"""

from __future__ import annotations

import logging
from typing import List, Optional
from urllib.parse import urlparse

import httpx

from ..base import ChatProvider
from ..retry import ModelUnavailableError, RateLimitExceeded, retry_with_backoff

log = logging.getLogger("app.llm.openai_compatible")

_DEFAULT_CHAT_PATH = "/v1/chat/completions"

# Provider-routing constraints sent on every OpenRouter request (see module
# docstring). ``zdr`` restricts routing to Zero Data Retention endpoints;
# ``data_collection: deny`` additionally excludes providers that store or
# train on prompts.
OPENROUTER_PRIVACY_PREFS = {"zdr": True, "data_collection": "deny"}

# Retry against the SAME model: rate limits, timeouts and transient upstream
# failures (OpenRouter returns 502 when the chosen model is down and 503 when
# no provider currently meets the routing constraints).
_RETRYABLE_STATUSES = frozenset({408, 429, 500, 502, 503, 504})
# After retries: statuses meaning "this model/route isn't answering for us" —
# worth trying a different model. 401/403 (bad key, guardrail) and 402 (out of
# credits) are configuration/account problems on this route only; the
# fallback model is unaffected, so the user still gets an answer.
_UNAVAILABLE_STATUSES = frozenset({401, 402, 403, 404, 408, 500, 502, 503, 504})


class UpstreamError(RuntimeError):
    """An error reported by the OpenAI-compatible host — either as a non-2xx
    HTTP status or, on OpenRouter, as an ``error`` object inside a 200 body.
    ``status_code`` is the HTTP-like code used for classification (None when
    the host gave none)."""

    def __init__(self, message: str, status_code: Optional[int]) -> None:
        super().__init__(message)
        self.status_code = status_code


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
    # OpenRouter, Together, etc.
    return f"{base}{_DEFAULT_CHAT_PATH}"


def is_openrouter_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host == "openrouter.ai" or host.endswith(".openrouter.ai")


def _error_code(error: object) -> Optional[int]:
    if isinstance(error, dict):
        code = error.get("code")
        if isinstance(code, int):
            return code
        if isinstance(code, str) and code.isdigit():
            return int(code)
    return None


def _error_message(error: object) -> str:
    if isinstance(error, dict):
        return str(error.get("message") or error)
    return str(error)


def _is_retryable(exc: BaseException) -> bool:
    if isinstance(exc, httpx.TransportError):  # connect/read timeouts, resets
        return True
    return isinstance(exc, UpstreamError) and exc.status_code in _RETRYABLE_STATUSES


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
        max_retries: int = 5,
        retry_initial_delay_s: float = 1.0,
        retry_max_delay_s: float = 32.0,
        retry_multiplier: float = 2.0,
    ) -> None:
        self._url = _resolve_chat_url(base_url, chat_path)
        self._model = model
        self._api_key = api_key
        self._timeout = timeout_s
        self._is_openrouter = is_openrouter_url(self._url)
        self._max_retries = max_retries
        self._retry_initial_delay_s = retry_initial_delay_s
        self._retry_max_delay_s = retry_max_delay_s
        self._retry_multiplier = retry_multiplier

    @property
    def model(self) -> str:
        return self._model

    def _payload(self, messages: List[dict], **kwargs: object) -> dict:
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
        if self._is_openrouter:
            payload["provider"] = dict(OPENROUTER_PRIVACY_PREFS)
        return payload

    async def _post_once(self, payload: dict, headers: dict) -> dict:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            r = await client.post(self._url, json=payload, headers=headers)
        try:
            data = r.json()
        except ValueError:
            data = None

        if r.status_code >= 400:
            detail = (
                _error_message(data.get("error"))
                if isinstance(data, dict) and data.get("error")
                else r.text[:300]
            )
            raise UpstreamError(f"HTTP {r.status_code}: {detail}", r.status_code)

        if not isinstance(data, dict):
            raise UpstreamError("Response body is not a JSON object", 502)

        # OpenRouter can report a failure with HTTP 200 and an `error` object
        # (and no choices) — never treat that as an empty answer.
        if data.get("error") and not data.get("choices"):
            err = data["error"]
            raise UpstreamError(_error_message(err), _error_code(err) or 502)

        choices = data.get("choices") or []
        first = choices[0] if choices else None
        if isinstance(first, dict) and (
            first.get("finish_reason") == "error" or first.get("error")
        ):
            err = first.get("error") or {}
            raise UpstreamError(
                f"Generation failed mid-response: {_error_message(err)}",
                _error_code(err) or 502,
            )
        return data

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"
        payload = self._payload(messages, **kwargs)

        try:
            data = await retry_with_backoff(
                lambda: self._post_once(payload, headers),
                max_attempts=self._max_retries,
                initial_delay_s=self._retry_initial_delay_s,
                max_delay_s=self._retry_max_delay_s,
                multiplier=self._retry_multiplier,
                is_retryable=_is_retryable,
            )
        except httpx.TransportError as exc:
            raise ModelUnavailableError(
                f"Model {self._model!r} unreachable at {self._url} after "
                f"{self._max_retries} attempt(s): {exc!r}"
            ) from exc
        except UpstreamError as exc:
            if exc.status_code == 429:
                raise RateLimitExceeded(
                    f"Model {self._model!r} still rate-limited after "
                    f"{self._max_retries} attempt(s): {exc}"
                ) from exc
            if exc.status_code in _UNAVAILABLE_STATUSES:
                raise ModelUnavailableError(
                    f"Model {self._model!r} unavailable: {exc}"
                ) from exc
            raise

        choices = data.get("choices") or []
        if not choices:
            return ""
        msg = (choices[0] or {}).get("message") or {}
        content = msg.get("content")
        if content is None:
            return ""
        return str(content).strip()
