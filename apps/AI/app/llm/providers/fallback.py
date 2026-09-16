"""Primary/fallback chat-model chain for persistent rate limiting and for a
primary model that is itself unavailable.

GCP's guidance is: retry transient/rate-limit errors with exponential
backoff first (see ``llm/retry.py`` — each provider already does this for
its own model), and only once that retry budget is exhausted should the
caller change strategy — here, by shedding the request onto a secondary
model rather than failing it outright. This wrapper is that second layer:
it calls the primary provider (which has already retried internally) and
falls back to a secondary provider for that one call in two cases:

1. ``RateLimitExceeded`` — the primary is still rate-limited after
   exhausting its own retry budget (a capacity problem).
2. ``ModelUnavailableError`` — the primary model itself can't be reached at
   all (wrong/unreleased model name, or no project/region access — e.g. a
   404 "publisher model not found"). Retrying that same model would never
   succeed, but a working secondary model lets the request still complete
   instead of failing outright.

A failure that is neither of these (e.g. a bad request) is not retried
against the fallback — falling back only ever addresses "this model isn't
answering", never "the request itself was wrong".
"""

from __future__ import annotations

import logging
from typing import List

from ..base import ChatProvider
from ..retry import ModelUnavailableError, RateLimitExceeded

log = logging.getLogger("app.llm.fallback")


class FallbackChatProvider(ChatProvider):
    """Wraps a primary and a fallback ``ChatProvider``. Every call tries the
    primary first; if it raises ``RateLimitExceeded`` (still rate-limited
    after exhausting its own retries) or ``ModelUnavailableError`` (the
    model itself can't be reached), the same call is retried once against
    the fallback provider."""

    def __init__(
        self,
        primary: ChatProvider,
        fallback: ChatProvider,
        *,
        primary_model: str,
        fallback_model: str,
    ) -> None:
        self._primary = primary
        self._fallback = fallback
        self._primary_model = primary_model
        self._fallback_model = fallback_model

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        try:
            return await self._primary.complete(messages, **kwargs)
        except (RateLimitExceeded, ModelUnavailableError) as exc:
            log.warning(
                "llm.fallback primary=%s fallback=%s reason=%s",
                self._primary_model,
                self._fallback_model,
                exc,
            )
            return await self._fallback.complete(messages, **kwargs)
