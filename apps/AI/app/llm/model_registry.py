"""Explicit, per-request chat-model overrides for internal testing.

By default every call site in this codebase calls ``get_chat_provider()``
with no arguments and gets back the single globally-configured provider
(``LLM_CHAT_PROVIDER`` + friends in ``config.py``) — nothing here changes
that.

This module adds an *opt-in* per-request override on top: a caller (right
now, only the internal trajectory endpoints) can wrap its work in
``with use_model_override("gemini-2.5-flash"): ...`` and every ``get_chat_provider()``
call made anywhere *during that request* — however deep the call chain —
will transparently use the chosen model instead of the default. Nothing is
ever switched automatically or without an explicit, named choice passed in
by the caller for that one request.
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Dict, Iterator, Optional


@dataclass(frozen=True)
class ModelChoice:
    key: str
    provider: str  # "vertex" | "openai_compatible"
    model: str
    # Only used for provider == "openai_compatible"; None means "use the
    # globally-configured OPENAI_COMPATIBLE_BASE_URL".
    base_url: Optional[str] = None


# The models selectable from the internal model picker. Add new entries here
# — nothing else needs to change to make a new model choosable.
#
# All entries here are Vertex Gemini models — Groq/oss-120b has been removed
# (see PR: retry strategy + Groq removal). The production default chat
# provider (LLM_CHAT_PROVIDER=vertex, see llm/factory.py) runs
# gemini-3.8-flash as primary with automatic fallback to gemini-3.5-flash on
# rate limits; these entries let an internal caller force one model
# explicitly for a single request, with no automatic fallback (an explicit
# choice is meant to test that exact model).
SELECTABLE_CHAT_MODELS: Dict[str, ModelChoice] = {
    "gemini-3.8-flash": ModelChoice(
        key="gemini-3.8-flash",
        provider="vertex",
        model="gemini-3.8-flash",
    ),
    "gemini-3.5-flash": ModelChoice(
        key="gemini-3.5-flash",
        provider="vertex",
        model="gemini-3.5-flash",
    ),
    "gemini-2.5-flash": ModelChoice(
        key="gemini-2.5-flash",
        provider="vertex",
        model="gemini-2.5-flash",
    ),
}


_active_override: ContextVar[Optional[ModelChoice]] = ContextVar(
    "_active_chat_model_override", default=None
)


@contextmanager
def use_model_override(key: Optional[str]) -> Iterator[None]:
    """Activate ``key`` (from ``SELECTABLE_CHAT_MODELS``) for every
    ``get_chat_provider()`` call made within this ``with`` block, on this
    request only. Passing ``None`` (the default — no explicit choice made)
    is a no-op: existing behavior is unchanged.
    """
    if not key:
        yield
        return
    choice = SELECTABLE_CHAT_MODELS.get(key)
    if choice is None:
        raise ValueError(
            f"Unknown model {key!r}. Choices: {sorted(SELECTABLE_CHAT_MODELS)}"
        )
    token = _active_override.set(choice)
    try:
        yield
    finally:
        _active_override.reset(token)


def get_active_model_override() -> Optional[ModelChoice]:
    return _active_override.get()
