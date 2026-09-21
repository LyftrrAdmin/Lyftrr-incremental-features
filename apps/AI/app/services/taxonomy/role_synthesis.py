"""Synthesize a role level for a title the curated taxonomy does not cover.

A title in, a validated ``SynthesizedLevel`` or ``None`` out. No exception
escapes, and there is deliberately **no fallback**: unlike
``app/baseline/anchor_generator.py``, which falls back to ``fallback_bars_ladder``
when the model fails, a failed synthesis returns ``None`` and the user sees
today's error card. The asymmetry is intentional. A fallback BARS ladder affects
one skill for one user; a wrong synthesized level becomes a *shared* taxonomy row
that drives the questionnaire, the anchors, the scoring and the roadmap for
everybody who later types the same title.

The retry loop is otherwise copied from ``anchor_generator`` on purpose, because
that loop is proven in production: up to ``llm_max_schema_reflect``
regenerations with the validation errors fed back as a user message.

What reaches the model is narrower than what ``trajectory_generation`` already
sends: the sanitized title, industry, professional function, an experience
*band*, the user's skill keys, and the known skill catalog. Never the user id,
the email, the target role, or free-text skill labels. ``user_id`` is used only
for the per-user cap and for attribution on the provenance row -- it is never
logged, echoed, or put in a prompt.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Iterable, List, Sequence

from ...config import get_settings
from ...llm.factory import get_chat_provider
from ...observability import emit_json
from ..json_extract import extract_json_object
from ..skills.loader import list_skill_keys
from .loader import get_taxonomy
from .prompts import PROMPT_VERSION, ROLE_SYNTHESIS_SYSTEM
from .synthesis_schemas import SynthesizedLevel
from .title_gate import TitleGateResult, check_title

log = logging.getLogger("app.taxonomy.role_synthesis")

# Titles are logged at DEBUG only and truncated, matching what role_resolution.py
# already does. Every emit_json event carries the normalized key instead.
_TITLE_LOG_MAX = 80

REASON_DISABLED = "synthesis_disabled"
REASON_NO_CONNECTION = "no_connection_for_caps"
REASON_USER_CAP = "per_user_daily_cap"
REASON_GLOBAL_CAP = "global_daily_cap"
REASON_INVALID_AFTER_RETRIES = "invalid_after_retries"
REASON_PROVIDER_ERROR = "provider_error"
REASON_CURATED_FUNCTION = "function_already_curated"
REASON_OUTPUT_TITLE_REJECTED = "output_title_rejected"


def _experience_band(years_experience: int | None) -> str:
    """A band, not a number. The model does not need the exact figure."""
    if years_experience is None or years_experience < 0:
        return "unknown"
    if years_experience <= 2:
        return "0-2"
    if years_experience <= 5:
        return "3-5"
    if years_experience <= 9:
        return "6-9"
    if years_experience <= 14:
        return "10-14"
    return "15+"


def _model_id() -> str:
    """Identify the model that produced a row, for the provenance record."""
    settings = get_settings()
    provider = (settings.llm_chat_provider or "mock").lower()
    if provider == "ollama":
        return f"ollama/{settings.ollama_chat_model}"
    if provider in ("gemini", "vertex", "google"):
        return f"{provider}/{settings.gemini_chat_model}"
    return provider


def _curated_functions() -> set[str]:
    """Functions already covered by a curated track.

    A synthesized "engineering" role means the resolver should have matched it,
    so it is worth an alert rather than a second, synthetic engineering track.
    """
    functions: set[str] = set()
    for track in get_taxonomy().get("tracks") or []:
        if not isinstance(track, dict):
            continue
        if bool(track.get("is_synthetic")):
            continue
        function = str(track.get("function") or "").strip().lower()
        if function:
            functions.add(function)
    return functions


def _build_user_message(
    *,
    title: str,
    industry: str | None,
    professional_function: str | None,
    years_experience: int | None,
    skill_keys: Sequence[str],
) -> str:
    catalog = list_skill_keys()
    listed = ", ".join(sorted({key for key in skill_keys if key})) or "none"
    return "\n".join(
        [
            f"Role title: {title}",
            f"Industry: {(industry or '').strip() or 'unknown'}",
            f"Professional function: {(professional_function or '').strip() or 'unknown'}",
            f"Experience band: {_experience_band(years_experience)}",
            f"Skills the user listed: {listed}",
            f"Known skill catalog (prefer these keys): {', '.join(catalog)}",
            "",
            "Generate the role level JSON.",
        ]
    )


async def count_syntheses_today(conn: Any, *, user_id: str | None) -> tuple[int, int]:
    """Return ``(global_today, user_today)`` from the provenance table."""
    global_today = await conn.fetchval(
        "SELECT count(*) FROM role_level_synthesis WHERE created_at >= now() - interval '1 day'"
    )
    user_today = 0
    if user_id:
        user_today = await conn.fetchval(
            """
            SELECT count(*) FROM role_level_synthesis
            WHERE synthesized_by = $1::uuid
              AND created_at >= now() - interval '1 day'
            """,
            user_id,
        )
    return int(global_today or 0), int(user_today or 0)


async def check_synthesis_caps(conn: Any, *, user_id: str | None) -> str | None:
    """Return a skip reason if either cap is hit, else ``None``.

    Evaluated before the provider is touched, so a capped request costs nothing.
    A failure to *read* the counts is treated as capped rather than uncapped --
    the whole point of the caps is to bound an unbounded cost.
    """
    settings = get_settings()
    try:
        global_today, user_today = await count_syntheses_today(conn, user_id=user_id)
    except Exception:
        log.exception("taxonomy.synthesis cap check failed")
        return REASON_GLOBAL_CAP

    if user_id and user_today >= int(settings.role_synthesis_max_per_user_per_day):
        return REASON_USER_CAP
    if global_today >= int(settings.role_synthesis_max_per_day):
        return REASON_GLOBAL_CAP
    return None


def _skip(reason: str, *, key: str = "", **fields: Any) -> None:
    emit_json(
        log,
        logging.WARNING if reason in (REASON_GLOBAL_CAP, REASON_CURATED_FUNCTION) else logging.INFO,
        "taxonomy.synthesis.skipped",
        normalized_key=key or None,
        reason=reason,
        **fields,
    )


async def synthesize_level(
    conn: Any,
    title: str,
    *,
    industry: str | None = None,
    professional_function: str | None = None,
    years_experience: int | None = None,
    skill_keys: Iterable[str] = (),
    user_id: str | None = None,
) -> SynthesizedLevel | None:
    """Synthesize and validate a level for ``title``, or return ``None``.

    ``conn`` is required rather than optional: the caps are counted from
    ``role_level_synthesis``, and a version of this function that silently
    skipped them when no connection was passed would be a footgun with a
    per-day cost attached. No connection means no synthesis.
    """
    settings = get_settings()
    if not settings.role_synthesis_enabled:
        _skip(REASON_DISABLED)
        return None

    gate: TitleGateResult = check_title(title)
    if not gate.allowed:
        _skip(str(gate.reason), key=gate.normalized_key)
        return None

    key = gate.normalized_key
    log.debug("taxonomy.synthesis input title=%s", gate.cleaned[:_TITLE_LOG_MAX])

    if conn is None:
        _skip(REASON_NO_CONNECTION, key=key)
        return None

    capped = await check_synthesis_caps(conn, user_id=user_id)
    if capped is not None:
        _skip(capped, key=key)
        return None

    keys = [str(k).strip() for k in skill_keys if str(k).strip()]
    user_message = _build_user_message(
        title=gate.cleaned,
        industry=industry,
        professional_function=professional_function,
        years_experience=years_experience,
        skill_keys=keys,
    )

    max_reflect = max(0, int(settings.llm_max_schema_reflect))
    started = time.perf_counter()
    emit_json(
        log,
        logging.INFO,
        "taxonomy.synthesis.started",
        normalized_key=key,
        prompt_version=PROMPT_VERSION,
        model=_model_id(),
        max_attempts=max_reflect + 1,
    )

    chat = get_chat_provider()
    level: SynthesizedLevel | None = None
    last_errors: List[str] = []
    attempts = 0
    response_chars = 0

    try:
        for attempt in range(max_reflect + 1):
            attempts = attempt + 1
            messages: List[dict] = [
                {"role": "system", "content": ROLE_SYNTHESIS_SYSTEM},
                {"role": "user", "content": user_message},
            ]
            if last_errors:
                messages.append(
                    {
                        "role": "user",
                        "content": "Fix these validation errors and regenerate:\n- "
                        + "\n- ".join(last_errors),
                    }
                )
            # 0.2: low, but determinism is not claimed from the model. It comes
            # from persisting the first result -- the second user to type this
            # title does not reach an LLM at all.
            text = await chat.complete(messages, temperature=0.2)
            response_chars = len(text or "")
            try:
                raw = extract_json_object(text)
                level = SynthesizedLevel.model_validate(raw)
                last_errors = []
                break
            except Exception as exc:  # noqa: BLE001 - parse or validation
                level = None
                last_errors = [str(exc)]
    except Exception as exc:  # noqa: BLE001 - provider-level failure
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.failed",
            normalized_key=key,
            reason=REASON_PROVIDER_ERROR,
            error=type(exc).__name__,
            attempts=attempts,
            duration_ms=round((time.perf_counter() - started) * 1000, 2),
        )
        return None

    if level is None:
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.failed",
            normalized_key=key,
            reason=REASON_INVALID_AFTER_RETRIES,
            attempts=attempts,
            validation_errors=last_errors,
            duration_ms=round((time.perf_counter() - started) * 1000, 2),
        )
        return None

    # The model's own title is what becomes the shared row's display text, so it
    # faces the same gate as the input -- an employer name that slipped the
    # input gate must not survive here.
    output_gate = check_title(level.canonical_title)
    if not output_gate.allowed:
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.failed",
            normalized_key=key,
            reason=REASON_OUTPUT_TITLE_REJECTED,
            output_title_reason=output_gate.reason,
            attempts=attempts,
            duration_ms=round((time.perf_counter() - started) * 1000, 2),
        )
        return None

    if level.function_slug in _curated_functions():
        # The resolver should have matched this. Synthesizing a second track for
        # a function that already has a curated one hides a resolver gap behind
        # a new row, so refuse and make noise instead.
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.failed",
            normalized_key=key,
            reason=REASON_CURATED_FUNCTION,
            function_slug=level.function_slug,
            attempts=attempts,
            duration_ms=round((time.perf_counter() - started) * 1000, 2),
        )
        return None

    catalog = set(list_skill_keys())
    reused = sum(1 for skill_key in level.skill_keys if skill_key in catalog)
    emit_json(
        log,
        logging.INFO,
        "taxonomy.synthesis.completed",
        normalized_key=key,
        prompt_version=PROMPT_VERSION,
        model=_model_id(),
        function_slug=level.function_slug,
        seniority_rank=level.seniority_rank,
        skill_count=len(level.skills),
        catalog_reused=reused,
        # The provider interface returns a bare string, so there are no token
        # counts to report. Character counts are what is actually measurable.
        response_chars=response_chars,
        retries=attempts - 1,
        duration_ms=round((time.perf_counter() - started) * 1000, 2),
    )
    return level
