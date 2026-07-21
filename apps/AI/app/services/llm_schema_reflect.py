"""Rule-based LLM schema reflection: validate → feed errors back → regenerate.

Pattern mirrors ``baseline/anchor_generator.py``: on Pydantic/rule validation failure,
append structured errors to the conversation and re-call the same agent before the
caller takes a deterministic/catalog fallback.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Callable, List, Optional, Tuple, TypeVar, cast

from pydantic import ValidationError

from ..config import get_settings
from ..llm.base import ChatProvider
from ..observability import emit_json

log = logging.getLogger("app.services.llm_schema_reflect")

T = TypeVar("T")

ParseAndValidate = Callable[[str], Tuple[bool, Optional[object], List[str]]]


@dataclass(frozen=True)
class SchemaReflectMeta:
    """Outcome metadata for callers (batch logs, Langfuse tags)."""

    attempts: int
    reflected: bool
    validation_errors: Optional[List[str]]


class SchemaReflectionExhausted(Exception):
    """Raised when every completion attempt fails schema/rule validation."""

    def __init__(self, errors: List[str], *, attempts: int) -> None:
        self.errors = list(errors)
        self.attempts = int(attempts)
        preview = "; ".join(self.errors[:5]) if self.errors else "unknown"
        super().__init__(
            f"schema reflection exhausted after {self.attempts} attempt(s): {preview}"
        )


def format_validation_errors(exc: ValidationError) -> List[str]:
    """Turn Pydantic errors into short, rule-based agent feedback lines."""
    lines: List[str] = []
    for err in exc.errors():
        loc = ".".join(str(p) for p in err.get("loc", ())) or "(root)"
        msg = str(err.get("msg") or "invalid")
        lines.append(f"{loc}: {msg}")
    return lines or ["validation failed"]


def _is_provider_outage(exc: BaseException) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    msg = str(exc).lower()
    return "timeout" in msg or "rate limit" in msg or "429" in msg or "unavailable" in msg


def _reflection_user_message(errors: List[str]) -> str:
    bullets = "\n- ".join(errors)
    return f"Fix these validation errors and regenerate:\n- {bullets}"


async def complete_with_schema_reflection(
    chat: ChatProvider,
    messages: List[dict],
    parse_and_validate: ParseAndValidate,
    *,
    max_reflect: Optional[int] = None,
    temperature: float = 0.25,
    event_prefix: str = "llm.schema_reflect",
    **complete_kwargs: object,
) -> Tuple[T, SchemaReflectMeta]:
    """Complete, validate, and on failure re-prompt with rule-based errors.

    ``parse_and_validate(text)`` must return ``(ok, value, errors)``. On ``ok``
    and a non-None ``value``, that value is returned. Otherwise ``errors`` are
    fed back to the agent for up to ``max_reflect`` additional attempts
    (default from ``LLM_MAX_SCHEMA_REFLECT``, typically 2 → 3 total tries).

    Provider outages (timeout / rate limit) are re-raised immediately without
    consuming further reflection budget.
    """
    settings = get_settings()
    reflect_budget = (
        int(max_reflect)
        if max_reflect is not None
        else int(getattr(settings, "llm_max_schema_reflect", 2))
    )
    if reflect_budget < 0:
        reflect_budget = 0

    base_messages = [dict(m) for m in messages]
    last_errors: List[str] = []
    attempts = 0

    for attempt_index in range(reflect_budget + 1):
        attempts = attempt_index + 1
        turn_messages = list(base_messages)
        if last_errors:
            turn_messages.append(
                {"role": "user", "content": _reflection_user_message(last_errors)}
            )
            emit_json(
                log,
                logging.INFO,
                f"{event_prefix}.attempt",
                attempt=attempts,
                reflected=True,
                error_count=len(last_errors),
            )

        try:
            text = await chat.complete(
                turn_messages,
                temperature=temperature,
                reflect_attempt=attempts,
                **complete_kwargs,
            )
        except Exception as exc:
            if _is_provider_outage(exc):
                raise
            raise

        ok, value, errors = parse_and_validate(text if isinstance(text, str) else str(text))
        if ok and value is not None:
            return cast(T, value), SchemaReflectMeta(
                attempts=attempts,
                reflected=attempts > 1,
                validation_errors=None,
            )

        last_errors = [str(e) for e in (errors or []) if str(e).strip()]
        if not last_errors:
            last_errors = ["parse_and_validate returned ok=False without errors"]

    emit_json(
        log,
        logging.WARNING,
        f"{event_prefix}.exhausted",
        attempts=attempts,
        error_count=len(last_errors),
        validation_errors=last_errors[:20],
    )
    raise SchemaReflectionExhausted(last_errors, attempts=attempts)
