"""GCP-style truncated exponential backoff for LLM calls.

Follows Google Cloud's documented retry strategy for rate-limited /
transient-error APIs (see https://cloud.google.com/storage/docs/retry-strategy
and the Vertex AI / google-genai client defaults): only retry errors that are
actually retryable (429 rate limit, 500/503 transient server errors), back
off exponentially starting from a short initial delay, double the delay each
attempt up to a capped maximum, add random ("full") jitter so concurrent
requests don't retry in lockstep, and give up after a fixed number of
attempts rather than retrying forever.
"""

from __future__ import annotations

import asyncio
import logging
import random
from typing import Awaitable, Callable, Optional, TypeVar

log = logging.getLogger("app.llm.retry")

T = TypeVar("T")


class RateLimitExceeded(RuntimeError):
    """Raised when a chat provider call is still rate-limited after
    exhausting its own retry budget. Callers (e.g. FallbackChatProvider) can
    catch this specifically to switch to a secondary model, as distinct from
    any other, non-retryable failure."""


class ModelUnavailableError(RuntimeError):
    """Raised when the configured model itself is unreachable — a 404
    "publisher model not found" (wrong name, not yet released, or the
    project/region lacks access), not a transient capacity problem. Not
    retryable against the same model, but — unlike a genuine bad request —
    a different model may well work, so callers (e.g. FallbackChatProvider)
    can catch this to switch to a secondary model too."""


def is_model_unavailable_error(exc: BaseException) -> bool:
    """Best-effort detection of a "model not found / no access" error, e.g.
    Vertex's 404 NOT_FOUND for an unrecognized or not-yet-accessible
    publisher model name. Distinct from a rate limit or a transient 5xx —
    retrying the SAME model will never succeed, but a different model can."""
    code = getattr(exc, "code", None)
    if code in (404, "404", "NOT_FOUND"):
        return True
    status_code = getattr(exc, "status_code", None)
    if status_code == 404:
        return True
    response = getattr(exc, "response", None)
    if response is not None and getattr(response, "status_code", None) == 404:
        return True
    text = str(exc).lower()
    if "not_found" not in text and "404" not in text:
        return False
    return "model" in text or "publisher" in text


def is_rate_limit_error(exc: BaseException) -> bool:
    """Best-effort detection of a 429 / RESOURCE_EXHAUSTED rate-limit error
    across the SDKs this codebase talks to (google-genai's Vertex client,
    httpx for openai-compatible hosts)."""
    code = getattr(exc, "code", None)
    if code in (429, "429", "RESOURCE_EXHAUSTED"):
        return True
    status_code = getattr(exc, "status_code", None)
    if status_code == 429:
        return True
    response = getattr(exc, "response", None)
    if response is not None and getattr(response, "status_code", None) == 429:
        return True
    text = str(exc).lower()
    return "429" in text or "resource_exhausted" in text or "rate limit" in text or "quota" in text


def is_transient_server_error(exc: BaseException) -> bool:
    """5xx / temporarily-unavailable errors — safe to retry against the same
    model (unlike a rate limit, these aren't a reason to switch models)."""
    code = getattr(exc, "code", None)
    if code in (500, 503, "500", "503", "UNAVAILABLE", "INTERNAL"):
        return True
    status_code = getattr(exc, "status_code", None)
    if status_code in (500, 503):
        return True
    response = getattr(exc, "response", None)
    if response is not None and getattr(response, "status_code", None) in (500, 503):
        return True
    text = str(exc).lower()
    return "503" in text or "unavailable" in text or "internal error" in text


def is_retryable_error(exc: BaseException) -> bool:
    return is_rate_limit_error(exc) or is_transient_server_error(exc)


async def retry_with_backoff(
    fn: Callable[[], Awaitable[T]],
    *,
    max_attempts: int = 5,
    initial_delay_s: float = 1.0,
    max_delay_s: float = 32.0,
    multiplier: float = 2.0,
    is_retryable: Callable[[BaseException], bool] = is_retryable_error,
    on_retry: Optional[Callable[[int, float, BaseException], None]] = None,
) -> T:
    """Truncated exponential backoff with full jitter (GCP/AWS recommended
    shape) around a single async call.

    Makes up to ``max_attempts`` total attempts (the first call plus
    ``max_attempts - 1`` retries) as long as ``is_retryable(exc)`` is True.
    The delay before each retry doubles (``multiplier``), is capped at
    ``max_delay_s``, and is randomized uniformly in ``[0, delay]`` so many
    concurrent callers don't all retry at the same instant. A non-retryable
    error, or exhausting the attempt budget, re-raises the last exception.
    """
    attempt = 0
    delay = initial_delay_s
    while True:
        attempt += 1
        try:
            return await fn()
        except Exception as exc:  # noqa: BLE001 - deliberately broad; re-raised when not retryable/exhausted
            if attempt >= max_attempts or not is_retryable(exc):
                raise
            sleep_s = random.uniform(0, min(delay, max_delay_s))
            if on_retry:
                on_retry(attempt, sleep_s, exc)
            else:
                log.warning(
                    "llm.retry attempt=%s/%s sleep_s=%.2f error=%s",
                    attempt,
                    max_attempts,
                    sleep_s,
                    exc,
                )
            await asyncio.sleep(sleep_s)
            delay = min(delay * multiplier, max_delay_s)
