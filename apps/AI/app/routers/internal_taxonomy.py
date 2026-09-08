"""Internal taxonomy routes — role resolution and editorial assist."""

from __future__ import annotations

import asyncio
import logging
from typing import Literal, Optional

from fastapi import APIRouter, Header, HTTPException

from ..config import get_settings
from ..db import get_pool
from ..observability import emit_json
from ..internal_taxonomy_schemas import (
    ApplyAliasRequest,
    ApplyAliasResponse,
    ProposeAliasRequest,
    ProposeAliasResponse,
    ResolveProfileRolesRequest,
    ResolveProfileRolesResponse,
    ResolvedLevelDTO,
)
from ..services.taxonomy.alias_writer import apply_alias
from ..services.taxonomy.role_resolution import resolve_profile_roles
from ..services.taxonomy.taxonomy_assist import propose_taxonomy_alias

log = logging.getLogger("app.routers.internal_taxonomy")

router = APIRouter(prefix="/internal/taxonomy", tags=["internal-taxonomy"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


def _to_dto(resolved) -> ResolvedLevelDTO | None:
    if resolved is None:
        return None
    return ResolvedLevelDTO(
        level_id=resolved.level.level_id,
        track_id=resolved.level.track_id,
        ordinal=resolved.level.ordinal,
        canonical_title=resolved.level.canonical_title,
        confidence=resolved.confidence,
        method=resolved.method,
        score=resolved.score,
    )


def _is_synthetic_level(level_id: str) -> bool:
    """Is this level LLM-synthesized rather than curated?

    Used to keep synthetic levels out of the *trajectory* target leg. See
    ``_split_target_resolution`` for why that needs enforcing rather than
    assuming.
    """
    from ..services.taxonomy.loader import get_level_by_id

    level = get_level_by_id(level_id)
    return bool(level is not None and getattr(level, "is_synthetic", False))


def _split_target_resolution(
    resolved: ResolvedLevelDTO | None,
) -> tuple[ResolvedLevelDTO | None, ResolvedLevelDTO | None]:
    """Split one target resolution into (trajectory target, questionnaire target).

    A **curated** target serves both: the trajectory scores the goal against it,
    and the questionnaire asks about it. That is tier 1 of the questionnaire's
    degradation ladder.

    A **synthetic** target serves only the questionnaire. It must not reach
    ``resolved_target_level_id``, because the Reality Check scores the user's
    goal against that column and an LLM-invented level is not a goal anyone can
    be measured against.

    Why this is a function and not an assumption -- and it is worth reading, because
    the code looks redundant until you see the failure:

    Phase 2 reasoned that ``resolved_target_level_id`` could never hold a
    synthetic level, because the target leg is never synthesized. That is true
    and it is not sufficient. Synthesis writes a ``role_aliases`` row, and exact
    normalized alias lookup is deliberately left reachable for synthetic levels
    -- that alias row *is* the synthesis cache. Alias lookup does not know or
    care which leg is asking. So:

      * A user whose *current* role was synthesized creates the alias. Any user
        who later names that same title as their **goal** resolves the target leg
        straight onto the synthetic level, on tier 1, with no synthesis involved.
        This is reachable in phase 2 as shipped.
      * And once phase 3 synthesizes target titles, the *same* user's second
        request resolves their own aspirational title onto the level their first
        request created.

    Both are pinned by tests in tests/test_internal_taxonomy_resolve.py.
    """
    if resolved is None:
        return None, None
    if _is_synthetic_level(resolved.level_id):
        return None, resolved
    return resolved, resolved


async def _synthesize_and_write(
    body: ResolveProfileRolesRequest,
    *,
    title: str,
    leg: Literal["current", "target"],
) -> "WrittenLevel | None":
    """Synthesize a level for an unresolved title and write it, or return None.

    This is a stage *after* the resolver, not a tier inside it. The resolver
    stays synchronous, pure, offline and deterministic; everything that needs a
    connection, an event loop or a network call lives here.

    ``leg`` decides exactly two things: the provenance value written to
    ``role_level_synthesis.synthesis_origin`` so the editorial queue can be
    triaged target-first, and the label on the emitted events. It changes
    nothing about how the level is built -- a title is a title.

    **This function deliberately does not reload the taxonomy caches.** It used
    to, on the same connection, right after the write. That was correct while
    only one leg could be synthesized; with two legs running concurrently it is
    a race. Each reload rebuilds the module-global indexes from a snapshot, so
    the reload that finishes second can be built from a read taken before the
    other leg committed -- and then that leg's level exists in Postgres and is
    invisible to this process until it restarts. The caller therefore reloads
    **once, after every stage has finished**, and hydrates through
    ``_hydrate_written``. See the plan's T9.

    Takes its own connection from the pool, which is what makes concurrent legs
    safe: two concurrent transactions must not share one connection.
    ``app/db.py`` sets ``max_size=20``, so two acquires per request is nothing.
    """
    from ..services.taxonomy.role_synthesis import _model_id, synthesize_level
    from ..services.taxonomy.synthetic_level_writer import write_synthetic_level

    # Context is passed for the CURRENT leg only, and this is not a
    # micro-optimisation -- it is the difference between the feature working and
    # producing the opposite of what it exists for.
    #
    # `industry`, `professional_function`, `years_experience` and `skill_keys` all
    # describe the role the user *holds*. For the current leg they corroborate the
    # title and measurably improve the synthesis. For the target leg they describe
    # the job the user is trying to leave, and they outvote the title four to one.
    #
    # Observed on dev before this guard existed: a Riser with
    # current_role="SDE", target_role="Fashion Designer", function="Software
    # Engineering", skills=[python, react, system_design] produced a target level
    # titled **"Software Engineer"** on track `synth_swe`. The model was not wrong
    # given its input; the input was wrong. A career switcher is exactly the
    # population this phase exists to serve, so this was the feature failing in
    # its central case while looking like it worked.
    #
    # The known-skill catalog is added inside `_build_user_message` regardless, so
    # dropping the user's own skills does not cost the model its grounding in real
    # skill keys -- it only stops it inferring the wrong role.
    #
    # Experience band goes too, deliberately: the target level's seniority should
    # come from its own title ("Fashion Designer" vs "Head of Design"), not from
    # how long the user has been doing something else.
    is_current = leg == "current"
    years = body.years_experience if body.years_experience and body.years_experience > 0 else None
    pool = await get_pool()
    async with pool.acquire() as conn:
        synthesized = await synthesize_level(
            conn,
            title,
            industry=(body.industry or None) if is_current else None,
            professional_function=(
                (body.professional_function or None) if is_current else None
            ),
            years_experience=years if is_current else None,
            skill_keys=body.skill_keys if is_current else (),
            user_id=body.user_id,
        )
        if synthesized is None:
            return None

        return await write_synthetic_level(
            conn,
            title=title,
            synthesized=synthesized,
            model=_model_id(),
            user_id=body.user_id,
            origin=leg,
        )


async def _reload_taxonomy_once() -> bool:
    """Rebuild the loader indexes from Postgres. Called once per request, after
    every synthesis stage has committed.

    A bare cache invalidation is not enough: the next lazy load falls back to the
    JSON file baked into the image, which by construction contains no synthetic
    rows, so the freshly written rows would exist in Postgres and be invisible
    here until a restart.
    """
    from ..services.taxonomy.loader import load_taxonomy_from_postgres

    pool = await get_pool()
    async with pool.acquire() as conn:
        return await load_taxonomy_from_postgres(conn)


def _hydrate_written(
    written: "WrittenLevel",
    *,
    leg: Literal["current", "target"],
    reloaded: bool,
) -> ResolvedLevelDTO:
    """Turn a written level into an ordinary resolved leg.

    Hydrating through the loader means everything downstream sees the same DTO
    and the same code path, with nothing special-cased for synthetic rows.

    **Where the result may go.** A ``current`` DTO becomes
    ``ResolveProfileRolesResponse.current`` and is persisted to
    ``profiles.resolved_current_level_id``. A ``target`` DTO becomes
    ``questionnaire_target`` and *only* that: it must never reach ``target``,
    because the trajectory and the Reality Check score the user's goal against
    ``resolved_target_level_id``, and a synthesized aspirational "CTO" there
    would score the goal against a level the user already holds. That is
    invariant I1, pinned by tests/test_internal_taxonomy_resolve.py and
    apps/backend/src/services/__tests__/target-readiness-invariants.test.ts
    rather than left to this comment.
    """
    from ..services.taxonomy.loader import get_level_by_id

    level = get_level_by_id(written.level_id)
    if level is None:
        # The rows are committed, so report the level we wrote rather than
        # discarding a successful synthesis over a cache miss. Worth knowing
        # about, though: it means this process will not resolve the title on
        # tier 1 until it reloads.
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.hydration_missed",
            level_id=written.level_id,
            postgres_reload=reloaded,
            leg=leg,
        )
        return ResolvedLevelDTO(
            level_id=written.level_id,
            track_id=written.track_id,
            ordinal=written.ordinal,
            canonical_title=written.canonical_title,
            confidence="low",
            method="llm_synthesized",
            score=0.0,
        )

    return ResolvedLevelDTO(
        level_id=level.level_id,
        track_id=level.track_id,
        ordinal=level.ordinal,
        canonical_title=level.canonical_title,
        # Hard-coded, not self-reported by the model: a model's own confidence is
        # not evidence, and 'low' is what keeps the editorial-proposal trigger
        # firing on the backend so a human eventually reviews this row.
        confidence="low",
        method="llm_synthesized",
        score=0.0,
    )


@router.post("/resolve-profile-roles", response_model=ResolveProfileRolesResponse)
async def resolve_profile_roles_route(
    body: ResolveProfileRolesRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ResolveProfileRolesResponse:
    """Resolve current/target role titles to taxonomy level IDs."""
    _require_internal_key(x_internal_api_key)
    years = body.years_experience if body.years_experience and body.years_experience > 0 else None
    roles = resolve_profile_roles(
        body.current_role,
        body.target_role if body.resolve_target else "",
        skill_keys=body.skill_keys,
        years_experience=years,
        skill_proficiency=body.skill_proficiency or None,
        industry=body.industry or None,
        professional_function=body.professional_function or None,
    )
    current = _to_dto(roles.start_resolution)

    # --- synthesis stages -----------------------------------------------------
    #
    # Two legs, two independent gates, one concurrent dispatch.
    #
    # CURRENT: both flags, not either -- the per-request opt-in and the
    # service-wide kill switch -- and only when the resolver itself came back
    # empty, because synthesis never overrides a resolution.
    #
    # TARGET: its own request flag and its own kill switch, because the two legs
    # have different blast radii. `target` below keeps its exact meaning and
    # stays None for an aspirational title; the target synthesis result has a
    # different destination entirely.
    # The target leg's resolution, split by whether it is safe for the
    # trajectory. `target_dto` is what `resolved_target_level_id` may become;
    # `questionnaire_target` is what the readiness questionnaire may ask about.
    target_dto, questionnaire_target = _split_target_resolution(
        _to_dto(roles.target_resolution) if body.resolve_target else None
    )

    settings = get_settings()
    stages: list[tuple[Literal["current", "target"], str]] = []
    if (
        current is None
        and body.allow_synthesis
        and settings.role_synthesis_enabled
        and (body.current_role or "").strip()
    ):
        stages.append(("current", body.current_role))
    if (
        # `resolve_target` first: a caller that says it does not want the target
        # leg resolved must not be handed a synthesized one, and must certainly
        # not pay for the model call. Lifters go down this path on every save.
        body.resolve_target
        # Nothing resolved one already. An earlier synthesis left a role_aliases
        # row, and that row is the cache -- so this condition is also what stops
        # a repeat request paying for a second model call.
        and questionnaire_target is None
        and body.allow_target_synthesis
        and settings.role_synthesis_target_enabled
        and (body.target_role or "").strip()
    ):
        stages.append(("target", body.target_role))

    if stages:
        from ..services.taxonomy.loader import normalize_role_token

        # Dedupe identical normalized titles. Two stages for one title would
        # contend on the same pg_advisory_xact_lock(hashtext(normalized_title)),
        # so under gather they would serialize on each other for a full
        # synthesis -- exactly the wall clock the concurrency below removes. The
        # second leg is not merely slow, it is redundant: the writer's
        # ON CONFLICT path would hand back the same level anyway.
        dispatched: dict[str, Literal["current", "target"]] = {}
        aliases: dict[Literal["current", "target"], Literal["current", "target"]] = {}
        plan: list[tuple[Literal["current", "target"], str]] = []
        for leg, title in stages:
            key = normalize_role_token(title)
            owner = dispatched.get(key)
            if owner is not None:
                aliases[leg] = owner
                continue
            dispatched[key] = leg
            plan.append((leg, title))

        timeout = float(settings.role_synthesis_timeout_seconds or 12.0)

        async def _run(leg: Literal["current", "target"], title: str):
            return await asyncio.wait_for(
                _synthesize_and_write(body, title=title, leg=leg),
                timeout=timeout,
            )

        # return_exceptions: one leg's failure must not take the other down.
        # Both are degradable independently, and a target failure that discarded
        # a successful current synthesis would be a regression against phase 2.
        outcomes = await asyncio.gather(
            *[_run(leg, title) for leg, title in plan],
            return_exceptions=True,
        )

        written_by_leg: dict[Literal["current", "target"], object] = {}
        for (leg, _title), outcome in zip(plan, outcomes):
            if isinstance(outcome, asyncio.TimeoutError):
                # Benign by design. If the transaction committed before the
                # timeout fired, the next call resolves the title on tier 1 with
                # no LLM call; if it did not, nothing was written.
                emit_json(
                    log,
                    logging.WARNING,
                    "taxonomy.synthesis.timeout",
                    timeout_seconds=timeout,
                    leg=leg,
                )
                continue
            if isinstance(outcome, BaseException):
                # A failed synthesis must degrade to today's behaviour, never to
                # a 500: the caller's fallback for an unresolved leg already
                # exists.
                #
                # Emit the countable event as well as the traceback. Found the
                # hard way on dev: a write that failed on a missing column logged
                # a traceback and nothing else, so `taxonomy.synthesis.failed`
                # stayed at zero while every request was failing -- and that
                # event is what the runbook's failure-rate alert reads. A
                # degradation nobody can count is indistinguishable from the
                # feature being switched off.
                emit_json(
                    log,
                    logging.ERROR,
                    "taxonomy.synthesis.failed",
                    reason="stage_error",
                    error=type(outcome).__name__,
                    leg=leg,
                )
                log.exception(
                    "taxonomy.synthesis stage failed", exc_info=outcome
                )
                continue
            if outcome is not None:
                written_by_leg[leg] = outcome

        # Resolve the deduped legs to the level their owner wrote.
        for leg, owner in aliases.items():
            if owner in written_by_leg:
                written_by_leg[leg] = written_by_leg[owner]

        if written_by_leg:
            # Once, here, after every stage has committed -- not inside the
            # stages, where concurrent reloads race and can leave a committed
            # level invisible for the life of the process.
            try:
                reloaded = await _reload_taxonomy_once()
            except Exception as exc:  # noqa: BLE001
                emit_json(
                    log,
                    logging.ERROR,
                    "taxonomy.synthesis.failed",
                    reason="reload_error",
                    error=type(exc).__name__,
                )
                log.exception("taxonomy reload after synthesis failed")
                reloaded = False

            if "current" in written_by_leg:
                current = _hydrate_written(
                    written_by_leg["current"], leg="current", reloaded=reloaded
                )
            if "target" in written_by_leg:
                questionnaire_target = _hydrate_written(
                    written_by_leg["target"], leg="target", reloaded=reloaded
                )

    return ResolveProfileRolesResponse(
        current=current,
        # Never `questionnaire_target` -- invariant I1. And never a synthetic
        # level either, which is what _split_target_resolution guarantees.
        target=target_dto,
        questionnaire_target=questionnaire_target,
    )


@router.post("/propose-alias", response_model=ProposeAliasResponse)
async def propose_alias_route(
    body: ProposeAliasRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ProposeAliasResponse:
    """Suggest taxonomy extension for an unresolved role title (editorial queue)."""
    _require_internal_key(x_internal_api_key)
    result = propose_taxonomy_alias(
        body.title,
        skill_keys=body.skill_keys,
        years_experience=body.years_experience,
        industry=body.industry,
        near_match_level_ids=body.near_match_level_ids,
    )
    return ProposeAliasResponse(**result)


@router.post("/apply-alias", response_model=ApplyAliasResponse)
async def apply_alias_route(
    body: ApplyAliasRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ApplyAliasResponse:
    """Make an approved alias live, without waiting for a container restart.

    Refuses rather than reassigning when the normalized key already belongs to
    another level: taking a title away from its current owner would silently
    move every profile resolved through it.
    """
    _require_internal_key(x_internal_api_key)
    pool = await get_pool()
    async with pool.acquire() as conn:
        result = await apply_alias(conn, level_id=body.level_id, alias=body.alias)
    return ApplyAliasResponse(
        applied=result.applied,
        alias_key=result.alias_key,
        level_id=result.level_id,
        collided_with=result.collided_with,
        reason=result.reason,
    )
