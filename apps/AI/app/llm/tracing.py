"""Langfuse + Vertex/GenAI OpenTelemetry instrumentation for chat completions.

Tracing is env-gated (``LLM_TRACING_ENABLED`` + Langfuse keys). When disabled or
misconfigured, providers behave exactly as before — no network calls, no import
hard-fails for optional OpenInference instrumentors.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager
from typing import Any, Iterator, List, Optional, Union

from ..config import get_settings
from ..observability import correlation_id_var, emit_json
from .base import ChatProvider

log = logging.getLogger("app.llm.tracing")

_langfuse_client: Any = None
_langfuse_init_attempted = False
_vertex_instrumented = False


def tracing_configured(settings: Any = None) -> bool:
    """True when tracing is enabled and Langfuse keys are present."""
    s = settings if settings is not None else get_settings()
    if not bool(getattr(s, "llm_tracing_enabled", False)):
        return False
    public = (getattr(s, "langfuse_public_key", "") or "").strip()
    secret = (getattr(s, "langfuse_secret_key", "") or "").strip()
    return bool(public and secret)


def get_langfuse_client() -> Any:
    """Return a Langfuse client, or None when tracing is off / unavailable."""
    global _langfuse_client, _langfuse_init_attempted
    if not tracing_configured():
        return None
    if _langfuse_client is not None:
        return _langfuse_client
    if _langfuse_init_attempted and _langfuse_client is None:
        return None
    _langfuse_init_attempted = True
    s = get_settings()
    try:
        from langfuse import Langfuse
    except ImportError:
        emit_json(
            log,
            logging.WARNING,
            "llm.tracing.langfuse_import_failed",
            detail="langfuse package not installed",
        )
        return None
    try:
        _langfuse_client = Langfuse(
            public_key=(s.langfuse_public_key or "").strip(),
            secret_key=(s.langfuse_secret_key or "").strip(),
            base_url=(s.langfuse_base_url or "https://cloud.langfuse.com").strip(),
        )
        emit_json(log, logging.INFO, "llm.tracing.langfuse_ready")
        return _langfuse_client
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "llm.tracing.langfuse_init_failed",
            error=str(exc),
        )
        _langfuse_client = None
        return None


def reset_tracing_state_for_tests() -> None:
    """Clear module singletons (tests only)."""
    global _langfuse_client, _langfuse_init_attempted, _vertex_instrumented
    _langfuse_client = None
    _langfuse_init_attempted = False
    _vertex_instrumented = False


def set_langfuse_client_for_tests(client: Any) -> None:
    """Inject a fake Langfuse client (tests only)."""
    global _langfuse_client, _langfuse_init_attempted
    _langfuse_client = client
    _langfuse_init_attempted = True


def _provider_model_id(provider: ChatProvider) -> str:
    for attr in ("_model", "model_id", "model"):
        val = getattr(provider, attr, None)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return type(provider).__name__


@contextmanager
def _generation_observation(
    *,
    name: str,
    model: str,
    messages: List[dict],
    metadata: dict,
) -> Iterator[Any]:
    """Yield a Langfuse generation observation, or None if tracing unavailable."""
    client = get_langfuse_client()
    if client is None:
        yield None
        return

    try:
        cm = client.start_as_current_observation(
            name=name,
            as_type="generation",
            model=model,
            input=messages,
            metadata=metadata,
        )
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "llm.tracing.observation_start_failed",
            error=str(exc),
        )
        yield None
        return

    generation: Any = None
    try:
        generation = cm.__enter__()
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "llm.tracing.observation_enter_failed",
            error=str(exc),
        )
        yield None
        return

    body_exc: Optional[BaseException] = None
    try:
        yield generation
    except BaseException as exc:
        body_exc = exc
        raise
    finally:
        exc_info: Union[
            tuple[None, None, None],
            tuple[type[BaseException], BaseException, Any],
        ]
        if body_exc is None:
            exc_info = (None, None, None)
        else:
            exc_info = (type(body_exc), body_exc, body_exc.__traceback__)
        try:
            cm.__exit__(*exc_info)
        except Exception as exit_exc:
            emit_json(
                log,
                logging.WARNING,
                "llm.tracing.observation_exit_failed",
                error=str(exit_exc),
            )
        try:
            client.flush()
        except Exception as flush_exc:
            emit_json(
                log,
                logging.WARNING,
                "llm.tracing.flush_failed",
                error=str(flush_exc),
            )


class TracedChatProvider:
    """Wraps any ``ChatProvider`` to emit Langfuse generations when enabled."""

    def __init__(self, inner: ChatProvider, *, model_id: Optional[str] = None) -> None:
        self._inner = inner
        self._model_id = model_id or _provider_model_id(inner)

    @property
    def inner(self) -> ChatProvider:
        return self._inner

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        reflect_attempt = kwargs.pop("reflect_attempt", None)
        route = kwargs.pop("trace_route", None)

        if not tracing_configured():
            return await self._inner.complete(messages, **kwargs)

        metadata: dict = {
            "provider": type(self._inner).__name__,
        }
        cid = correlation_id_var.get()
        if cid:
            metadata["correlation_id"] = cid
        if reflect_attempt is not None:
            metadata["reflect_attempt"] = reflect_attempt
        if route is not None:
            metadata["route"] = route

        with _generation_observation(
            name="chat.complete",
            model=self._model_id,
            messages=messages,
            metadata=metadata,
        ) as generation:
            if generation is None:
                return await self._inner.complete(messages, **kwargs)
            try:
                text = await self._inner.complete(messages, **kwargs)
            except Exception as exc:
                try:
                    generation.update(
                        level="ERROR",
                        status_message=str(exc) or type(exc).__name__,
                    )
                except Exception as update_exc:
                    emit_json(
                        log,
                        logging.WARNING,
                        "llm.tracing.observation_update_failed",
                        error=str(update_exc),
                    )
                raise
            try:
                generation.update(output=text)
            except Exception as update_exc:
                emit_json(
                    log,
                    logging.WARNING,
                    "llm.tracing.observation_update_failed",
                    error=str(update_exc),
                )
            return text


def maybe_wrap_traced_chat(provider: ChatProvider) -> ChatProvider:
    """Return a traced wrapper when LLM tracing is configured; else identity."""
    if isinstance(provider, TracedChatProvider):
        return provider
    if not tracing_configured():
        return provider
    return TracedChatProvider(provider)


def bootstrap_llm_tracing(*, chat_provider_name: str = "") -> None:
    """Init Langfuse client and Vertex/GenAI OTEL instrumentors (idempotent)."""
    if not tracing_configured():
        emit_json(log, logging.INFO, "llm.tracing.disabled")
        return

    get_langfuse_client()

    global _vertex_instrumented
    if _vertex_instrumented:
        return

    provider = (chat_provider_name or get_settings().llm_chat_provider or "").lower()
    if provider not in ("vertex", "vertex_gemini", "gemini"):
        return

    instrumented = False
    try:
        from openinference.instrumentation.google_genai import GoogleGenAIInstrumentor

        GoogleGenAIInstrumentor().instrument()
        instrumented = True
        emit_json(log, logging.INFO, "llm.tracing.google_genai_instrumented")
    except Exception as exc:
        emit_json(
            log,
            logging.INFO,
            "llm.tracing.google_genai_instrument_skip",
            error=str(exc),
        )

    try:
        from openinference.instrumentation.vertexai import VertexAIInstrumentor

        VertexAIInstrumentor().instrument()
        instrumented = True
        emit_json(log, logging.INFO, "llm.tracing.vertexai_instrumented")
    except Exception as exc:
        emit_json(
            log,
            logging.INFO,
            "llm.tracing.vertexai_instrument_skip",
            error=str(exc),
        )

    if instrumented:
        _vertex_instrumented = True


def score_fallback(
    *,
    name: str = "fallback",
    value: float = 1.0,
    fallback_reason: str = "",
    comment: str = "",
) -> None:
    """Best-effort score on the current Langfuse observation (never raises)."""
    client = get_langfuse_client()
    if client is None:
        return
    try:
        client.create_score(
            name=name,
            value=value,
            data_type="NUMERIC",
            comment=comment or fallback_reason or None,
            metadata={"fallback_reason": fallback_reason} if fallback_reason else None,
        )
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "llm.tracing.score_failed",
            error=str(exc),
        )
