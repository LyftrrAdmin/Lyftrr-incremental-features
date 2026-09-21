"""Pick among candidate levels the deterministic tiers could not separate.

Reached only via ``role_resolution.adjudication_request_for``, which returns
``None`` for anything the tiers settled confidently -- 8 of 10 titles on the
measured sample. The model may answer ONLY with a level_id from the supplied
shortlist, or null. A free-text answer would put an arbitrary string where a
level_id belongs, which is exactly how an unresolvable ``nearer_role`` reached
the Reality Check modal in the realism work.

The shortlist deliberately does NOT say which candidate the deterministic tiers
preferred (``deterministic_level_id`` never enters the prompt). Showing it
would launder the existing guess rather than test it.

The candidate ``score`` is also deliberately withheld from the prompt. It is on
the skills-coverage 0-100 scale for a candidate the ranking itself surfaced,
but for an INJECTED candidate -- the guaranteed inclusion of
``deterministic_level_id`` that ``adjudication_request_for`` performs when the
ranking would otherwise omit it -- the score comes from a different
evidentiary basis: it skipped the synthetic-track and discriminating-overlap
filters and can be YoE-bonus-only. The two numbers are not comparable, but
nothing in the request tells the model that; showing both as plain
"score: 36.3" fields would let it read the injected candidate's (often lower)
number as evidence against the very answer this whole detour exists to test
fairly. Track and seniority rank carry the ordering signal a human would want
instead, without smuggling in a number that means two different things
depending on which candidate it is attached to.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from dataclasses import replace
from typing import List, Mapping, Optional, Sequence, Tuple

from pydantic import BaseModel, ConfigDict, ValidationError, field_validator

from ...config import Settings, get_settings
from ...llm.factory import get_chat_provider
from ...observability import emit_json
from ..json_extract import extract_json_object
from ..llm_schema_reflect import (
    complete_with_schema_reflection,
    format_validation_errors,
)
from ..skills.loader import resolve_profile_skill_keys
from .loader import get_level_by_id
from .role_resolution import (
    AdjudicationRequest,
    _rank_levels_by_skills,
    adjudication_request_for,
    resolve_profile_roles,
)
from .types import LevelRecord, ResolvedLevel, ResolvedRoles

log = logging.getLogger("app.taxonomy.role_adjudicator")

#: Part of the cache key (Task 3), so a prompt change invalidates by
#: construction rather than by a manual purge.
PROMPT_VERSION = "v1"

MAX_REASON_CHARS = 200
MAX_TITLE_CHARS = 200

_SYSTEM = """You map a job title to one role level from a fixed list.

You are given a person's title and a short list of CANDIDATE LEVELS (at least 2) that an
automated resolver could not tell apart. Decide which candidate best describes the work this
person actually does.

Return ONLY this JSON object and nothing else:
{"level_id": "<one of the candidate level_id values>" or null,
 "confidence": "low"|"medium"|"high",
 "reason": "<one short sentence>"}

Rules:
- "level_id" MUST be one of the candidate level_id values, copied exactly. Do not invent a level_id, do
  not return a job title, and do not return a level that is not on the list.
- "level_id" must be null when none of the candidates genuinely describes this person. Null is a real
  answer, not a failure -- a wrong level is worse than no level, because everything downstream is scored
  against it.
- Weigh the seniority rank and the core skills of each candidate against the person's stated title and
  any skills or years of experience given. A title containing a seniority word is weak evidence; the
  actual scope and nature of the work is strong evidence.
- "confidence" is "high" only when one candidate clearly fits and the others clearly do not.
- "reason" is one short sentence for a human reading logs. Nothing depends on it."""


class AdjudicationVerdict(BaseModel):
    model_config = ConfigDict(extra="ignore")

    level_id: Optional[str] = None
    confidence: str
    reason: str = ""

    @field_validator("level_id")
    @classmethod
    def _blank_is_null(cls, v: Optional[str]) -> Optional[str]:
        text = str(v or "").strip()
        return text or None

    @field_validator("confidence")
    @classmethod
    def _confidence_vocab(cls, v: str) -> str:
        val = str(v or "").strip().lower()
        if val not in ("low", "medium", "high"):
            raise ValueError("must be one of: low, medium, high")
        return val

    @field_validator("reason")
    @classmethod
    def _truncate_reason(cls, v: str) -> str:
        return str(v or "").strip()[:MAX_REASON_CHARS]


def parse_adjudication_verdict(
    text: str,
    *,
    allowed_level_ids: frozenset[str],
) -> Tuple[bool, Optional[AdjudicationVerdict], List[str]]:
    """``parse_and_validate`` for ``complete_with_schema_reflection``."""
    try:
        raw = extract_json_object(text)
    except Exception as exc:  # malformed / no JSON at all
        return False, None, [f"response was not a JSON object: {exc}"]
    try:
        verdict = AdjudicationVerdict.model_validate(raw)
    except ValidationError as exc:
        return False, None, format_validation_errors(exc)
    if verdict.level_id is not None and verdict.level_id not in allowed_level_ids:
        return (
            False,
            None,
            [
                f'"level_id" must be one of {sorted(allowed_level_ids)} or null; '
                f'got "{verdict.level_id}"'
            ],
        )
    return True, verdict, []


def _sanitize_title(title: str) -> str:
    """Strip newlines and cap length so a hostile/oversized title cannot forge
    a fake ``CANDIDATE LEVELS:`` block or blow out prompt cost (FIX 6)."""
    collapsed = " ".join(str(title or "").split())
    return collapsed[:MAX_TITLE_CHARS]


def shortlist_fingerprint(req: AdjudicationRequest) -> str:
    """Identity of the question, independent of candidate ordering.

    Sorted so the same title against the same candidate set is the same
    question regardless of what order the ranking happened to produce.

    Covers candidate IDENTITY only (the set of level_ids), not candidate
    CONTENT: the prompt also renders canonical_title, track_id,
    seniority_rank and core_skills for each candidate (see _render_request),
    none of which feed this hash. Editing a level in place -- renaming it,
    re-ranking it, rewriting its core skills -- leaves the fingerprint (and
    therefore the cache key) unchanged and keeps serving a verdict chosen
    against the old descriptions. That is intentional scope, not a gap to
    close here: a taxonomy content edit must bump PROMPT_VERSION to
    invalidate cached verdicts, the same lever a prompt wording change uses.
    """
    joined = "|".join(sorted(c.level_id for c in req.candidates))
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:16]


async def _cache_get(normalized_title: str, fingerprint: str) -> Optional[AdjudicationVerdict]:
    from ...db import get_pool

    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT chosen_level_id, confidence, reason
            FROM role_resolution_adjudication
            WHERE normalized_title = $1
              AND shortlist_fingerprint = $2
              AND prompt_version = $3
            """,
            normalized_title,
            fingerprint,
            PROMPT_VERSION,
        )
    if row is None:
        return None
    try:
        return AdjudicationVerdict(
            level_id=row["chosen_level_id"],
            confidence=str(row["confidence"]),
            reason=str(row["reason"] or ""),
        )
    except ValidationError:
        return None


async def _cache_get_safe(normalized_title: str, fingerprint: str) -> Optional[AdjudicationVerdict]:
    """No pool, no table, unreachable DB -- answer the question anyway."""
    try:
        return await _cache_get(normalized_title, fingerprint)
    except Exception as exc:
        emit_json(
            log, logging.WARNING, "taxonomy.adjudicate.cache_unavailable", op="get", error=str(exc)
        )
        return None


async def _cache_put(
    normalized_title: str,
    fingerprint: str,
    verdict: AdjudicationVerdict,
    *,
    model: str,
) -> None:
    try:
        from ...db import get_pool

        pool = await get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO role_resolution_adjudication (
                    normalized_title, shortlist_fingerprint, prompt_version,
                    chosen_level_id, confidence, reason, model, raw_response
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
                ON CONFLICT (normalized_title, shortlist_fingerprint, prompt_version)
                DO NOTHING
                """,
                normalized_title,
                fingerprint,
                PROMPT_VERSION,
                verdict.level_id,
                verdict.confidence,
                verdict.reason,
                model,
                json.dumps(verdict.model_dump()),
            )
    except Exception as exc:
        emit_json(
            log, logging.WARNING, "taxonomy.adjudicate.cache_unavailable", op="put", error=str(exc)
        )


def _render_request(
    req: AdjudicationRequest,
    *,
    skill_keys: Sequence[str] = (),
    years_experience: Optional[int] = None,
) -> str:
    lines = [f"TITLE: {_sanitize_title(req.title)}", ""]
    # The person's own evidence -- an absent field is OMITTED, never rendered
    # as "unknown": a model told "years of experience: unknown" treats that as
    # a fact about the person ("this person's tenure is unknowable") rather
    # than as "the caller didn't pass one", which skews low-YoE candidates.
    person: List[str] = []
    if skill_keys:
        person.append(f"- skills: {', '.join(sorted(skill_keys))}")
    if years_experience is not None:
        person.append(f"- years of experience: {years_experience}")
    if person:
        lines.append("PERSON:")
        lines.extend(person)
        lines.append("")
    lines.append("CANDIDATE LEVELS:")
    # req.candidates arrives sorted best-raw-score-first -- that order encodes
    # the very score this prompt withholds (see module docstring), and LLMs
    # have documented position bias over enumerated options. Re-sort into a
    # stable, score-independent order (level_id ascending) before rendering
    # so rank cannot smuggle the score back in. Do NOT change
    # AdjudicationRequest.candidates itself -- its incoming order is a
    # separate contract the failure floor and Task 1's tests depend on.
    for c in sorted(req.candidates, key=lambda c: c.level_id):
        skills = ", ".join(c.core_skills) or "(none recorded)"
        rank = "unknown" if c.seniority_rank is None else str(c.seniority_rank)
        # Deliberately no score field here -- see the module docstring.
        lines.append(
            f'- level_id: "{c.level_id}" | title: {c.canonical_title} | track: {c.track_id} '
            f"| seniority rank: {rank} | core skills: {skills}"
        )
    return "\n".join(lines)


def _model_id(settings: Settings) -> str:
    """The model identifier to record on a cached verdict.

    ``ChatProvider`` implementations (including ``FallbackChatProvider``, the
    one actually returned for Vertex when a fallback model is configured)
    expose no ``model_id`` attribute -- ``getattr(chat, "model_id", "unknown")``
    always missed and every cached row silently recorded "unknown". Same fix
    as ``aspiration_realism_llm.py``'s own cache: derive the identifier from
    settings, the same values ``llm/factory.py`` used to build the provider,
    rather than from the provider instance itself.
    """
    provider = (settings.llm_chat_provider or "mock").lower()
    if provider in ("gemini", "vertex", "google"):
        return f"{provider}/{settings.gemini_chat_model}"
    if provider == "ollama":
        return f"ollama/{settings.ollama_chat_model}"
    return provider


async def adjudicate(
    req: AdjudicationRequest,
    *,
    skill_keys: Sequence[str] = (),
    years_experience: Optional[int] = None,
) -> Optional[AdjudicationVerdict]:
    """Ask the model to pick. ``None`` when no provider is configured.

    Raises ``SchemaReflectionExhausted`` when the model cannot produce a valid
    answer; the caller floors to the deterministic pick.

    ``skill_keys``/``years_experience`` are the person's own evidence for the
    PERSON block of the prompt (see ``_render_request``); both are optional
    and simply omitted when absent.
    """
    if not req.candidates:
        # No shortlist means no permissible non-null answer: every attempt
        # would be rejected by parse_adjudication_verdict and the reflection
        # loop would burn its full billed-call budget reaching exhaustion for
        # nothing. The gate makes this unreachable today, but adjudicate is a
        # public async entry point Task 4 will call directly.
        return None

    # The cache key must not be looser than the prompt's own normalization,
    # or the table stores duplicate rows for byte-identical prompts (e.g.
    # internal double-spacing) and, worse, an untruncated multi-thousand-
    # character title can exceed the Postgres btree index row limit and
    # silently fail to cache on every request. _sanitize_title is exactly
    # the normalization _render_request applies to the title before it
    # reaches the model, so reuse it here rather than a weaker local rule.
    normalized = _sanitize_title(req.title).casefold()
    fingerprint = shortlist_fingerprint(req)
    cached = await _cache_get_safe(normalized, fingerprint)
    if cached is not None:
        emit_json(log, logging.INFO, "taxonomy.adjudicate.cache_hit", title=req.title[:80])
        return cached

    chat = get_chat_provider()
    if chat is None:
        return None

    allowed = frozenset(c.level_id for c in req.candidates)
    messages = [
        {"role": "system", "content": _SYSTEM},
        {
            "role": "user",
            "content": _render_request(
                req, skill_keys=skill_keys, years_experience=years_experience
            )
            + "\n\nReturn the JSON verdict.",
        },
    ]
    verdict, meta = await complete_with_schema_reflection(
        chat,
        messages,
        lambda text: parse_adjudication_verdict(text, allowed_level_ids=allowed),
        event_prefix="taxonomy.adjudicate",
        # Bounded classification, one shortlist in, one level_id out -- same
        # precedent as aspiration_realism_llm.py. Matters more here than
        # there: Task 3 caches verdicts, so whichever sample lands first on a
        # given request shape is frozen for every future request with that
        # shape. temperature=0.0 keeps that first sample the deterministic
        # one instead of a coin flip that becomes permanent.
        temperature=0.0,
        # Same rationale as aspiration_realism_llm.py: a single bounded
        # judgement doesn't need deep thinking, and this call sits on the
        # generate-paths path, bounded by the ~175s BullMQ worker deadline
        # (see role_resolution_adjudicate_timeout_seconds in config.py), not
        # the backend's 20s onboarding role-resolution abort. The verdict
        # schema here is three short fields (level_id, confidence, reason),
        # same order of magnitude as that call's ~60-token answer.
        thinking_level="low",
        max_output_tokens=1200,
    )
    emit_json(
        log,
        logging.INFO,
        "taxonomy.adjudicated",
        title=req.title[:80],
        reason=req.reason,
        chose=verdict.level_id,
        deterministic=req.deterministic_level_id,
        agreed=(verdict.level_id == req.deterministic_level_id),
        # meta is always a SchemaReflectMeta and always has `attempts`;
        # getattr(..., None) would hide a real AttributeError behind a
        # silent None in the one field used to measure reflection cost.
        attempts=meta.attempts,
    )
    await _cache_put(normalized, fingerprint, verdict, model=_model_id(get_settings()))
    return verdict


async def _adjudicated_leg(
    title: str,
    leg: Optional[LevelRecord],
    resolution: Optional[ResolvedLevel],
    *,
    profile_keys: frozenset[str],
    years_experience: Optional[int],
) -> Optional[LevelRecord]:
    """One leg, adjudicated if ambiguous. Never raises.

    ``leg``/``resolution`` are the deterministic tier's own answer for this
    title -- the failure floor. ``adjudication_request_for`` decides whether
    this title is even ambiguous enough to escalate; most are not (see its
    docstring), and this returns ``leg`` unchanged without ever touching the
    model.

    "Never raises" covers EVERY statement after the blank-title check: the
    ranking/shortlist computation (``_rank_levels_by_skills``,
    ``adjudication_request_for``), the model call, the ``get_level_by_id``
    hydration of the verdict, and the ``emit_json`` calls. They all sit inside
    the one ``try`` below, so each floors exactly like a provider failure.
    Two rounds of narrowing were needed to make the claim true: first only the
    ``adjudicate`` call was guarded, then only the shortlist computation as
    well, leaving ``get_level_by_id`` and three ``emit_json`` calls outside --
    and ``resolve_profile_roles_adjudicated``'s docstring leans on this
    guarantee, so a leak here is not local.
    """
    if not (title or "").strip():
        return leg
    try:
        ranked = _rank_levels_by_skills(profile_keys, years_experience=years_experience)
        req = adjudication_request_for(title, ranked, resolved=resolution)
        if req is None:
            return leg
        verdict = await adjudicate(
            req, skill_keys=tuple(sorted(profile_keys)), years_experience=years_experience
        )
        if verdict is None:
            # No chat provider configured -- same floor, different cause.
            emit_json(
                log,
                logging.INFO,
                "taxonomy.adjudicate.floored",
                title=title[:80],
                reason="no_provider",
            )
            return leg
        if verdict.level_id is None:
            # "None of these fits" is a real answer. Unresolved is a state the
            # pipeline handles; a confidently wrong level is not. This is NOT a
            # floor -- it is the model overriding the deterministic pick on
            # purpose -- so it does not emit taxonomy.adjudicate.floored.
            return None
        resolved_level = get_level_by_id(verdict.level_id)
        if resolved_level is None:
            # The verdict named a level_id that isn't loaded (should be
            # unreachable -- parse_adjudication_verdict already restricts to the
            # shortlist -- but a stale cache row could outlive a taxonomy edit).
            # Floor rather than trust an ID nothing can hydrate.
            emit_json(
                log,
                logging.WARNING,
                "taxonomy.adjudicate.floored",
                title=title[:80],
                reason="unknown_level_id",
                level_id=verdict.level_id,
            )
            return leg
        return resolved_level
    except Exception as exc:
        # Any failure -- provider error, timeout, schema exhaustion, a taxonomy
        # lookup against a half-loaded registry, even a broken log sink -- floors
        # to the deterministic pick. Never unresolved-by-failure: a degraded
        # answer is today's answer, not a worse one.
        try:
            emit_json(
                log,
                logging.WARNING,
                "taxonomy.adjudicate.floored",
                title=title[:80],
                reason="exception",
                error=str(exc),
            )
        except Exception:  # pragma: no cover - the log sink itself is broken
            pass
        return leg


async def resolve_profile_roles_adjudicated(
    current_role: str,
    target_role: str,
    *,
    skill_keys: Sequence[str] = (),
    years_experience: Optional[int] = None,
    skill_proficiency: Optional[Mapping[str, int]] = None,
    industry: Optional[str] = None,
    professional_function: Optional[str] = None,
) -> ResolvedRoles:
    """``resolve_profile_roles`` plus adjudication of ambiguous legs.

    The sync resolver runs first and unconditionally, so it remains the floor
    and can still be exercised without an event loop -- ``resolve_profile_roles``
    itself stays synchronous, pure and offline; this is an async layer ABOVE
    it, never a replacement.

    The two legs are independent (different titles, different shortlists), so
    they run CONCURRENTLY via ``asyncio.gather`` rather than one after the
    other -- this used to await start then target sequentially, ahead of
    retrieval, realism and reflexion, which meant a slow provider charged this
    step's latency twice for no reason.

    The whole step is bounded by ``asyncio.wait_for`` at
    ``role_resolution_adjudicate_timeout_seconds`` (see config.py for why that
    value is 30.0 -- this runs on the generate-paths path, a BullMQ background
    worker with a ~175s fetch deadline, NOT the backend's 20s abort on the
    onboarding role-resolution endpoint). On timeout both legs floor to their
    deterministic pick, same outcome as any other per-leg adjudication
    failure, and ``taxonomy.adjudicate.floored`` is emitted with
    ``reason="timeout"``.

    ``_adjudicated_leg`` never raises (see its own docstring) -- every
    provider/ranking failure is caught and floored INSIDE that function. So a
    failure in one leg cannot surface as an exception out of the other leg's
    ``gather`` slot; each leg's outcome (adjudicated verdict or floored pick)
    is independent of the other's success or failure. ``return_exceptions=True``
    is still passed to ``asyncio.gather`` as a second line of defence, so that
    invariant would hold even if a future edit broke ``_adjudicated_leg``'s
    own guarantee.
    """
    roles = resolve_profile_roles(
        current_role,
        target_role,
        skill_keys=skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
    )
    profile_keys = frozenset(resolve_profile_skill_keys(tuple(skill_keys)))
    timeout_seconds = float(get_settings().role_resolution_adjudicate_timeout_seconds)

    async def _leg(title: str, leg: Optional[LevelRecord], resolution: Optional[ResolvedLevel]) -> Optional[LevelRecord]:
        return await _adjudicated_leg(
            title,
            leg,
            resolution,
            profile_keys=profile_keys,
            years_experience=years_experience,
        )

    try:
        start, target = await asyncio.wait_for(
            asyncio.gather(
                _leg(current_role, roles.start, roles.start_resolution),
                _leg(target_role, roles.target, roles.target_resolution),
                return_exceptions=True,
            ),
            timeout=timeout_seconds,
        )
    except asyncio.TimeoutError:
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.adjudicate.floored",
            title=f"{current_role[:80]} / {target_role[:80]}",
            reason="timeout",
            timeout_seconds=timeout_seconds,
        )
        return roles

    # return_exceptions=True means a leg that somehow still raised comes back
    # as an exception object rather than aborting the other leg's result --
    # floor that leg exactly like any other adjudication failure rather than
    # discarding the sibling leg's successful verdict.
    if isinstance(start, BaseException):
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.adjudicate.floored",
            title=current_role[:80],
            reason="exception",
            error=str(start),
        )
        start = roles.start
    if isinstance(target, BaseException):
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.adjudicate.floored",
            title=target_role[:80],
            reason="exception",
            error=str(target),
        )
        target = roles.target

    return replace(roles, start=start, target=target)
