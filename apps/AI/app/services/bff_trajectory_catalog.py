"""Map ``career_trajectories`` catalog rows to BFF path cards and milestone payloads.

Used by ``/internal/trajectory/*`` only (Node worker). Combines lexical retrieval from
``fetch_trajectory_search`` with optional dense ANN when embeddings are configured.
"""

from __future__ import annotations

import ast
import asyncio
import copy
import logging
import math
import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Tuple

from rapidfuzz import fuzz

from ..config import Settings, get_settings
from ..db import get_pool
from ..derivation import enrich_milestones_payload
from ..derivation.validation import (
    clip_row,
    is_banned_only,
    split_undertakings,
    to_imperative,
)
from ..llm.factory import get_embedding_provider
from ..observability import emit_json, search_query_shape
from ..schemas import TrajectorySearchItem
from .career_intent import apply_stated_career_move, filter_catalog_by_salary_dip
from .embedding_retrieval import (
    fetch_nearest_trajectory_ids_by_embedding,
    fetch_trajectory_similarity_by_ids,
)
from .grounding_cache import new_request_scope
from .hybrid_retrieve import rrf_merge, sort_ids_by_rrf
from .movement_classify import (
    Movement,
    classify_catalog_by_movement,
    catalog_start_level,
    catalog_target_level,
    classify_movement,
    filter_catalog_by_movement,
    level_seniority,
    movement_to_transition_type,
    overshoot_penalty,
    transition_type_boost,
    vertical_exact_target_boost,
)
from .profile_skill_match import (
    profile_skill_overlap_score,
)
from .role_domain import (
    DOMAIN_GROUPS,
    GENERIC_DOMAIN_TOKENS,
    ROLE_STOPWORDS,
    DomainRef,
    DomainVerdict,
    compare_domains,
    domain_group_indexes,
    taxonomy_function,
    tokenize_role_text,
)
from .skills.loader import (
    catalog_skill_keys,
    get_skill_by_key,
    lookup_skill_key,
    resolve_profile_skill_keys,
)
from .taxonomy.loader import (
    expand_aliases_for_levels,
    lookup_level,
    resolve_profile_roles,
)
from .taxonomy.types import ResolvedRoles
from .taxonomy.role_level_skills_loader import (
    get_level_skill_expectations,
    score_expectation_coverage,
)
from .trajectory_catalog_fallback import (
    ProfileFallbackContext,
    ensure_catalog_entry_for_query,
)
from .bff_retrieval_gate import (
    FallbackReason,
    assess_bff_retrieval_sufficiency,
    collect_near_miss_titles,
)
from .trajectory_focus_curation import apply_focus_to_details_cache
from .trajectory_retrieval import (
    fetch_trajectories_by_ids,
    fetch_trajectory_search,
)

log = logging.getLogger("app.bff_trajectory_catalog")

MAX_PATH_CARDS = 4
LEXICAL_FETCH_LIMIT = 16
DENSE_FETCH_LIMIT = 10
MAX_SKILLS_YOU_WILL_BUILD = 20
# Domain classification lives in ``role_domain.py`` now. It used to be the
# hand-maintained ``_DOMAIN_GROUPS`` keyword tuple defined right here, whose
# per-function gaps were each discovered through a production incident
# (fashion->sales, then marketing). The keyword lists survive as a *fallback*
# for roles that do not resolve to a taxonomy level; the primary mechanism is
# ``TrackRecord.function``. These aliases keep the old private names working
# for existing callers/tests.
_ROLE_STOPWORDS = ROLE_STOPWORDS
_GENERIC_DOMAIN_TOKENS = GENERIC_DOMAIN_TOKENS
_DOMAIN_GROUPS = DOMAIN_GROUPS


@dataclass
class ProfileFields:
    current_role: str = ""
    target_role: str = ""
    years_experience: int = 0
    skills: Tuple[str, ...] = ()
    industry: str = ""
    career_ambition: Optional[str] = None
    target_timeline: Optional[str] = None
    resolved_current_level_id: Optional[str] = None
    resolved_target_level_id: Optional[str] = None
    role_resolution_input_hash: Optional[str] = None
    professional_function: str = ""
    movement_type: Optional[str] = None
    salary_dip_comfort: Optional[str] = None
    # Canonical skill_key → BARS 0–3 from user_skills (empty when unknown).
    skill_proficiency: Mapping[str, int] = field(default_factory=dict)
    raw_profile: Optional[Mapping[str, Any]] = None


# Machine-readable vocabulary for the ``matchTier`` card field. This is a
# frontend-facing contract: values are stable strings, and a consumer that does
# not recognise one must fall back to showing nothing rather than guessing.
#
# Every tier is derived from the SAME level comparison that produces the
# identity leg (``_identity_with_tier``), so the tier and ``identityPct`` can
# never disagree -- there is exactly one comparison and it emits both.
#
#   "exact"                    the candidate's target level IS the asked-for
#                              level (same level id, or a same-track sibling at
#                              the same seniority rung). Identity base 100.
#   "one_level_above"          candidate targets exactly one rung ABOVE the ask
#                              -- an overshoot the Riser did not ask for.
#   "two_or_more_levels_above" candidate targets two or more rungs above.
#   "below_ask"                candidate targets BELOW the ask (undershoot).
#   "different_track"          candidate's target is on another track entirely.
#   "unresolved"               no level comparison was possible -- either side
#                              unresolved, or seniority unknown on one of them.
#                              The identity leg then comes from the title-free
#                              WRatio fallback, or there is no catalog row at
#                              all (stub cards). NOT a verdict: absence of
#                              evidence, not evidence of a poor match.
MATCH_TIER_EXACT = "exact"
MATCH_TIER_ONE_ABOVE = "one_level_above"
MATCH_TIER_TWO_OR_MORE_ABOVE = "two_or_more_levels_above"
MATCH_TIER_BELOW_ASK = "below_ask"
MATCH_TIER_DIFFERENT_TRACK = "different_track"
MATCH_TIER_UNRESOLVED = "unresolved"

MATCH_TIERS = (
    MATCH_TIER_EXACT,
    MATCH_TIER_ONE_ABOVE,
    MATCH_TIER_TWO_OR_MORE_ABOVE,
    MATCH_TIER_BELOW_ASK,
    MATCH_TIER_DIFFERENT_TRACK,
    MATCH_TIER_UNRESOLVED,
)


@dataclass(frozen=True)
class DualFitScore:
    """The three legs of the match score, plus the blend.

    Field names predate the third leg and are deliberately NOT renamed -- they
    are read by six call sites including the observability payloads. Read them
    as:

    * ``role_fit``  -> the IDENTITY leg ("is this the transition I asked
      for?"). Taxonomy-derived when both levels resolve; the title-free WRatio
      base otherwise. ``role_fit_source`` says which.
    * ``skill_fit`` -> the READINESS leg ("how close am I to being able to do
      it?"), ``skill_fit_source`` says which metric produced it.
    * ``fit`` -> the FIT leg ("of the valid paths, which suits me?"), cosine
      similarity between a title-free profile query and the row's stored
      ``embedding``. ``None`` whenever embeddings are unavailable.

    ``combined_fit`` blends IDENTITY and READINESS ONLY. Fit is deliberately
    not in it: it is fit-WITHIN-identity and is applied as a within-tier
    ordering signal (``dual_fit_sort_key``), never as a weighted term.
    """

    role_fit: float
    skill_fit: float | None
    combined_fit: float
    # Which metric produced ``skill_fit``: "expectations" (destination-level
    # coverage), "document" (profile-vs-document bag overlap, capped), or None
    # when there is no skill leg at all. The two metrics are NOT on the same
    # scale, so a result set mixing them is a ranking hazard -- carry the label
    # so a mixed-regime page is diagnosable from the logs.
    skill_fit_source: str | None = None
    # "taxonomy" when the identity leg was computed from level relationships,
    # "title_fallback" when a level did not resolve and the WRatio base stood
    # in, "generated" when the row IS the stated transition by construction.
    # The two are not on the same scale either -- WRatio floors near 47 for an
    # unrelated role while taxonomy identity reaches 20 -- so a mixed page has
    # to be diagnosable here too.
    role_fit_source: str | None = None
    fit: float | None = None
    # "embedding" when a vector comparison produced ``fit``; None when the leg
    # is absent (mock provider, unconfigured embeddings, row has no stored
    # embedding, or the embed call failed).
    fit_source: str | None = None
    # One of ``MATCH_TIERS`` -- the identity relationship in machine-readable
    # form, emitted by the SAME comparison that produced ``role_fit`` (see
    # ``_identity_with_tier``). Never recompute it from titles or levels
    # independently: two derivations of "how far above the ask is this?" will
    # eventually disagree, and the card would show a label contradicting its
    # own number. "unresolved" whenever the taxonomy comparison could not run.
    match_tier: str = MATCH_TIER_UNRESOLVED


def _parse_skill_proficiency(profile: Mapping[str, Any]) -> Dict[str, int]:
    raw = profile.get("skill_proficiency") or profile.get("skillProficiency") or {}
    if not isinstance(raw, Mapping):
        return {}
    out: Dict[str, int] = {}
    for key, value in raw.items():
        k = str(key or "").strip()
        if not k:
            continue
        try:
            out[k] = max(0, min(3, int(value)))
        except (TypeError, ValueError):
            continue
    return out


def _stated_movement(profile: ProfileFields, roles: Any) -> Movement:
    return apply_stated_career_move(
        classify_movement(roles.start, roles.target),
        profile.movement_type,
    )


def profile_from_body(profile: Mapping[str, Any]) -> ProfileFields:
    sk = profile.get("skills") or []
    if not isinstance(sk, list):
        sk = []
    return ProfileFields(
        current_role=str(profile.get("current_role") or ""),
        target_role=str(profile.get("target_role") or ""),
        years_experience=int(profile.get("years_experience") or 0),
        skills=tuple(str(s) for s in sk if s),
        industry=str(profile.get("industry") or ""),
        career_ambition=profile.get("career_ambition"),
        target_timeline=profile.get("target_timeline"),
        resolved_current_level_id=profile.get("resolved_current_level_id"),
        resolved_target_level_id=profile.get("resolved_target_level_id"),
        role_resolution_input_hash=profile.get("role_resolution_input_hash"),
        professional_function=str(
            profile.get("professional_function") or profile.get("function") or ""
        ),
        movement_type=(
            str(profile.get("movement_type") or "").strip() or None
        ),
        salary_dip_comfort=(
            str(profile.get("salary_dip_comfort") or "").strip() or None
        ),
        skill_proficiency=_parse_skill_proficiency(profile),
        raw_profile=profile,
    )


def resolve_roles_for_profile(profile: ProfileFields):
    """Resolve taxonomy levels for a BFF profile, using cache when hash matches."""
    from .taxonomy.profile_resolution_cache import resolve_roles_with_cache

    years = profile.years_experience if profile.years_experience > 0 else None
    body = profile.raw_profile or {
        "current_role": profile.current_role,
        "target_role": profile.target_role,
        "years_experience": profile.years_experience,
        "skills": list(profile.skills),
        "industry": profile.industry,
        "professional_function": profile.professional_function,
        "resolved_current_level_id": profile.resolved_current_level_id,
        "resolved_target_level_id": profile.resolved_target_level_id,
        "role_resolution_input_hash": profile.role_resolution_input_hash,
    }
    return resolve_roles_with_cache(
        body,
        skill_keys=profile.skills,
        years_experience=years,
        resolve_target=True,
        skill_proficiency=profile.skill_proficiency,
    )


async def resolve_roles_for_profile_async(profile: ProfileFields) -> ResolvedRoles:
    """Async sibling of ``resolve_roles_for_profile`` -- adjudicates ambiguous legs.

    ``resolve_roles_for_profile`` stays exactly as it is: it is called
    directly by several tests and by ``scripts/probes/*.py``, and the
    deterministic resolver it wraps must stay synchronous, pure and offline
    (see ``role_resolution.resolve_profile_roles``'s docstring). This is a
    separate async entry point ABOVE it, not a replacement, used only from
    ``generate_paths_payload_for_profile`` -- the live trajectory path.

    Calls ``resolve_profile_roles_adjudicated`` directly (title-in,
    ``ResolvedRoles``-out) rather than going through the Node-hash cache
    (``resolve_roles_with_cache``): that cache hydrates a level_id keyed on
    the DETERMINISTIC input hash, which has no slot for "an LLM adjudicated
    this" and would otherwise silently discard the adjudicated verdict on the
    next request with the same hash.

    FIX 3 (deliberate, documented cache bypass -- read before "fixing" this):
    this is not just a CPU-cost tradeoff. Bypassing the cache has two real
    consequences, both accepted:

    1. Within one request, ``_build_path_cards_with_merged`` /
       ``retrieve_merged_paths_with_context`` resolve roles via the
       SYNCHRONOUS, cache-backed ``resolve_roles_for_profile``, while THIS
       function resolves fresh, every time. The two ``ResolvedRoles`` values
       can disagree within a single request. That is acceptable only because
       adjudication's reach is scoped to ``retarget_cards_to_nearer_goal``
       (see ``_build_path_cards_with_merged``'s docstring) -- the two
       resolutions never both drive the same visible number.
    2. ``resolve_roles_for_cached_profile`` (the cache hit path) fabricates
       ``ResolvedLevel(confidence="high", method="alias_exact")`` for every
       cache hit, regardless of how the level was originally resolved. That
       method/confidence combination can NEVER satisfy the ``fuzzy_medium``
       trigger in ``adjudication_request_for``. So if this function routed
       through the cache, a request whose roles happen to be cache-hydrated
       would structurally never escalate to adjudication on that trigger --
       silently and by construction, not by any policy decision. Resolving
       fresh here is what keeps the escalation rate meaningful.

    Net: the divergence between what retrieval sees and what retarget sees is
    real, is intentional, and is bounded by the scoping decision above -- not
    an inconsistency to reconcile by routing this through the cache.
    """
    from .taxonomy.role_adjudicator import resolve_profile_roles_adjudicated

    years = profile.years_experience if profile.years_experience > 0 else None
    return await resolve_profile_roles_adjudicated(
        profile.current_role,
        profile.target_role,
        skill_keys=profile.skills,
        years_experience=years,
        skill_proficiency=profile.skill_proficiency,
        industry=profile.industry or None,
        professional_function=profile.professional_function or None,
    )


def build_profile_search_query(p: ProfileFields) -> str:
    parts: List[str] = []
    current = p.current_role.strip()
    target = p.target_role.strip()
    if current:
        parts.append(current)
    if target:
        parts.append(target)
        if current:
            parts.append(f"{current} to {target}")
    if p.career_ambition and str(p.career_ambition).strip():
        parts.append(str(p.career_ambition).strip())
    if p.target_timeline and str(p.target_timeline).strip():
        parts.append(str(p.target_timeline).strip())
    if p.skills:
        parts.append("skills " + ", ".join(p.skills[:10]))
    q = " ".join(parts).strip()
    return q or "software engineer career progression India"


def profile_role_like_patterns(profile: ProfileFields) -> List[str]:
    """ILIKE patterns from taxonomy aliases for profile current/target roles."""
    patterns: List[str] = []
    seen: set[str] = set()
    roles = resolve_roles_for_profile(profile)
    level_ids: List[str] = []
    if roles.start:
        level_ids.append(roles.start.level_id)
    if roles.target and roles.target.level_id not in level_ids:
        level_ids.append(roles.target.level_id)
    _fts, tax_patterns = expand_aliases_for_levels(level_ids)

    def add(text: str) -> None:
        t = text.strip()
        if not t:
            return
        pat = f"%{t}%"
        if pat in seen:
            return
        seen.add(pat)
        patterns.append(pat)

    for role in (profile.current_role, profile.target_role):
        add(role)
    for pat in tax_patterns:
        if pat not in seen:
            seen.add(pat)
            patterns.append(pat)
    return patterns


def _best_wratio(query: str, candidates: List[str]) -> float:
    q = (query or "").strip().lower()
    if not q:
        return 0.0
    best = 0.0
    for raw in candidates:
        if not raw or not str(raw).strip():
            continue
        score = float(fuzz.WRatio(q, str(raw).strip().lower()))
        if score > best:
            best = score
    return best


def _profile_resolved_skill_keys(profile: ProfileFields) -> set[str]:
    return resolve_profile_skill_keys(list(profile.skills))


def score_trajectory_for_profile(
    profile: ProfileFields,
    item: TrajectorySearchItem,
    *,
    expected_transition: Optional[str] = None,
    target_level=None,
) -> float:
    """Title-free WRatio role fit (0–100) — the identity leg's fallback.

    ``item.title`` used to appear in BOTH field lists. A row titled "A to B"
    therefore scored ~100 on the CURRENT-role leg whenever A was the Riser's
    role, no matter how wrong B was: half the base was free, and it was free
    in exactly the same amount for every candidate sharing a start. Both legs
    now read only the leg-specific title and its aliases.

    This runs only when ``score_trajectory_identity`` cannot resolve levels.
    ``overshoot_penalty`` is applied here and NOWHERE else, so the identity leg
    and this fallback never both charge for the same overshoot.
    """
    start_fields = [
        item.start_title or "",
        *list(item.alternate_titles.start or []),
    ]
    target_fields = [
        item.target_title or "",
        *list(item.alternate_titles.target or []),
    ]

    current = profile.current_role.strip()
    target = profile.target_role.strip()
    if current and target:
        base = (_best_wratio(current, start_fields) + _best_wratio(target, target_fields)) / 2.0
    elif current:
        base = _best_wratio(current, start_fields)
    elif target:
        base = _best_wratio(target, target_fields)
    else:
        base = 0.0

    boost = 0.0
    pi = profile.industry.strip().lower()
    ci = (item.industry or "").lower()
    if pi and ci and (pi in ci or ci in pi):
        boost = 5.0

    boost += transition_type_boost(item, expected_transition)
    boost += vertical_exact_target_boost(item, target_level)
    # Aiming above the ask is a worse answer, not a better one. Subtracted from
    # the role leg (not applied post-hoc to the sort key) so the number shown
    # on the card and the number it was ranked by stay the same.
    boost -= overshoot_penalty(item, target_level)

    return max(0.0, min(100.0, base + boost))


def score_trajectory_identity(
    item: TrajectorySearchItem,
    *,
    start_level=None,
    target_level=None,
) -> float | None:
    """Identity leg (0–100): is this the transition the Riser asked for?

    Computed from taxonomy level relationships, never from title strings.
    That is the whole point: ``rapidfuzz.WRatio`` scores "marketing manager"
    against "head of marketing" and against "chief marketing officer" at the
    SAME 65.8, so it supplied most of the old score's magnitude and none of
    its discrimination, and it could not go low (an unrelated role floors near
    47). This can reach 20.

    Returns ``None`` when either side is unresolved, or when the two levels
    share a track but seniority is unknown on one of them -- the caller then
    falls back to ``score_trajectory_for_profile``. An unresolved level is
    missing evidence; scoring it as a wrong track would punish an
    un-backfilled row for the backfill's incompleteness.

    Thin wrapper over ``_identity_with_tier`` — see there for the tier
    vocabulary. Kept as the named entry point because six call sites and the
    tests use it.
    """
    return _identity_with_tier(
        item, start_level=start_level, target_level=target_level
    )[0]


def _identity_with_tier(
    item: TrajectorySearchItem,
    *,
    start_level=None,
    target_level=None,
) -> Tuple[float | None, str]:
    """The identity leg AND the tier label, from ONE level comparison.

    Returns ``(score, tier)``. The score is exactly what
    ``score_trajectory_identity`` documents; the tier is the ``MATCH_TIER_*``
    constant describing the same relationship. They are produced together on
    purpose: deriving the tier from a second, independent comparison is how the
    displayed label and the displayed number drift apart. Whenever the score is
    ``None`` the tier is ``MATCH_TIER_UNRESOLVED``, and vice versa.
    """
    if target_level is None:
        return None, MATCH_TIER_UNRESOLVED
    cat_target = catalog_target_level(item)
    if cat_target is None:
        return None, MATCH_TIER_UNRESOLVED
    s = get_settings()

    if cat_target.level_id == target_level.level_id:
        base = 100.0
        tier = MATCH_TIER_EXACT
    elif cat_target.track_id == target_level.track_id:
        cat_rank = level_seniority(cat_target)
        ask_rank = level_seniority(target_level)
        if cat_rank is None or ask_rank is None:
            return None, MATCH_TIER_UNRESOLVED
        if cat_rank > ask_rank:
            steps = cat_rank - ask_rank
            base = 100.0 - steps * float(s.trajectory_identity_overshoot_step)
            tier = (
                MATCH_TIER_ONE_ABOVE if steps == 1 else MATCH_TIER_TWO_OR_MORE_ABOVE
            )
        elif cat_rank < ask_rank:
            base = 100.0 - (ask_rank - cat_rank) * float(
                s.trajectory_identity_undershoot_step
            )
            tier = MATCH_TIER_BELOW_ASK
        else:
            # Same track, same rung, different level id -- a sibling of the
            # ask, which IS the ask for scoring purposes.
            base = 100.0
            tier = MATCH_TIER_EXACT
        # Being on the ASKED-FOR track is itself evidence, and it cannot be
        # worth less than not being on it. Both decays are linear and the
        # seniority scale now spans eight bands, so either of them can run past
        # 100 points in the ordinary case (a four-rung overshoot at 35/rung
        # clamps to zero) and score a role on the Riser's own ladder BELOW an
        # unrelated function -- which is never true. Floor every same-track
        # verdict at the different-track constant.
        #
        # This does not soften the filter/identity invariant (§4.3): the first
        # rung the filter REJECTS is two above the ask, which is 30 here, still
        # far under ``trajectory_identity_min_carded``.
        base = max(base, float(s.trajectory_identity_wrong_track_score))
    else:
        base = float(s.trajectory_identity_wrong_track_score)
        tier = MATCH_TIER_DIFFERENT_TRACK

    # Start relationship is a capped modifier, not a second verdict: where the
    # path BEGINS changes how usable it is, but it cannot make a path to the
    # right destination into the wrong path.
    adjust = 0.0
    cat_start = catalog_start_level(item)
    if start_level is not None and cat_start is not None:
        if cat_start.level_id == start_level.level_id:
            adjust = 0.0
        elif cat_start.track_id != start_level.track_id:
            adjust = -float(s.trajectory_identity_start_offtrack_penalty)
        else:
            cat_rank = level_seniority(cat_start)
            riser_rank = level_seniority(start_level)
            if cat_rank is not None and riser_rank is not None and cat_rank > riser_rank:
                # The path starts above the Riser: they cannot walk on at the
                # beginning. Starting BELOW them is free -- they have already
                # covered that ground.
                adjust = -float(s.trajectory_identity_start_above_penalty)

    return max(0.0, min(100.0, base + adjust)), tier


def build_profile_fit_query(p: ProfileFields) -> str:
    """Title-free query text for the fit leg.

    Deliberately excludes ``current_role`` and ``target_role``. Titles are
    consumed by the identity leg, and including them here flattens cosine
    similarity across every candidate for the same transition -- which is
    precisely the set the fit leg exists to separate (design D7). What is left
    is what actually distinguishes a performance-marketing route from a brand
    route for a given person: ambition, stated preferences, industry, timeline
    and skill character.

    Returns "" when the profile carries none of that; the caller then skips the
    leg rather than embedding a near-empty string.
    """
    parts: List[str] = []
    if p.career_ambition and str(p.career_ambition).strip():
        parts.append(str(p.career_ambition).strip())
    if p.industry.strip():
        parts.append(f"industry {p.industry.strip()}")
    if p.professional_function.strip():
        parts.append(f"function {p.professional_function.strip()}")
    if p.target_timeline and str(p.target_timeline).strip():
        parts.append(f"timeline {str(p.target_timeline).strip()}")
    if p.years_experience > 0:
        parts.append(f"{p.years_experience} years experience")
    if p.skills:
        parts.append("skills " + ", ".join(p.skills[:10]))
    if p.salary_dip_comfort and str(p.salary_dip_comfort).strip():
        parts.append(f"salary dip comfort {str(p.salary_dip_comfort).strip()}")
    return " ".join(parts).strip()


# Ceiling applied to the document-bag fallback skill leg.
#
# The two skill metrics are not commensurable. ``score_expectation_coverage``
# asks "what fraction of the DESTINATION's weighted requirements does this
# profile already meet?" -- hard to max, and 100 means genuinely ready.
# ``profile_skill_overlap_score`` asks "what fraction of the PROFILE's own keys
# does this document happen to mention?" -- trivially maxed, because an
# LLM-written trajectory document naturally names the requester's own skills
# back at them. Left uncapped the fallback sits near 100 for everyone, so
# during a partial backfill an un-backfilled row (scored by the bag) reliably
# outranks a correctly-backfilled row scored by real coverage, even when the
# un-backfilled row is a worse destination.
#
# Clamping the fallback to a neutral midpoint makes it a tiebreaker rather than
# a lever: it can still pull a candidate down off a near-tie (a document that
# mentions none of the profile's skills still scores 0), but it can no longer
# manufacture a skill leg strong enough to overturn the role verdict. The value
# is deterministic and per-row -- deliberately NOT derived from the rest of the
# result set, so a row's score never depends on what it is being sorted against.
DOCUMENT_SKILL_FIT_CAP = 50.0


def _trajectory_skill_fit(
    profile: ProfileFields,
    item: TrajectorySearchItem,
    profile_keys: set[str],
    *,
    start_level=None,
) -> tuple[float | None, str | None]:
    """Skill leg (0–100) and the metric that produced it.

    Returns ``(None, None)`` when the profile has no resolved skill keys. None
    must stay None: a profile with nothing resolved has no skill evidence, and
    inventing a 0 there would punish every candidate equally while dragging the
    blend down.

    ``start_level`` is the Riser's RESOLVED CURRENT level. Its own
    ``role_level_skills`` row states what proficiency a holder of that role is
    expected to have, which is better evidence about a claimed-but-unassessed
    skill than a flat constant. This is the call site that DOES pass
    ``current_level_expectations``; ``role_resolution._score_level_skills``
    deliberately does not, because resolution produces this level and feeding it
    back in would be circular (spec §6.3). Do not unify them.
    """
    if not profile_keys:
        return None, None
    current_expectations = get_level_skill_expectations(
        getattr(start_level, "level_id", None)
    )
    # Column first -- the backfill writes career_trajectories.target_level_id,
    # not the document JSONB, so a document-only read loses the level on every
    # backfilled row. Same precedence as movement_classify.
    doc = item.document or {}
    target_level_id = item.target_level_id or doc.get("target_level_id")
    if target_level_id:
        expectations = get_level_skill_expectations(str(target_level_id))
        level_fit = score_expectation_coverage(
            profile_keys,
            expectations,
            skill_proficiency=profile.skill_proficiency,
            current_level_expectations=current_expectations,
        )
        if level_fit is not None:
            return level_fit, "expectations"
    bag_fit = profile_skill_overlap_score(profile_keys, catalog_skill_keys(doc))
    if bag_fit is None:
        return None, None
    return min(float(bag_fit), DOCUMENT_SKILL_FIT_CAP), "document"


def blend_fit_legs(
    identity: float | None,
    readiness: float | None,
) -> float:
    """Weighted blend of IDENTITY and READINESS, clamped to 0-100.

    THE FIT LEG IS NOT HERE, BY DESIGN. Taxonomy answers identity; the vector
    answers fit-WITHIN-identity. Blending fit across candidates that hold
    different identities is a category error, and a measured one: fit is
    near-flat across the candidate set (76.55 vs 71.91 for manager vs head on
    the live harness) while identity separates the same two by 35 points, so
    averaging the flat leg in drags both toward each other. Dropping it widened
    the displayed separation by 5.1 points. Fit orders candidates WITHIN a tier
    instead -- see ``_merged_sort_key``.

    A leg that is ``None`` drops out and the remaining weights renormalise. An
    absent leg is absence of evidence, never evidence of a poor fit -- the rule
    the two-leg blend already applied to the skill leg, generalised.

    The identity leg is what protects the level verdict now. It spans a real
    range (100 for the ask, 65 for a one-rung overshoot, 20 for a wrong track)
    rather than the ~12 points the old overshoot penalty could move, so a
    readiness gap no longer flips an overshoot above an exact match by
    accident. The comparability of the two readiness metrics still matters
    (see ``DOCUMENT_SKILL_FIT_CAP``), it is just no longer load-bearing on its
    own.

    All-``None`` returns 0.0: there is no evidence at all, and a candidate we
    know nothing about must not be handed a score it did not earn.
    """
    s = get_settings()
    legs = (
        (identity, max(0.0, float(s.trajectory_identity_weight))),
        (readiness, max(0.0, float(s.trajectory_readiness_weight))),
    )
    total = 0.0
    acc = 0.0
    for value, weight in legs:
        if value is None or weight <= 0:
            continue
        total += weight
        acc += float(value) * weight
    if total <= 0:
        return 0.0
    return max(0.0, min(100.0, acc / total))


def blend_dual_fit(role_fit: float, skill_fit: float | None) -> float:
    """Back-compat entry point — identity + readiness.

    Kept because callers and tests name it; it is now an exact alias of
    ``blend_fit_legs``, which is also the whole blend: there is no third
    weighted leg any more.
    """
    return blend_fit_legs(role_fit, skill_fit)


def score_trajectory_dual_fit(
    profile: ProfileFields,
    item: TrajectorySearchItem,
    *,
    expected_transition: Optional[str] = None,
    target_level=None,
    start_level=None,
    fit: float | None = None,
) -> DualFitScore:
    """Identity + readiness + fit, blended by configurable weights.

    IDENTITY replaces what used to be the role leg's string base. When both the
    Riser's target and the candidate's target resolve to taxonomy levels it is
    computed from the level relationship (``score_trajectory_identity``);
    otherwise it falls back to the title-free WRatio base, which is the only
    path on which ``overshoot_penalty`` still applies.

    READINESS prefers the expectations attached to the trajectory's TARGET
    level, which differ per candidate and so can discriminate. It falls back to
    profile-vs-document skill-bag overlap only when the target level is unknown
    or carries no expectations (un-backfilled rows), because that bag is the
    same for any two documents describing the same transition and therefore
    caps scores without separating them. The fallback is clamped to
    ``DOCUMENT_SKILL_FIT_CAP`` so a partially backfilled result set -- where
    both metrics appear in one ranked list -- cannot hand an un-backfilled row
    a skill leg it did not earn. ``skill_fit_source`` records which was used.

    FIT is passed in rather than computed here: it needs a query vector and a
    database round trip, and this function is synchronous and called per
    candidate. ``retrieve_merged_paths_with_context`` computes it once for the
    whole candidate set and hands each row its own value.
    """
    identity, match_tier = _identity_with_tier(
        item,
        start_level=start_level,
        target_level=target_level,
    )
    if identity is not None:
        role_fit = identity
        role_fit_source = "taxonomy"
    else:
        role_fit = score_trajectory_for_profile(
            profile,
            item,
            expected_transition=expected_transition,
            target_level=target_level,
        )
        role_fit_source = "title_fallback"
    profile_keys = _profile_resolved_skill_keys(profile)
    skill_fit, skill_fit_source = _trajectory_skill_fit(
        profile, item, profile_keys, start_level=start_level
    )
    fit_value = None if fit is None else max(0.0, min(100.0, float(fit)))
    combined = blend_fit_legs(role_fit, skill_fit)
    return DualFitScore(
        role_fit=role_fit,
        skill_fit=skill_fit,
        combined_fit=combined,
        skill_fit_source=skill_fit_source,
        role_fit_source=role_fit_source,
        fit=fit_value,
        fit_source=None if fit_value is None else "embedding",
        match_tier=match_tier,
    )


def score_generated_path_fit(
    profile: ProfileFields,
    item: TrajectorySearchItem,
    *,
    start_level=None,
    fit: float | None = None,
) -> DualFitScore:
    """Three-leg score for an LLM-generated card, identity pinned to 100.

    A generated path IS the stated transition by construction, so identity of
    100 is EARNED, not asserted. Readiness and fit are whatever they measure.

    The card used to be forced to 100 outright, twice. Only the identity leg is
    legitimately 100; forcing the whole number asserts a readiness nobody
    measured. That matters more now than it did, because three changes on this
    branch route more traffic to generation (the movement filters returning []
    instead of the pool, the unresolved-start gate, and identity-first
    matching). If every generated card read 100%, 100% would become the modal
    value and the number would carry no information in the common case -- and a
    generated card would be unbeatable by a curated path that genuinely suits
    the Riser better.

    It still ranks first for the stated ask: identity 100 against ~65 for a
    one-rung overshoot is decisive.
    """
    profile_keys = _profile_resolved_skill_keys(profile)
    skill_fit, skill_fit_source = _trajectory_skill_fit(
        profile, item, profile_keys, start_level=start_level
    )
    fit_value = None if fit is None else max(0.0, min(100.0, float(fit)))
    return DualFitScore(
        role_fit=100.0,
        skill_fit=skill_fit,
        combined_fit=blend_fit_legs(100.0, skill_fit),
        skill_fit_source=skill_fit_source,
        role_fit_source="generated",
        fit=fit_value,
        fit_source=None if fit_value is None else "embedding",
        # A generated path IS the stated transition by construction -- the same
        # fact that earns identity 100. "exact" therefore agrees with the
        # identity leg here by the same reasoning, not by a separate judgement.
        match_tier=MATCH_TIER_EXACT,
    )


_MATCH_TIER_RANK: Dict[str, int] = {tier: i for i, tier in enumerate(MATCH_TIERS)}


def match_tier_rank(tier: str | None) -> int:
    """Sort rank for a ``matchTier``; ``MATCH_TIERS`` is already best-first.

    An unknown value sorts last rather than raising -- a tier the ranker does
    not recognise must never be able to outrank the stated ask.
    """
    return _MATCH_TIER_RANK.get(tier or MATCH_TIER_UNRESOLVED, len(MATCH_TIERS))


def dual_fit_sort_key(
    dual: DualFitScore,
    title: str = "",
) -> Tuple[int, float, float, str]:
    """The ONE ordering rule for candidate cards: tier, blend, fit, title.

    Design decision D1 is identity-first: the stated ask outranks preference,
    always. The tier term makes that structural rather than emergent -- fit can
    never lift a one-rung overshoot above an exact match no matter how strongly
    the Riser's ambition text leans that way.

    Fit is the third term, and it is an ORDERING signal only -- it is not in
    ``combined_fit`` (see ``blend_fit_legs``). This is exactly the case it
    exists for, because of a structural property of the tier: ``match_tier ==
    "exact"`` means the candidate's ``target_level_id`` IS the resolved target,
    so every row in that tier shares the target level. Identity is computed
    from that level relationship and readiness from that level's expectations,
    so every row in the exact tier has IDENTICAL identity AND IDENTICAL
    readiness -- ``combined_fit`` ties by construction and fit is the only
    thing that can order them. Title is the final deterministic tiebreak.

    Fit missing (mock provider, no stored embedding) sorts as -1.0 so a row
    with no fit evidence never displaces one that has it.
    """
    return (
        match_tier_rank(dual.match_tier),
        -dual.combined_fit,
        -(dual.fit if dual.fit is not None else -1.0),
        title or "",
    )


def _merged_sort_key(
    profile: ProfileFields,
    item: TrajectorySearchItem,
    retrieval_score: float,
    *,
    expected_transition: Optional[str] = None,
    target_level=None,
    start_level=None,
    fit: float | None = None,
) -> Tuple[int, float, float, str]:
    dual = score_trajectory_dual_fit(
        profile,
        item,
        expected_transition=expected_transition,
        target_level=target_level,
        start_level=start_level,
        fit=fit,
    )
    # ``retrieval_score`` is no longer a sort term: fit is a better within-tier
    # signal than lexical/ANN rank (it reads the Riser's stated preference,
    # rank reads query-string overlap), and two ties-breakers over the same
    # position is how the ordering drifts from the documented rule.
    return dual_fit_sort_key(dual, item.title or "")


def _coerce_rank_to_score(rank: float) -> float:
    r = float(rank or 0.0)
    if r > 100.0:
        return min(100.0, r / (r + 1.0) * 100.0)
    return max(0.0, min(100.0, r))


def _role_tier2_median(role: Any) -> int | None:
    if not isinstance(role, dict):
        return None
    sr = role.get("salary_range_inr") or {}
    tier = sr.get("tier_2") or sr.get("tier_1") or {}
    med = tier.get("median")
    if med:
        return int(med)
    lo = tier.get("min")
    hi = tier.get("max")
    if lo and hi:
        return int((int(lo) + int(hi)) // 2)
    return None


def _tier_to_lpa_label(tier: Any) -> str | None:
    if not isinstance(tier, dict):
        return None
    lo = tier.get("min")
    hi = tier.get("max")
    med = tier.get("median")
    if lo and hi:
        return f"{int(int(lo) / 100_000)}-{int(int(hi) / 100_000)}"
    if med:
        return str(int(int(med) / 100_000))
    if lo:
        return str(int(int(lo) / 100_000))
    if hi:
        return str(int(int(hi) / 100_000))
    return None


def _display_role_title(value: Any, fallback: str = "") -> str:
    """Unwrap catalog role objects (and leaked dict reprs) to a display title."""
    if isinstance(value, Mapping):
        title = value.get("title") or value.get("canonical_title") or value.get("name")
        return str(title or fallback).strip()
    text = str(value or "").strip()
    if text.startswith("{") and ("'title'" in text or '"title"' in text):
        try:
            parsed = ast.literal_eval(text)
        except (ValueError, SyntaxError):
            parsed = None
        if isinstance(parsed, Mapping):
            return _display_role_title(parsed, fallback)
    return text or fallback


_tokenize_role_text = tokenize_role_text
_domain_group_indexes = domain_group_indexes


def _stated_domain_tokens(profile: ProfileFields) -> set[str]:
    return _tokenize_role_text(
        profile.current_role,
        profile.target_role,
        profile.industry,
    )


def _profile_current_ref(profile: ProfileFields) -> DomainRef:
    return DomainRef.of(
        profile.current_role or "",
        level_id=profile.resolved_current_level_id,
    )


def _profile_target_ref(profile: ProfileFields) -> DomainRef:
    return DomainRef.of(
        profile.target_role or "",
        profile.industry or "",
        level_id=profile.resolved_target_level_id,
    )


def _item_domain_ref(item: TrajectorySearchItem) -> DomainRef:
    """Domain evidence for a catalog row, anchored on its DESTINATION.

    Same reasoning as ``_item_domain_tokens`` below: a generated row's
    industry/function/start_title all echo the querying profile, so only the
    target side is trustworthy. ``target_level_id`` is the strong signal when
    the row was written against a resolved level.
    """
    doc = item.document or {}
    texts = [item.target_title or ""]
    if not bool(doc.get("is_generated")):
        # Curated rows have trustworthy metadata; give the taxonomy lookup and
        # the keyword fallback the broader signal.
        texts.append(str(doc.get("function") or item.function or ""))
    return DomainRef.of(*texts, level_id=item.target_level_id)


def _item_domain_tokens(item: TrajectorySearchItem) -> set[str]:
    doc = item.document or {}
    # LLM-generated catalog rows (ensure_catalog_entry_for_query) get their
    # industry/function/title stamped from the QUERYING profile at generation
    # time, not the target role's real-world domain -- e.g. a "DevOps Engineer
    # to Fashion Designer" row is persisted with industry="Information
    # Technology", function="Engineering". Trusting those fields (or a title/
    # start_title that always echoes the profile's own current role) makes
    # this check vacuous for exactly the out-of-domain pivots it exists to
    # catch.
    #
    # `tags` are NOT a safe substitute either: for a path that pivots from a
    # technical role into a leadership/executive target (e.g. "SDE to Chief
    # Executive Officer"), the LLM's own tags legitimately blend origin-domain
    # vocabulary ("Software Development", "Tech Leadership") with destination
    # vocabulary ("Executive Management", "CEO") -- so a CEO-targeted row can
    # carry an "engineering" tag and get misclassified as same-domain against
    # any engineering-track query. `target_title` alone doesn't have this
    # contamination (it names only the destination role), so for generated
    # rows anchor domain evidence on target_title only. Curated rows have
    # trustworthy metadata, so keep the broader signal for those.
    if bool(doc.get("is_generated")):
        return _tokenize_role_text(item.target_title or "")
    return _tokenize_role_text(
        item.title or "",
        item.start_title or "",
        item.target_title or "",
        item.industry or "",
        str(doc.get("industry") or ""),
        str(doc.get("function") or ""),
    )


def filter_catalog_by_stated_domain(
    scored: List[Tuple[TrajectorySearchItem, float]],
    profile: ProfileFields,
) -> List[Tuple[TrajectorySearchItem, float]]:
    """Keep catalog neighbors that share the Riser's stated domain group.

    ``_stated_domain_tokens`` pools tokens from BOTH current_role and
    target_role, so on a genuine domain switch (e.g. Software Development
    Engineer -> Chartered Accountant) its resulting group set contains BOTH
    the origin domain (software) and the destination domain (finance) --
    which means a same-current-domain catalog neighbor like "Senior Software
    Development Engineer" passes this filter and gets shown as a "similar"
    path option, even though it has nothing to do with the stated target.
    "Similar" for a domain switch has to mean similar to where the Riser is
    headed, not where they're leaving from -- so when current and target
    resolve to different, non-overlapping domain groups, filter against the
    TARGET's group only.

    Domain is now answered taxonomy-first (``TrackRecord.function`` via
    ``role_domain``), with the old keyword groups demoted to a fallback for
    rows/roles that do not resolve. The comparison is tri-state; this call
    site resolves UNKNOWN as follows:

      * UNKNOWN on the ITEM side while the Riser's domain IS determinate ->
        **exclude**. That is the semantics that already shipped (an item whose
        tokens matched no group was dropped whenever the stated group set was
        non-empty), it keeps "positive evidence required" for a filter whose
        output is shown to the Riser as "similar paths", and the
        over-filtering risk is bounded: when this filter empties,
        ``_build_path_cards_with_merged`` degrades to stub paths rather than
        to nothing.
      * UNKNOWN on the RISER side (neither the taxonomy nor the keyword groups
        can classify the target) -> fall through to the distinctive-token
        overlap check below rather than returning everything unfiltered. That
        vacuous "an empty target set means no restriction" pass is exactly the
        defect this work exists to remove.
    """
    stated = _stated_domain_tokens(profile)
    target_ref = _profile_target_ref(profile)
    current_ref = _profile_current_ref(profile)
    target_fn = taxonomy_function(target_ref)
    current_fn = taxonomy_function(current_ref)
    # Taxonomy layer. Mirrors the domain-switch rule below: when the Riser is
    # genuinely changing function, only the DESTINATION function is allowed.
    taxonomy_allowed: set[str] = set()
    if target_fn:
        if current_fn and current_fn != target_fn:
            taxonomy_allowed = {target_fn}
        else:
            taxonomy_allowed = {f for f in (current_fn, target_fn) if f}
    if not stated and not taxonomy_allowed:
        return scored
    current_groups = _domain_group_indexes(_tokenize_role_text(profile.current_role))
    target_groups = _domain_group_indexes(_tokenize_role_text(profile.target_role, profile.industry))
    is_domain_switch = bool(current_groups) and bool(target_groups) and not (current_groups & target_groups)
    stated_groups = target_groups if is_domain_switch else _domain_group_indexes(stated)
    distinctive_base = (
        _tokenize_role_text(profile.target_role, profile.industry) if is_domain_switch else stated
    )
    kept: List[Tuple[TrajectorySearchItem, float]] = []
    undetermined = 0
    for item, score in scored:
        if _is_no_forward_progress(item, profile):
            # Same fix as ``compose_requested_and_catalog_cards`` -- a
            # catalog item whose own target role is effectively the Riser's
            # CURRENT role isn't a step forward for THIS Riser no matter how
            # on-domain it is (see ``_is_no_forward_progress`` docstring).
            # Centralized here rather than only in that one caller because
            # this same function also feeds the two catalog-only fallback
            # branches in ``_build_path_cards_with_merged`` and
            # ``paths_from_catalog_slice`` -- those build cards directly from
            # this filtered list with no other domain/relevance gate, so the
            # "product manager to Product Manager" bug could still reach a
            # Riser through either of them even after the first fix.
            continue

        # 1. Taxonomy layer (primary). Only decides when BOTH sides resolve.
        verdict = DomainVerdict.UNKNOWN
        if taxonomy_allowed:
            item_fn = taxonomy_function(_item_domain_ref(item))
            if item_fn:
                verdict = (
                    DomainVerdict.SAME
                    if item_fn in taxonomy_allowed
                    else DomainVerdict.DIFFERENT
                )
        if verdict is DomainVerdict.SAME:
            kept.append((item, score))
            continue
        if verdict is DomainVerdict.DIFFERENT:
            continue

        # 2. Demoted keyword heuristic, for rows/roles the taxonomy can't place.
        item_tokens = _item_domain_tokens(item)
        if stated_groups:
            # UNKNOWN on the item side (nothing matched any group) is excluded
            # alongside DIFFERENT here -- see the docstring: this filter
            # requires positive evidence.
            if _domain_group_indexes(item_tokens) & stated_groups:
                kept.append((item, score))
            else:
                undetermined += 1
            continue
        distinctive = distinctive_base - _GENERIC_DOMAIN_TOKENS
        if distinctive and item_tokens & distinctive:
            kept.append((item, score))
        else:
            undetermined += 1
    if undetermined:
        emit_json(
            log,
            logging.INFO,
            "bff.paths.domain_filter_undetermined",
            dropped=undetermined,
            kept=len(kept),
            taxonomy_target_function=target_fn or None,
        )
    return kept


def _salary_block_to_lpa(block: Any) -> str | None:
    if not isinstance(block, dict):
        return None
    return _tier_to_lpa_label(block.get("tier_2")) or _tier_to_lpa_label(block.get("tier_1"))


def _salary_lpa_from_doc(doc: Dict[str, Any]) -> str:
    tr = doc.get("target_role")
    if isinstance(tr, dict):
        label = _salary_block_to_lpa(tr.get("salary_range_inr"))
        if label:
            return label
    stages = doc.get("stages")
    if isinstance(stages, list):
        for stage in reversed(stages):
            if not isinstance(stage, dict):
                continue
            label = _salary_block_to_lpa(stage.get("salary_at_stage_end_inr"))
            if label:
                return label
    return "—"


def _roi_from_doc(doc: Dict[str, Any]) -> str:
    roi = doc.get("roi_summary")
    if isinstance(roi, dict):
        m = roi.get("salary_growth_multiplier")
        if m is not None:
            return f"{float(m):.1f}x"
    start_med = _role_tier2_median(doc.get("start_role"))
    target_med = _role_tier2_median(doc.get("target_role"))
    if start_med and target_med and start_med > 0:
        return f"{target_med / start_med:.1f}x"
    return "—"


def _effort_from_doc(doc: Dict[str, Any]) -> str:
    d = str(doc.get("difficulty") or "").lower()
    if d in ("very_hard", "expert"):
        return "very_high"
    if d in ("challenging", "hard"):
        return "high"
    if d in ("moderate", "medium"):
        return "medium"
    if d in ("easy", "low"):
        return "low"
    return "medium"


def _timeline_from_doc(doc: Dict[str, Any]) -> str:
    lo = doc.get("total_duration_months_min")
    hi = doc.get("total_duration_months_max")
    if not lo and not hi:
        return "2-4 years"
    try:
        start = max(1, int(lo or hi))
        end = max(start, int(hi or lo))
    except (TypeError, ValueError):
        return "2-4 years"
    start_years = max(1, start // 12) if start >= 12 else None
    end_years = max(1, end // 12) if end >= 12 else None
    if start_years is not None and end_years is not None:
        if start_years == end_years:
            return "1 year" if start_years == 1 else f"{start_years} years"
        return f"{start_years}-{end_years} years"
    if start < 12 and end < 12:
        if start == end:
            return f"{start} months"
        return f"{start}-{end} months"
    years = max(1, end // 12)
    return "1 year" if years == 1 else f"~{years} years"


def _catalog_key_from_skill_item(item: dict[str, Any]) -> str | None:
    """Resolve a catalog key_skills / skills_to_acquire row to a canonical key."""
    skill_key = item.get("skill_key")
    if skill_key:
        resolved = lookup_skill_key(str(skill_key))
        if resolved:
            return resolved
    return lookup_skill_key(str(item.get("skill") or item.get("skill_name") or ""))


def _target_role_skill_gaps(
    doc: Dict[str, Any],
    profile: ProfileFields,
) -> List[Dict[str, str]]:
    """Target-role skills the profile lacks, matched via canonical catalog keys."""
    profile_keys = _profile_resolved_skill_keys(profile)
    skill_gaps: List[Dict[str, str]] = []
    seen_keys: set[str] = set()

    roles = resolve_roles_for_profile(profile)
    if roles.target is not None:
        for exp in get_level_skill_expectations(roles.target.level_id):
            if exp.skill_key in profile_keys or exp.skill_key in seen_keys:
                continue
            seen_keys.add(exp.skill_key)
            label = exp.skill_key.replace("_", " ").title()
            skill_rec = get_skill_by_key(exp.skill_key)
            if skill_rec is not None:
                label = skill_rec.label
            skill_gaps.append(
                {
                    "name": label,
                    "criticality": "critical" if exp.importance == "core" else "important",
                }
            )

    tr = doc.get("target_role")
    if not isinstance(tr, dict):
        return skill_gaps[:6]
    ks = tr.get("key_skills")
    if not isinstance(ks, list):
        return skill_gaps[:6]
    for x in ks[:8]:
        if not isinstance(x, dict):
            continue
        nm = str(x.get("skill") or "").strip()
        if not nm:
            continue
        catalog_key = _catalog_key_from_skill_item(x)
        if catalog_key and catalog_key in profile_keys:
            continue
        if catalog_key and catalog_key in seen_keys:
            continue
        if catalog_key:
            seen_keys.add(catalog_key)
        skill_gaps.append(
            {
                "name": nm,
                "criticality": "critical"
                if str(x.get("proficiency_level") or "").lower() == "advanced"
                else "important",
            }
        )
    return skill_gaps[:6]


def _skills_you_will_build_names(doc: Dict[str, Any]) -> List[str]:
    names: List[str] = []
    seen: set[str] = set()

    def add(name: str) -> bool:
        text = name.strip()
        if not text:
            return False
        key = text.lower()
        if key in seen:
            return False
        seen.add(key)
        names.append(text)
        return len(names) >= MAX_SKILLS_YOU_WILL_BUILD

    for stage in doc.get("stages") or []:
        if not isinstance(stage, dict):
            continue
        for item in stage.get("skills_to_acquire") or []:
            if not isinstance(item, dict):
                continue
            if add(str(item.get("skill_name") or item.get("skill") or item.get("skill_key") or "")):
                return names

    if names:
        return names

    tr = doc.get("target_role")
    if isinstance(tr, dict):
        for item in tr.get("key_skills") or []:
            if not isinstance(item, dict):
                continue
            if add(str(item.get("skill") or item.get("skill_name") or item.get("skill_key") or "")):
                break
    return names


def _unique_skill_names(names: List[str], *, limit: int = MAX_SKILLS_YOU_WILL_BUILD) -> List[str]:
    out: List[str] = []
    seen: set[str] = set()
    for raw in names:
        text = str(raw or "").strip()
        if not text:
            continue
        key = text.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(text)
        if len(out) >= limit:
            break
    return out


def _skill_progress_rows(
    skill_names: List[str],
    readiness_prof: Mapping[str, int],
) -> List[Dict[str, Any]]:
    """One acquiredPct row per skill to acquire — not a display-only sample."""
    rows: List[Dict[str, Any]] = []
    for idx, nm in enumerate(_unique_skill_names(skill_names)):
        key = lookup_skill_key(nm)
        if key is not None and key in readiness_prof:
            acquired = int(round((int(readiness_prof[key]) / 3) * 100))
            eta_months = max(1, 3 * (3 - int(readiness_prof[key])))
        else:
            # Display placeholder only — not a readiness signal.
            seed = sum(ord(c) for c in nm) if nm else idx
            acquired = 35 + seed % 40
            eta_months = 3 + seed % 5
        rows.append(
            {
                "skill": nm,
                "acquiredPct": acquired,
                "etaLabel": f"~{eta_months} months",
            }
        )
    return rows


def _skill_gap_count(doc: Dict[str, Any], profile: ProfileFields) -> int:
    names = _skills_you_will_build_names(doc)
    if not names:
        return 0
    profile_keys = _profile_resolved_skill_keys(profile)
    missing = 0
    for name in names:
        catalog_key = lookup_skill_key(name)
        if catalog_key and catalog_key in profile_keys:
            continue
        missing += 1
    return max(0, missing)


def _path_source(doc: Dict[str, Any]) -> str:
    status = str(doc.get("status") or doc.get("provenance") or "").strip().lower()
    if status in ("ai_generated", "generated"):
        return "ai"
    if doc.get("is_generated"):
        return "ai"
    sources = doc.get("source_attribution") or []
    joined = " ".join(str(s) for s in sources).lower()
    if "expert review" in joined or "curated" in joined:
        return "curated"
    if "ai-generated" in joined or "ai generated" in joined:
        return "ai"
    if doc.get("profile_fingerprint") or doc.get("rag_query_fingerprint"):
        return "ai"
    return "curated"


def _is_near_duplicate(left: TrajectorySearchItem, right: TrajectorySearchItem) -> bool:
    if str(left.trajectory_id) == str(right.trajectory_id):
        return True
    left_start = (left.start_title or "").strip()
    right_start = (right.start_title or "").strip()
    left_target = (left.target_title or "").strip()
    right_target = (right.target_title or "").strip()
    if left_target and right_target:
        # Structured target/start comparison is available and authoritative —
        # trust it rather than falling through to the whole-title heuristic
        # below, which can false-positive when two distinct targets happen to
        # share vocabulary with an identical start-role prefix (e.g. "Senior
        # Software Engineer to Staff Engineer" vs "... to Engineering
        # Manager" both contain "Engineer").
        target_match = _best_wratio(left_target, [right_target]) >= 86
        start_match = (not left_start or not right_start) or _best_wratio(left_start, [right_start]) >= 80
        return target_match and start_match
    # Only fall back to whole-title fuzzy matching when target_title is
    # missing on either side, i.e. structured comparison genuinely isn't
    # possible.
    left_title = (left.title or "").strip()
    right_title = (right.title or "").strip()
    if left_title and right_title and _best_wratio(left_title, [right_title]) >= 90:
        return True
    return False


def _is_no_forward_progress(item: TrajectorySearchItem, profile: ProfileFields) -> bool:
    """True when a catalog item's own target role is effectively the Riser's
    CURRENT role -- i.e. showing it as a "trajectory match" would mean
    telling someone who already IS a Product Manager that their match is
    "product manager to Product Manager".

    These items are perfectly legitimate catalog entries for someone ELSE
    (e.g. an SDE or Analyst whose own path target is "Product Manager"), but
    any card titled "{something} to {the Riser's own current role}" is a
    useless label however the start is worded -- and for a generated row,
    where ``_path_card_title`` does still frame the start as the Riser's
    current role, it collapses into the self-referential form outright.
    Confirmed live: a Product Manager's "Trajectory Matches" page showed
    three cards all titled "product manager to Product Manager" (each with a
    genuinely different, unrelated "reason this fits you" describing an SDE
    or Analyst's transition -- the reason text was honest, only the title
    was wrong). Filtering these out here, rather than patching the title, is
    correct: a same-role "match" isn't a real forward step for this Riser no
    matter how the label is worded.
    """
    current = (profile.current_role or "").strip()
    target = (item.target_title or "").strip()
    if not current or not target:
        return False
    return _best_wratio(target, [current]) >= 90


def _stated_request_as_item(profile: ProfileFields) -> TrajectorySearchItem:
    """Wrap the literal stated current/target roles so they can be compared
    against catalog items with the same near-duplicate logic used elsewhere."""
    return TrajectorySearchItem(
        trajectory_id="__stated_request__",
        title=f"{(profile.current_role or '').strip()} to {(profile.target_role or '').strip()}".strip(),
        start_title=(profile.current_role or "").strip() or None,
        target_title=(profile.target_role or "").strip() or None,
        document={},
    )


def _find_existing_catalog_match_for_request(
    profile: ProfileFields,
    merged: List[Tuple[TrajectorySearchItem, float]],
    settings: Settings,
) -> Tuple[TrajectorySearchItem, float] | None:
    """If a catalog row already retrieved for this profile is essentially the
    literal current -> target path being asked for, reuse it as the featured
    match instead of asking the LLM to generate a near-duplicate from
    scratch. Avoids the generate-then-dedupe dance where a fresh LLM card
    gets built for the stated pair and then a perfectly good existing catalog
    row (curated or previously generated) is discarded as a "duplicate" of
    the thing we just created ourselves.

    Title match alone isn't enough to trust a candidate, though -- a weakly
    retrieved item (low own retrieval rank / profile fit) that happens to
    share vocabulary with the stated pair is exactly the "false confidence"
    case the LLM fallback exists to catch. Only reuse a candidate that would
    independently clear the same confidence bar `assess_bff_retrieval_sufficiency`
    uses, so a coincidental text match with weak grounding still falls
    through to the LLM instead of being trusted blindly.
    """
    if not (profile.current_role or "").strip() or not (profile.target_role or "").strip():
        return None
    stated = _stated_request_as_item(profile)
    min_rank = float(settings.trajectory_bff_min_rank or 0.0)
    min_fit = float(settings.trajectory_bff_min_profile_fit or 0.0)
    for item, score in merged:
        if not _is_near_duplicate(item, stated):
            continue
        item_rank = _coerce_rank_to_score(float(item.rank or 0.0))
        if min_rank > 0 and item_rank < min_rank:
            continue
        if min_fit > 0 and float(score) < min_fit:
            continue
        # Domain check -- previously missing entirely here. Title similarity
        # alone isn't safe grounds for reuse on a large, uncurated remote
        # catalog with a lot of loosely-tagged or LLM-generated rows: a
        # candidate can fuzzy-match the stated request's wording while being
        # from an unrelated field, and this function would hand it straight
        # back as the headline "requested" card with `source: "ai"` --
        # which, unlike a genuinely fresh LLM generation, then also skips
        # reflexion's own `enforce_similar_options_related_to_target` re-check
        # (that rule explicitly exempts `source == "ai"` cards, trusting them
        # as freshly verified). Reusing the exact same domain gate every other
        # catalog card already has to pass (`filter_catalog_by_stated_domain`)
        # closes that gap with no new logic to maintain in parallel.
        if not filter_catalog_by_stated_domain([(item, score)], profile):
            continue
        return item, score
    return None


def _should_include_requested_ai_path(profile: ProfileFields) -> bool:
    if not (profile.current_role or "").strip() or not (profile.target_role or "").strip():
        return False
    if (profile.movement_type or "").strip() == "switch_careers":
        return True
    roles = resolve_roles_for_profile(profile)
    return _stated_movement(profile, roles) == Movement.HORIZONTAL


def _requested_effort(doc: Dict[str, Any], profile: ProfileFields, current: str) -> str:
    if current not in ("low", "medium"):
        return current
    if (profile.movement_type or "").strip() == "switch_careers":
        return "high"
    roles = resolve_roles_for_profile(profile)
    if _stated_movement(profile, roles) == Movement.HORIZONTAL:
        return "high"
    return current


def compose_requested_and_catalog_cards(
    profile: ProfileFields,
    *,
    requested: List[Tuple[TrajectorySearchItem, float]],
    catalog: List[Tuple[TrajectorySearchItem, float]],
    legs_by_id: Mapping[str, DualFitScore] | None = None,
) -> List[Dict[str, Any]]:
    """The requested AI path plus distinct nearby curated cards, ordered by score.

    ``legs_by_id`` (keyed by ``str(trajectory_id)``) is optional additive
    detail: when supplied, each card carries the three-leg breakdown behind its
    ``matchScorePct``. Omitting it changes no existing key's value.

    "Best match" is awarded by SCORE, not by position. It used to be
    ``index == 0``, which meant the generated card, since it is appended first.
    That was safe only while the generated card was forced to
    ``matchScorePct = 100``; this release removed that force (see the comment
    below), so the number is real and beatable, and a 70% card could carry the
    badge above a 75% one -- a card contradicting its own number. The ordering
    rule is ``dual_fit_sort_key``, the same one
    ``retarget_cards_to_nearer_goal`` applies, so the two paths cannot drift.
    """
    legs_by_id = legs_by_id or {}
    catalog = filter_catalog_by_stated_domain(catalog, profile)
    out: List[Dict[str, Any]] = []
    # Parallel to `out`: the three-leg breakdown each card was scored with, or
    # None when the legs were not supplied. Held alongside rather than looked up
    # from the card because the card dict does not carry its trajectory id.
    out_duals: List[DualFitScore | None] = []
    used_ids: set[str] = set()
    for item, score in requested:
        # Was score=100.0 and then matchScorePct=100 again. Under the three-leg
        # model only the IDENTITY leg is legitimately 100 for a generated card;
        # forcing the whole number asserted a readiness nobody measured, made
        # 100% the modal value now that more traffic routes to generation, and
        # made a generated card unbeatable by a curated path that suits the
        # Riser better. The score handed in here is already three-leg scored
        # with identity pinned to 100 (see score_generated_path_fit), which is
        # still decisive against a one-rung overshoot's ~65.
        card = _catalog_item_to_path_dict(
            item,
            score=score,
            is_best=not out,
            profile=profile,
            legs=legs_by_id.get(str(item.trajectory_id)),
        )
        card["source"] = "ai"
        card["effortLevel"] = _requested_effort(item.document or {}, profile, str(card["effortLevel"]))
        # Anchor the headline/requested card's title to what the Riser
        # actually typed, but don't just echo it verbatim -- `profile.
        # current_role`/`target_role` are the raw, often lowercase/typo'd
        # strings straight off the intake form (e.g. "ai engineer", "data
        # scientist"), and the pipeline's own item.start_title/target_title
        # normally supplies the corrected casing/spelling for the SAME role
        # (e.g. "AI Engineer"). Only when that internal title has drifted to
        # a genuinely DIFFERENT role do we override it. Confirmed live
        # (manager-reported): "Marketing Analyst -> Marketing Manager" came
        # back with a Best Match card titled "... to Head of Marketing" and
        # two "similar" cards both titled "... to Chief Marketing Officer" --
        # not a single card actually said "Marketing Manager", even though
        # nothing was rejected by reflexion (it never touches this card --
        # see enforce_similar_options_related_to_target's isBestMatch/source
        # exemption). A first attempt at fixing this forced the literal
        # stated string in unconditionally, which regressed the normal,
        # far more common case: it started showing raw, uncorrected text like
        # "data scientist to ai engineer" instead of "Data Scientist to AI
        # Engineer". Fuzzy-matching the pipeline's title against the stated
        # one cleanly tells the two situations apart -- a same-role casing/
        # spelling fix scores 93-100 (WRatio) in testing, while a genuinely
        # different title like "Head of Marketing" for a "Marketing Manager"
        # request scores ~66 -- so 85 is a safe cutoff between them. Only the
        # requested/best-match card is handled here -- catalog "similar path"
        # cards below keep their own real titles, since those are
        # legitimately different, nearby alternatives, not the literal
        # request.
        stated_current = (profile.current_role or "").strip()
        stated_target = (profile.target_role or "").strip()
        if stated_current and stated_target:
            item_start = (item.start_title or "").strip()
            item_target = (item.target_title or "").strip()
            display_current = (
                item_start
                if item_start and _best_wratio(stated_current, [item_start]) >= 85
                else stated_current.title()
            )
            display_target = (
                item_target
                if item_target and _best_wratio(stated_target, [item_target]) >= 85
                else stated_target.title()
            )
            card["pathName"] = f"{display_current} to {display_target}"[:120]
        out.append(card)
        out_duals.append(legs_by_id.get(str(item.trajectory_id)))
        used_ids.add(str(item.trajectory_id))
    accepted_catalog_items: List[TrajectorySearchItem] = []
    for item, score in catalog:
        tid = str(item.trajectory_id)
        if tid in used_ids:
            continue
        if any(_is_near_duplicate(item, req) for req, _ in requested):
            continue
        # Also check against catalog items already accepted THIS call, not
        # just the AI-generated "requested" card above -- without this, two
        # distinct catalog rows with the same (or near-identical) title, e.g.
        # two separately-sourced "SDE to DevOps Engineer" entries, both slip
        # through since neither is a duplicate of `requested`, and the
        # Riser sees the same path twice as if they were different options.
        if any(_is_near_duplicate(item, accepted) for accepted in accepted_catalog_items):
            continue
        if _is_no_forward_progress(item, profile):
            continue
        out.append(
            _catalog_item_to_path_dict(
                item,
                score=score,
                is_best=False,
                profile=profile,
                legs=legs_by_id.get(tid),
            )
        )
        out_duals.append(legs_by_id.get(tid))
        accepted_catalog_items.append(item)
        used_ids.add(tid)
        if len(out) >= MAX_PATH_CARDS:
            break

    def _key(pair: Tuple[int, Dict[str, Any]]):
        index, card = pair
        dual = out_duals[index]
        if dual is None:
            # No leg breakdown for this card -- fall back to the displayed
            # score, and sort after every card that does have legs, so a card
            # with no evidence never displaces one that has it. Same
            # degradation rule as retarget_cards_to_nearer_goal's _key.
            return (
                len(MATCH_TIERS),
                -float(card.get("matchScorePct") or 0.0),
                0.0,
                str(card.get("pathName") or ""),
            )
        return dual_fit_sort_key(dual, str(card.get("pathName") or ""))

    ordered = [card for _, card in sorted(enumerate(out), key=_key)]
    for position, card in enumerate(ordered):
        card["isBestMatch"] = position == 0
    return ordered


def _path_card_title(item: TrajectorySearchItem, profile: ProfileFields) -> str:
    """Title a card as "{start} to {target}", where {start} is the role the
    path REALLY begins at (RC9).

    A generated row was minted for this Riser, so its start genuinely is the
    Riser's current role and framing it that way is honest. A curated row was
    written for whoever it was written for: if it starts at Senior Software
    Engineer, saying so is the difference between a card the Riser can act on
    and one that misrepresents the step. That matters more now than it used
    to, because the score penalises a start above or below the Riser's level
    -- the old rewrite concealed exactly the thing the number was reacting
    to, so a correctly-penalised card looked mysteriously low instead of
    legibly distant (live: a Junior Software Engineer saw "Junior Software
    Engineer to Engineering Manager" at 50% for a row starting at Senior).

    Note the rewrite is NOT what keeps self-referential titles off the page --
    ``_is_no_forward_progress`` filters those on the item's own target and is
    unaffected by anything here.
    """
    target = (item.target_title or "").strip()
    if not target:
        raw_title = (item.title or "").strip()
        parts = re.split(r"\s+to\s+", raw_title, maxsplit=1, flags=re.IGNORECASE)
        if len(parts) == 2:
            target = parts[1].strip()

    doc = item.document if isinstance(item.document, dict) else {}
    row_start = (item.start_title or "").strip()
    if bool(doc.get("is_generated")) or not row_start:
        # Generated for this Riser, or the row never recorded a start -- the
        # profile role is the best available and, for generated rows, correct.
        start = (profile.current_role or "").strip()
    else:
        start = row_start

    if start and target:
        return f"{start} to {target}"[:120]
    return ((item.title or "").strip() or f"{item.start_title} to {item.target_title}")[:120]


def _why_path(item: TrajectorySearchItem, profile: ProfileFields) -> str:
    sub = (item.subtitle or "").strip()
    if sub:
        return sub[:500]
    start = item.start_title or profile.current_role or "your role"
    end = item.target_title or profile.target_role or "the target role"
    return f"Catalog path from {start} toward {end}, ranked for your profile."


def _leg_pct(value: float | None) -> float | None:
    """A leg as a card number: clamped to 0-100 and rounded, or None.

    ``None`` stays ``None`` and is emitted as an explicit null rather than
    dropped -- an absent leg is absence of evidence, and a consumer must be
    able to tell "not measured" from "measured low". Unlike ``matchScorePct``
    these keep one decimal: they are diagnostic detail, not the headline.
    """
    if value is None:
        return None
    return round(max(0.0, min(100.0, float(value))), 1)


def _catalog_item_to_path_dict(
    item: TrajectorySearchItem,
    *,
    score: float,
    is_best: bool,
    profile: ProfileFields,
    legs: DualFitScore | None = None,
) -> Dict[str, Any]:
    """Project a catalog row into the frontend card payload.

    ``legs`` carries the three-leg breakdown behind ``score`` when the caller
    has it. It is ADDITIVE detail only: ``matchScorePct`` keeps exactly its
    previous meaning and value (the rounded blend) whether or not ``legs`` is
    supplied, so a frontend that ignores the new keys behaves identically. When
    ``legs`` is absent the new keys are emitted as explicit nulls (tier
    "unresolved") rather than omitted, so the payload shape is the same on
    every card-producing path.
    """
    doc = dict(item.document or {})
    title = _path_card_title(item, profile)
    # matchScorePct is meant to read as "how close is this alternative to the
    # requested transition" -- title/domain/level proximity -- not "how ready
    # is the Riser for it". `score` here was previously almost always
    # score_trajectory_dual_fit's combined_fit, which is min(role_fit,
    # skill_fit): the Riser's OWN skill-key overlap with the candidate role.
    # Reported live (teammate's example): "Fashion Designer -> CA" as the
    # requested target, with "Accountant"/"Company Secretary"/"Bookkeeping"
    # as similar options -- those should score progressively lower as they
    # drift from CA (e.g. 80/70/40%), but skill_fit tanked all of them
    # toward 0 regardless, since a fashion designer's skill keys share
    # essentially nothing with any accounting-family role's -- masking the
    # actual "how similar is this option to what you asked for" signal the
    # percentage is supposed to convey. Skill readiness for a given card is
    # already surfaced separately via `skillGapCount`/`effortLevel` below, so
    # recompute a role-only fit here (title/industry/transition-type
    # similarity, no skill-overlap floor) instead of trusting the caller's
    # `score`, which may still be skill-capped for its own (ranking/
    # threshold) purposes elsewhere.
    roles = resolve_roles_for_profile(profile)
    movement = _stated_movement(profile, roles)
    role_fit = score_trajectory_for_profile(
        profile,
        item,
        expected_transition=movement_to_transition_type(movement, roles),
        target_level=roles.target,
    )
    match_pct = int(round(max(0.0, min(100.0, role_fit))))
    return {
        "pathName": title[:120],
        "matchScorePct": match_pct,
        "isBestMatch": is_best,
        "roiIndicator": _roi_from_doc(doc),
        "salaryLpa": _salary_lpa_from_doc(doc),
        "timelineLabel": _timeline_from_doc(doc),
        "skillGapCount": _skill_gap_count(doc, profile),
        "effortLevel": _effort_from_doc(doc),
        "whyThisPath": _why_path(item, profile),
        "isSelected": False,
        "catalogTrajectoryId": str(item.trajectory_id),
        "dataConfidenceScore": doc.get("data_confidence_score"),
        "source": _path_source(doc),
        # --- Additive three-leg detail (see DualFitScore / MATCH_TIERS). ---
        "identityPct": _leg_pct(legs.role_fit) if legs else None,
        "readinessPct": _leg_pct(legs.skill_fit) if legs else None,
        # ``fitPct`` is NOT a term in ``matchScorePct``. It is the WITHIN-TIER
        # ORDERING signal ("of the paths that are the transition I asked for,
        # which suits my stated ambition?"), reported for transparency so a
        # card's position among its equal-scoring siblings is explainable. Do
        # not add it back into the blend -- see ``blend_fit_legs``.
        # Commonly None today: the fit leg needs embeddings, which are off
        # under the mock provider and absent on rows with no stored vector.
        "fitPct": _leg_pct(legs.fit) if legs else None,
        "matchTier": legs.match_tier if legs else MATCH_TIER_UNRESOLVED,
        # "expectations" (destination-level coverage) vs "document" (capped
        # bag-overlap fallback) -- lets a consumer tell real role expectations
        # from the weaker stand-in. None when there is no readiness leg.
        "readinessSource": legs.skill_fit_source if legs else None,
    }


async def _embed_query_vectors(query_texts: List[str]) -> List[List[float] | None]:
    """Embed several query texts in ONE provider round trip.

    The retrieval query and the fit query are both needed on every request. A
    batched call makes the fit leg cost an extra vector but not an extra
    request. Empty texts are skipped rather than embedded, and the result is
    positional: index i is the vector for query_texts[i], or None.

    Any failure degrades the whole batch to None rather than raising. A missing
    vector switches a leg off; it must never fail the page.
    """
    out: List[List[float] | None] = [None] * len(query_texts)
    settings = get_settings()
    if (settings.llm_embedding_provider or "mock").lower() == "mock":
        return out
    cleaned = [(q or "").strip()[:8000] for q in query_texts]
    wanted = [i for i, q in enumerate(cleaned) if q]
    if not wanted:
        return out
    try:
        prov = get_embedding_provider()
        vectors = await prov.embed([cleaned[i] for i in wanted])
    except Exception:
        log.exception("bff_trajectory.dense_embed_failed")
        emit_json(
            log,
            logging.WARNING,
            "bff.paths.dense_embed_failed",
            query_count=len(wanted),
        )
        return out
    for position, index in enumerate(wanted):
        if position < len(vectors):
            out[index] = vectors[position]
    return out


async def _embed_query_vector(query_text: str) -> List[float] | None:
    return (await _embed_query_vectors([query_text]))[0]


async def _fit_scores_by_id(
    conn: Any,
    vec: List[float] | None,
    trajectory_ids: List[str],
) -> Dict[str, float]:
    """Fit leg per candidate: cosine similarity to the title-free fit query.

    ``{}`` on any absence -- no vector, no candidates, or a query failure --
    which leaves every fit leg None and drops the leg out of the blend.
    """
    if vec is None or not trajectory_ids:
        return {}
    try:
        return await fetch_trajectory_similarity_by_ids(conn, vec, trajectory_ids)
    except Exception:
        log.exception("bff_trajectory.fit_similarity_failed")
        return {}


async def _dense_id_scores_from_vec(
    conn: Any,
    vec: List[float] | None,
) -> Dict[str, float]:
    if vec is None:
        return {}
    try:
        rows = await fetch_nearest_trajectory_ids_by_embedding(
            conn, vec, limit=DENSE_FETCH_LIMIT
        )
    except Exception:
        log.exception("bff_trajectory.dense_embed_failed")
        return {}
    out: Dict[str, float] = {}
    for row in rows:
        tid = str(row["trajectory_id"])
        dist = float(row["cosine_distance"])
        sim = max(0.0, min(1.0, 1.0 - dist))
        out[tid] = 100.0 * sim
    return out


async def _dense_id_scores(conn: Any, query_text: str) -> Dict[str, float]:
    vec = await _embed_query_vector(query_text)
    return await _dense_id_scores_from_vec(conn, vec)


@dataclass(frozen=True)
class MergedRetrieval:
    """Retrieval result plus what the movement filter rejected.

    ``near_miss_titles`` carries titles of candidates that were retrieved but
    dropped (wrong level / wrong track). They are NOT few-shot exemplars: the
    generation prompt labels them "Near-miss catalog paths (for
    differentiation)" and passes titles only, no document content
    (``trajectory_generation.py``). Keeping them alive matters precisely
    because ``filter_vertical`` no longer returns the unfiltered pool -- the
    LLM would otherwise lose the "don't just rebuild these" signal on exactly
    the requests where the filter emptied.

    ``unfiltered_passthrough`` is True when the movement filter could not run
    at all and ``items`` is the raw pool. The confidence gate treats that as
    insufficient, because an unfiltered pool served as a match is the original
    bug (see ``movement_classify.MovementFilterResult``).
    """

    items: List[Tuple[TrajectorySearchItem, float]]
    near_miss_titles: List[str]
    unfiltered_passthrough: bool = False
    # Per-candidate three-leg breakdown, keyed by ``str(trajectory_id)``. The
    # legs are already computed here to produce ``items``' combined score; this
    # just stops them being thrown away, so the card projection can surface
    # them without re-scoring (the fit leg in particular cannot be recomputed
    # synchronously -- it needs the query vector and a DB round trip).
    legs_by_id: Mapping[str, DualFitScore] = field(default_factory=dict)


async def retrieve_merged_paths(
    profile: ProfileFields,
) -> List[Tuple[TrajectorySearchItem, float]]:
    """Back-compat wrapper — items only (see ``retrieve_merged_paths_with_context``)."""
    return (await retrieve_merged_paths_with_context(profile)).items


async def retrieve_merged_paths_with_context(
    profile: ProfileFields,
) -> MergedRetrieval:
    t0 = time.perf_counter()
    settings = get_settings()
    q = build_profile_search_query(profile)
    q_trim = (q or "").strip()
    industry = profile.industry.strip() or None
    roles = resolve_roles_for_profile(profile)
    movement = _stated_movement(profile, roles)
    expected_transition = movement_to_transition_type(movement, roles)
    role_patterns = profile_role_like_patterns(profile)
    shape = search_query_shape(
        q_trimmed=q_trim,
        limit=LEXICAL_FETCH_LIMIT,
        industry=industry,
        transition_type=expected_transition,
        career_stage=None,
        tags=None,
    )
    emit_json(
        log,
        logging.INFO,
        "bff.paths.retrieve_started",
        movement=movement.value,
        **shape,
    )
    pool = await get_pool()
    # ONE round trip for both vectors. The fit query is deliberately title-free
    # (see build_profile_fit_query): titles are consumed by the identity leg,
    # and including them here flattens similarity across every candidate for
    # the same transition -- the exact set the fit leg exists to separate.
    fit_q = build_profile_fit_query(profile)
    embed_task = asyncio.create_task(_embed_query_vectors([q_trim, fit_q]))
    async with pool.acquire() as conn:
        _trim, lexical, _chunks = await fetch_trajectory_search(
            conn,
            q=q,
            industry=industry,
            transition_type=expected_transition,
            career_stage=None,
            tags=None,
            limit=LEXICAL_FETCH_LIMIT,
            include_embedding_text=False,
            extra_like_patterns=role_patterns or None,
        )
        retrieval_vec, fit_vec = await embed_task
        dense = await _dense_id_scores_from_vec(conn, retrieval_vec)
        sparse_ids: List[str] = []
        if settings.splade_enabled:
            try:
                from .sparse_retrieval import fetch_nearest_by_sparse_embedding
                from .splade_embed import encode_query_sparse

                sparse_vec = encode_query_sparse(q_trim)
                sparse_rows = await fetch_nearest_by_sparse_embedding(
                    conn, sparse_vec, limit=DENSE_FETCH_LIMIT
                )
                sparse_ids = [str(r["trajectory_id"]) for r in sparse_rows]
            except Exception:
                log.exception("bff_trajectory.sparse_embed_failed")

        lexical_ids = [str(it.trajectory_id) for it in lexical]
        dense_ids = list(dense.keys())
        ranked_lists = [
            ("lexical", lexical_ids),
            ("dense", dense_ids),
        ]
        if sparse_ids:
            ranked_lists.append(("sparse", sparse_ids))
        rrf_scores = rrf_merge(ranked_lists, k=settings.retrieval_rrf_k)
        fused_order = sort_ids_by_rrf(rrf_scores)

        by_id: Dict[str, TrajectorySearchItem] = {str(it.trajectory_id): it for it in lexical}
        retrieval_by_id: Dict[str, float] = {
            str(it.trajectory_id): _coerce_rank_to_score(float(it.rank or 0.0))
            for it in lexical
        }
        for tid, score in dense.items():
            retrieval_by_id[tid] = max(retrieval_by_id.get(tid, 0.0), score)
        missing = [tid for tid in fused_order if tid not in by_id]
        if missing:
            extra = await fetch_trajectories_by_ids(conn, missing, rank=0.0)
            for tid in missing:
                it = extra.get(tid)
                if it is None:
                    continue
                by_id[tid] = it
                # Was ``dense.get(tid, 40.0)``. Both that default and the
                # ``rank=40.0`` above were nominal placeholders that happened to
                # equal ``trajectory_bff_min_rank`` (40.0), so every item the
                # lexical leg never saw cleared the retrieval-confidence gate on
                # a constant -- ``40.0 < 40.0`` is False. Items found by dense
                # ANN have a real score in ``dense``; anything reachable only
                # through RRF gets its (small) fused score and no free pass.
                retrieval_by_id[tid] = max(
                    retrieval_by_id.get(tid, 0.0),
                    dense.get(tid, 0.0),
                    rrf_scores.get(tid, 0.0) * 100.0,
                )
                # The gate and _find_existing_catalog_match_for_request both
                # read item.rank directly; keep it truthful rather than leaving
                # the placeholder the row was loaded with.
                it.rank = retrieval_by_id[tid]

        candidates: List[TrajectorySearchItem] = []
        for tid in fused_order:
            it = by_id.get(tid)
            if it is not None:
                candidates.append(it)
        for it in lexical:
            tid = str(it.trajectory_id)
            if tid not in fused_order:
                candidates.append(it)

        classified = classify_catalog_by_movement(candidates, movement, roles)
        filtered = filter_catalog_by_salary_dip(classified.items, profile.salary_dip_comfort)
        kept_ids = {str(it.trajectory_id) for it in filtered}
        near_miss_titles = [
            (it.title or "").strip()
            for it in candidates
            if str(it.trajectory_id) not in kept_ids and (it.title or "").strip()
        ]
        # Fit leg for exactly the rows that survived filtering -- not the ANN
        # window, which would silently leave a surviving candidate with no fit
        # leg rather than a low one.
        fit_by_id = await _fit_scores_by_id(
            conn, fit_vec, [str(it.trajectory_id) for it in filtered]
        )
        merged_items = sorted(
            filtered,
            key=lambda it: _merged_sort_key(
                profile,
                it,
                retrieval_by_id.get(str(it.trajectory_id), 0.0),
                expected_transition=expected_transition,
                target_level=roles.target,
                start_level=roles.start,
                fit=fit_by_id.get(str(it.trajectory_id)),
            ),
        )
        top = merged_items[: max(MAX_PATH_CARDS, 2)]

        out: List[Tuple[TrajectorySearchItem, float]] = []
        legs_by_id: Dict[str, DualFitScore] = {}
        for item in top:
            dual = score_trajectory_dual_fit(
                profile,
                item,
                expected_transition=expected_transition,
                target_level=roles.target,
                start_level=roles.start,
                fit=fit_by_id.get(str(item.trajectory_id)),
            )
            out.append((item, dual.combined_fit))
            legs_by_id[str(item.trajectory_id)] = dual
            emit_json(
                log,
                logging.INFO,
                "bff.paths.match_score",
                trajectory_id=str(item.trajectory_id),
                combined_fit=round(dual.combined_fit, 2),
                identity=round(dual.role_fit, 2),
                identity_source=dual.role_fit_source,
                readiness=round(dual.skill_fit, 2) if dual.skill_fit is not None else None,
                readiness_source=dual.skill_fit_source,
                fit=round(dual.fit, 2) if dual.fit is not None else None,
                fit_source=dual.fit_source,
            )
        emit_json(
            log,
            logging.INFO,
            "bff.paths.retrieve_merged",
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
            lexical_count=len(lexical),
            dense_id_count=len(dense),
            sparse_id_count=len(sparse_ids),
            merged_unique_count=len(by_id),
            movement=movement.value,
            returned_count=len(out),
            rejected_by_filters=len(near_miss_titles),
            unfiltered_passthrough=classified.unfiltered_passthrough,
        )
        return MergedRetrieval(
            items=out,
            near_miss_titles=near_miss_titles,
            unfiltered_passthrough=classified.unfiltered_passthrough,
            legs_by_id=legs_by_id,
        )


# PLACEHOLDER — NOT A MEASUREMENT. This number is not derived from anything:
# a stub card has no catalog row, so there is no identity relationship, no
# destination expectations to measure readiness against, and no embedding to
# compare. All three legs are absent (the card reports them as null, with
# matchTier "unresolved"), which is the honest signal.
#
# It exists for ONE reason: the current frontend renders `{path.matchScorePct}%`
# unguarded in seven places, so an absent key paints the literal string
# "undefined% Profile Fit" — on exactly the path a Riser only reaches after
# generation has already failed. A modest constant is the least-bad way to keep
# that screen readable until the renderer can handle an absent score.
#
# Deliberately ONE value for BOTH stub cards: two different fabricated numbers
# would imply a comparison between them that does not exist. It is set below
# the range real catalog matches occupy so it cannot be mistaken for a strong
# result.
#
# DELETE THIS, and stop emitting matchScorePct on stub cards, as soon as the
# frontend guards the field (the reverted commit 3e19488 is the shape of that
# fix). Tracked as the only fabricated number left in this module.
STUB_PLACEHOLDER_MATCH_PCT = 60


# Fabricated timeline/skill-gap/effort for the stub cards, bucketed by how
# many global seniority levels (1-8 scale, see level_seniority) apart start
# and target are. A fixed "2-3 years" is a reasonable guess for a one-level
# bump but is flatly wrong for a multi-level jump (e.g. Associate Product
# Manager -> Chief Product Officer, ~5-6 levels) -- confirmed live: exactly
# that transition showed "2-3 years" / "2-4 years" on both stub cards.
# "unknown" (either level could not be resolved) uses the "large" bucket
# rather than a middle guess: understating how far a jump is is worse than
# overstating it in a last-resort payload nobody measured.
_STUB_ECONOMICS_BY_BUCKET: Dict[str, Dict[str, Tuple[Any, Any]]] = {
    "small": {
        "timeline": ("1-2 years", "2-3 years"),
        "skill_gap": (3, 4),
        "effort": ("low", "medium"),
    },
    "medium": {
        "timeline": ("2-4 years", "3-5 years"),
        "skill_gap": (4, 5),
        "effort": ("medium", "high"),
    },
    "large": {
        "timeline": ("4-7 years", "5-9 years"),
        "skill_gap": (5, 6),
        "effort": ("high", "high"),
    },
}


def _stub_economics_bucket(profile: ProfileFields) -> str:
    """"small" | "medium" | "large" by seniority-level distance between
    profile.current_role and profile.target_role. See
    ``_STUB_ECONOMICS_BY_BUCKET`` for why unresolved distance maps to "large".
    """
    try:
        roles = resolve_roles_for_profile(profile)
        start_rank = level_seniority(roles.start)
        target_rank = level_seniority(roles.target)
    except Exception:
        return "large"
    if start_rank is None or target_rank is None:
        return "large"
    distance = abs(target_rank - start_rank)
    if distance <= 1:
        return "small"
    if distance <= 3:
        return "medium"
    return "large"


def stub_paths_from_profile(profile: ProfileFields) -> List[Dict[str, Any]]:
    """Last resort when the catalog table is empty or unreadable — no ``catalogTrajectoryId``.

    These cards carry ``STUB_PLACEHOLDER_MATCH_PCT`` as ``matchScorePct`` — a
    placeholder, not a measurement, kept only because the renderer cannot yet
    handle an absent score. See that constant for why it exists and when to
    remove it. All three legs are reported as ``None`` with ``matchTier``
    ``"unresolved"``, which is the truthful part of this payload: nothing here
    was measured. Timeline/skill-gap/effort are also fabricated, not
    measured, but at least scaled to the size of the jump — see
    ``_stub_economics_bucket``.
    """
    role = profile.target_role.strip() or "Senior IC"
    cur = profile.current_role.strip() or "your field"
    econ = _STUB_ECONOMICS_BY_BUCKET[_stub_economics_bucket(profile)]
    timeline_a, timeline_b = econ["timeline"]
    gap_a, gap_b = econ["skill_gap"]
    effort_a, effort_b = econ["effort"]
    return [
        {
            "pathName": f"{cur} to {role}",
            "matchScorePct": STUB_PLACEHOLDER_MATCH_PCT,
            "isBestMatch": True,
            "roiIndicator": "2.8x",
            "salaryLpa": "35-50",
            "timelineLabel": timeline_a,
            "skillGapCount": gap_a,
            "effortLevel": effort_a,
            "whyThisPath": f"Aligns experience in {cur} toward {role}.",
            "isSelected": False,
            "source": "ai",
            "identityPct": None,
            "readinessPct": None,
            "fitPct": None,
            "matchTier": MATCH_TIER_UNRESOLVED,
            "readinessSource": None,
        },
        {
            "pathName": f"{cur} to {role}",
            "matchScorePct": STUB_PLACEHOLDER_MATCH_PCT,
            "isBestMatch": False,
            "roiIndicator": "2.4x",
            "salaryLpa": "40-60",
            "timelineLabel": timeline_b,
            "skillGapCount": gap_b,
            "effortLevel": effort_b,
            "whyThisPath": "Technical leadership path with lighter people management.",
            "isSelected": False,
            "source": "ai",
            "identityPct": None,
            "readinessPct": None,
            "fitPct": None,
            "matchTier": MATCH_TIER_UNRESOLVED,
            "readinessSource": None,
        },
    ]


async def paths_from_catalog_slice(profile: ProfileFields, *, limit: int) -> List[Dict[str, Any]]:
    """When lexical+dense retrieval returns nothing, return profile-ranked catalog rows."""
    cap = max(1, min(int(limit), MAX_PATH_CARDS))
    industry = profile.industry.strip() or None
    roles = resolve_roles_for_profile(profile)
    movement = _stated_movement(profile, roles)
    expected_transition = movement_to_transition_type(movement, roles)
    pool = await get_pool()
    async with pool.acquire() as conn:
        _trim, items, _chunks = await fetch_trajectory_search(
            conn,
            q=None,
            industry=industry,
            transition_type=expected_transition,
            career_stage=None,
            tags=None,
            limit=LEXICAL_FETCH_LIMIT,
            include_embedding_text=False,
        )
        if not items and industry:
            emit_json(
                log,
                logging.INFO,
                "bff.paths.catalog_slice_unfiltered_fallback",
                industry=industry,
            )
            _trim, items, _chunks = await fetch_trajectory_search(
                conn,
                q=None,
                industry=None,
                transition_type=expected_transition,
                career_stage=None,
                tags=None,
                limit=LEXICAL_FETCH_LIMIT,
                include_embedding_text=False,
            )
        if not items:
            return []

        items = filter_catalog_by_movement(items, movement, roles)
        items = filter_catalog_by_salary_dip(items, profile.salary_dip_comfort)
        domain_kept = filter_catalog_by_stated_domain(
            [(item, float(item.rank or 0.0)) for item in items],
            profile,
        )
        items = [item for item, _ in domain_kept]
        # Same ordering rule as the merged path (``dual_fit_sort_key``): tier
        # first so fit can never reorder across tiers. No fit leg is available
        # on this path -- there is no query vector here -- so the third term is
        # constant and title breaks the remaining ties.
        ranked = sorted(
            items,
            key=lambda it: dual_fit_sort_key(
                score_trajectory_dual_fit(
                    profile,
                    it,
                    expected_transition=expected_transition,
                    target_level=roles.target,
                    start_level=roles.start,
                ),
                it.title or "",
            ),
        )[:cap]

    out: List[Dict[str, Any]] = []
    for i, item in enumerate(ranked):
        dual = score_trajectory_dual_fit(
            profile,
            item,
            expected_transition=expected_transition,
            target_level=roles.target,
            start_level=roles.start,
        )
        out.append(
            _catalog_item_to_path_dict(
                item,
                score=dual.combined_fit,
                is_best=(i == 0),
                profile=profile,
                legs=dual,
            )
        )
    for i, d in enumerate(out):
        d["isBestMatch"] = i == 0
    return out


async def _try_llm_catalog_fallback(
    profile: ProfileFields,
    *,
    near_miss_titles: List[str] | None,
    gate_reason: str | None = None,
    force_regenerate: bool = False,
    extra_query_context: str | None = None,
    legs_out: Dict[str, DualFitScore] | None = None,
) -> List[Tuple[TrajectorySearchItem, float]]:
    """Generate or reuse a catalog row via LLM; returns merged tuple list or [].

    ``legs_out``, when given, receives the generated row's three-leg breakdown
    keyed by ``str(trajectory_id)``. It is an out-parameter rather than a
    changed return type so the reflexion caller keeps its existing signature.

    ``force_regenerate`` / ``extra_query_context`` exist for the trajectory
    reflexion agent's bounded retry (see ``services/trajectory_reflexion.py``):
    when a first draft fails a reflexion rule, the retry needs to (a) skip the
    fingerprint-reuse cache so it doesn't just get the same rejected row back,
    and (b) tell the LLM what to fix. Normal (non-reflexion) callers leave
    both at their defaults and get identical behavior to before.
    """
    settings = get_settings()
    if not settings.trajectory_bff_llm_fallback:
        return []
    roles = resolve_roles_for_profile(profile)
    movement = _stated_movement(profile, roles)
    q = build_profile_search_query(profile)
    if extra_query_context:
        q = f"{q}\n\n{extra_query_context.strip()}"
    # Seniority, never `ordinal`. On a synthesized ladder `ordinal` is the
    # synthesis-insertion allocation counter, so a distance derived from it is
    # noise -- and this value goes straight into the generation prompt, where it
    # sizes the card's stages and timeline. None when either rank is unknown:
    # trajectory_generation omits the prompt line entirely for None, which is
    # the honest outcome. Never substitute a fabricated number here.
    start_rank = level_seniority(roles.start)
    target_rank = level_seniority(roles.target)
    level_distance: int | None = None
    if start_rank is not None and target_rank is not None:
        level_distance = abs(target_rank - start_rank)
    ctx = ProfileFallbackContext(
        current_role=profile.current_role,
        target_role=profile.target_role,
        industry=profile.industry,
        career_ambition=profile.career_ambition,
        movement=movement,
        movement_type=profile.movement_type,
        salary_dip_comfort=profile.salary_dip_comfort,
        start_level_id=roles.start.level_id if roles.start else None,
        target_level_id=roles.target.level_id if roles.target else None,
        near_miss_titles=near_miss_titles or None,
        skill_keys=sorted(_profile_resolved_skill_keys(profile)),
        years_experience=profile.years_experience or None,
        level_distance=level_distance,
    )
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            item = await ensure_catalog_entry_for_query(
                conn, q, profile_ctx=ctx, force_regenerate=force_regenerate
            )
        # A generated path IS the stated transition by construction, so its
        # identity leg is 100 -- earned, not asserted. Readiness and fit are
        # measured like any other row; see score_generated_path_fit.
        dual = score_generated_path_fit(profile, item, start_level=roles.start)
        emit_json(
            log,
            logging.INFO,
            "bff.paths.llm_fallback",
            trajectory_id=str(item.trajectory_id),
            gate_reason=gate_reason,
            combined_fit=round(dual.combined_fit, 2),
            identity=round(dual.role_fit, 2),
            identity_source=dual.role_fit_source,
            readiness=round(dual.skill_fit, 2) if dual.skill_fit is not None else None,
            readiness_source=dual.skill_fit_source,
            fit=round(dual.fit, 2) if dual.fit is not None else None,
            fit_source=dual.fit_source,
        )
        if legs_out is not None:
            legs_out[str(item.trajectory_id)] = dual
        return [(item, dual.combined_fit)]
    except Exception:
        log.exception("bff_trajectory.llm_fallback_failed")
        return []


async def _build_path_cards_with_merged(
    profile: ProfileFields,
    *,
    roles: ResolvedRoles | None = None,
) -> Tuple[List[Dict[str, Any]], List[TrajectorySearchItem]]:
    """Build path cards and return the catalog items used for grounding.

    ``roles``, when passed, overrides the internal ``resolve_roles_for_profile``
    call below that feeds ``gate_dual``/``movement`` -- but that override is
    LOGGING-ONLY on this path. ``gate_dual`` is consumed solely by the
    ``bff.fallback_gate`` ``emit_json`` call below; it never reaches a card.
    The per-card scores the Riser actually sees come from ``legs_by_id``,
    populated by ``retrieve_merged_paths_with_context``, which re-resolves
    roles deterministically (via ``resolve_roles_for_profile`` inside that
    function, unconditionally) BEFORE this override site runs -- so the
    override here cannot reach them; the deterministic resolution has already
    shadowed it.

    The one place an adjudicated ``roles`` value is user-visible is
    ``retarget_cards_to_nearer_goal``, which receives it separately from
    ``generate_paths_payload_for_profile``. That is a deliberate scoping
    decision, not an oversight: threading ``roles`` into
    ``retrieve_merged_paths_with_context`` itself is the change that WOULD
    make adjudication affect card scores, and it was scoped out so
    adjudication's blast radius stays limited to the reality-check re-target
    path for now. Do not "fix" this by rediscovering it as a bug -- see FIX 1
    in the adjudication task notes.

    Defaults to ``None`` so every other caller (tests, probes,
    ``generate_path_cards_for_profile``) keeps the deterministic-only
    behaviour unchanged.
    """
    settings = get_settings()
    merged: List[Tuple[TrajectorySearchItem, float]] = []
    rejected_titles: List[str] = []
    unfiltered_passthrough = False
    # Three-leg breakdowns for every card this call may emit -- retrieval fills
    # the catalog rows, the LLM fallback below adds the generated row.
    legs_by_id: Dict[str, DualFitScore] = {}
    try:
        retrieved = await retrieve_merged_paths_with_context(profile)
        merged = retrieved.items
        rejected_titles = retrieved.near_miss_titles
        unfiltered_passthrough = retrieved.unfiltered_passthrough
        legs_by_id.update(retrieved.legs_by_id)
    except Exception:
        log.exception("bff_trajectory.retrieve_failed")
        emit_json(
            log,
            logging.WARNING,
            "bff.paths.retrieve_failed",
            fallback="catalog_slice_or_stub",
        )

    assessment = assess_bff_retrieval_sufficiency(
        profile, merged, settings, unfiltered_passthrough=unfiltered_passthrough
    )
    gate_dual: DualFitScore | None = None
    if merged:
        roles = roles if roles is not None else resolve_roles_for_profile(profile)
        movement = _stated_movement(profile, roles)
        gate_dual = score_trajectory_dual_fit(
            profile,
            merged[0][0],
            expected_transition=movement_to_transition_type(movement, roles),
            target_level=roles.target,
            start_level=roles.start,
        )
    want_requested = _should_include_requested_ai_path(profile) or not assessment.sufficient
    requested: List[Tuple[TrajectorySearchItem, float]] = []
    if want_requested:
        existing_match = _find_existing_catalog_match_for_request(profile, merged, settings)
        if existing_match is not None:
            emit_json(
                log,
                logging.INFO,
                "bff.paths.reused_existing_catalog_match",
                trajectory_id=str(existing_match[0].trajectory_id),
                source=_path_source(existing_match[0].document or {}),
                score=round(existing_match[1], 2),
            )
            # BUG (fixed): this branch used to only set want_requested = False
            # and then silently drop `existing_match` -- `requested` stayed [].
            # A few lines below, `if requested:` is the only path that builds
            # real cards; when it's empty we fall through to
            # stub_paths_from_profile(), which NEVER sets catalogTrajectoryId.
            # Any path chosen from that stub is then guaranteed to fail later
            # in the generate_milestones job (it has no catalog row to build
            # a roadmap from), with no way to retry into success. Finding an
            # existing catalog match is the GOOD, common case -- it must
            # actually be used, not discarded.
            requested = [existing_match]
            want_requested = False
        elif not assessment.sufficient:
            emit_json(
                log,
                logging.INFO,
                "bff.fallback_gate",
                reason=assessment.reason.value if assessment.reason else None,
                top_retrieval_score=assessment.top_retrieval_score,
                top_profile_fit=assessment.top_profile_fit,
                top_combined_fit=round(gate_dual.combined_fit, 2) if gate_dual else None,
                top_role_fit=round(gate_dual.role_fit, 2) if gate_dual else None,
                top_skill_fit=round(gate_dual.skill_fit, 2)
                if gate_dual and gate_dual.skill_fit is not None
                else None,
                top_skill_fit_source=gate_dual.skill_fit_source if gate_dual else None,
                top_identity_source=gate_dual.role_fit_source if gate_dual else None,
                top_fit=round(gate_dual.fit, 2)
                if gate_dual and gate_dual.fit is not None
                else None,
                top_fit_source=gate_dual.fit_source if gate_dual else None,
                profile_skill_key_count=len(_profile_resolved_skill_keys(profile)),
                target_taxonomy_resolved=assessment.target_taxonomy_resolved,
                merged_count=len(merged),
            )
    if want_requested:
        # When the movement filter emptied, `merged` is [] and
        # collect_near_miss_titles has nothing to read -- fall back to the
        # titles it rejected so the prompt keeps its differentiation hint.
        near_misses = collect_near_miss_titles(merged) or rejected_titles[:3]
        requested = await _try_llm_catalog_fallback(
            profile,
            near_miss_titles=near_misses,
            gate_reason=assessment.reason.value if assessment.reason else "stated_target",
            legs_out=legs_by_id,
        )

    if requested:
        out = compose_requested_and_catalog_cards(
            profile,
            requested=requested,
            catalog=merged,
            legs_by_id=legs_by_id,
        )
        emit_json(
            log,
            logging.INFO,
            "bff.paths.cards_built",
            path_count=len(out),
            from_catalog=True,
            mixed_requested=True,
        )
        return out, [item for item, _ in requested + merged]

    if assessment.reason == FallbackReason.UNKNOWN_TARGET_ROLE:
        emit_json(
            log,
            logging.INFO,
            "bff.paths.stub_fallback",
            reason="unknown_target_llm_failed",
            target_role=(profile.target_role or "").strip(),
        )
        return stub_paths_from_profile(profile), []

    if not merged:
        try:
            slice_paths = await paths_from_catalog_slice(
                profile, limit=max(MAX_PATH_CARDS, 2)
            )
        except Exception:
            log.exception("bff_trajectory.catalog_slice_failed")
            slice_paths = []
        if slice_paths:
            emit_json(
                log,
                logging.INFO,
                "bff.paths.catalog_slice_fallback",
                path_count=len(slice_paths),
            )
            return slice_paths, []
        emit_json(
            log,
            logging.INFO,
            "bff.paths.stub_fallback",
            reason="empty_retrieval_and_catalog",
        )
        return stub_paths_from_profile(profile), []
    domain_kept = filter_catalog_by_stated_domain(merged, profile)
    if not domain_kept:
        emit_json(
            log,
            logging.INFO,
            "bff.paths.stub_fallback",
            reason="domain_filter_empty",
        )
        return stub_paths_from_profile(profile), []
    top = domain_kept[:MAX_PATH_CARDS]
    best_tid = str(top[0][0].trajectory_id)
    out = []
    for item, score in top:
        out.append(
            _catalog_item_to_path_dict(
                item,
                score=score,
                is_best=str(item.trajectory_id) == best_tid,
                profile=profile,
                legs=legs_by_id.get(str(item.trajectory_id)),
            )
        )
    for i, d in enumerate(out):
        d["isBestMatch"] = i == 0
    emit_json(
        log,
        logging.INFO,
        "bff.paths.cards_built",
        path_count=len(out),
        from_catalog=True,
    )
    return out, [item for item, _ in top]


def retarget_cards_to_nearer_goal(
    profile: ProfileFields,
    paths: List[Dict[str, Any]],
    catalog_items: List[TrajectorySearchItem],
    reality_check: Dict[str, Any] | None,
    *,
    roles: ResolvedRoles | None = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Phase two: when the reality check fires, match against the NEARER goal.

    The defect this exists for is one screen contradicting itself -- a reality
    check that says "aim for Engineering Manager" printed above an 81% best
    match for the CTO goal it has just called unrealistic, with the Engineering
    Manager card last. Once the system has recommended a nearer role, that role
    is what the cards should be measured against; the stated ask is retained as
    long-term context, not as the matching target. See spec Sec 7.3.

    WHY THIS IS A SECOND PASS rather than simply running realism first: realism
    is grounded in the retrieved rows (``assess_aspiration_realism(profile,
    catalog_items=...)`` reads them for its timeline estimate), so it cannot run
    before matching. Match against the stated target, run realism on those rows,
    then re-score.

    RE-SCORES, DOES NOT RE-RETRIEVE. A nearer goal is by construction on the way
    to the stated one, so its candidates are usually already in the set. That is
    an assumption, so it is measured: when no candidate resolves to the nearer
    goal, ``bff.paths.retarget_no_candidate`` is emitted, and the rate at which
    a second retrieval would actually be needed becomes observable before one is
    built.

    Returns ``(paths, reality_check)``. Every degradation returns the ORIGINAL
    scoring, unchanged, and says so in the payload -- never silently.

    ``roles``, when passed by ``generate_paths_payload_for_profile``, is the
    output of ``resolve_roles_for_profile_async`` -- freshly (and possibly
    LLM-adjudicated) resolved, NOT the cache-backed roles that
    ``retrieve_merged_paths_with_context`` used to score the same cards
    earlier in the request. This IS the one call site where that divergence
    is user-visible (see ``resolve_roles_for_profile_async``'s docstring,
    FIX 3): the ``start_level`` used below to classify movement and re-score
    every card can differ from the ``start_level`` the initial card scores
    were computed against, by design.
    """
    rc: Dict[str, Any] = dict(reality_check or {})
    stated = (profile.target_role or "").strip()
    cards = [dict(c) for c in paths]
    for card in cards:
        card.setdefault("scoredAgainst", stated)
        card["scoredAgainst"] = stated
    if reality_check is not None:
        rc.setdefault("statedTarget", stated)
        rc["retargetedToNearerGoal"] = False

    if not rc or not bool(rc.get("requiresRealityCheck")):
        return cards, rc

    from .aspiration_realism import _is_usable_nearer_step

    nearest = str(rc.get("realisticNearestStep") or "").strip()
    if not _is_usable_nearer_step(nearest, stated, profile.current_role or ""):
        emit_json(
            log,
            logging.INFO,
            "bff.paths.retarget_skipped",
            reason="unusable_nearer_step",
        )
        return cards, rc

    nearer_level = lookup_level(nearest)
    if nearer_level is None:
        # Identity IS a level comparison. With no level for the nearer goal
        # there is nothing to compute it against, so the stated-target scoring
        # stands -- the documented degradation (spec Sec 7.3), reported rather
        # than inferred from an unchanged payload.
        emit_json(
            log,
            logging.INFO,
            "bff.paths.retarget_skipped",
            reason="nearer_step_unresolved",
        )
        return cards, rc

    roles = roles if roles is not None else resolve_roles_for_profile(profile)
    start_level = roles.start
    movement = classify_movement(start_level, nearer_level)
    transition = movement_to_transition_type(
        movement, ResolvedRoles(start=start_level, target=nearer_level)
    )
    items_by_id = {str(i.trajectory_id): i for i in catalog_items}

    rescored: Dict[int, DualFitScore] = {}
    for index, card in enumerate(cards):
        item = items_by_id.get(str(card.get("catalogTrajectoryId") or ""))
        if item is None:
            # A stub or otherwise row-less card: nothing to re-score against.
            continue
        dual = score_trajectory_dual_fit(
            profile,
            item,
            expected_transition=transition,
            target_level=nearer_level,
            start_level=start_level,
            fit=card.get("fitPct"),
        )
        rescored[index] = dual
        card["matchScorePct"] = int(round(max(0.0, min(100.0, dual.combined_fit))))
        card["identityPct"] = _leg_pct(dual.role_fit)
        card["readinessPct"] = _leg_pct(dual.skill_fit)
        card["fitPct"] = _leg_pct(dual.fit)
        card["matchTier"] = dual.match_tier
        card["readinessSource"] = dual.skill_fit_source
        card["scoredAgainst"] = nearer_level.canonical_title

    if not any(d.match_tier == MATCH_TIER_EXACT for d in rescored.values()):
        emit_json(
            log,
            logging.INFO,
            "bff.paths.retarget_no_candidate",
            nearer_goal_level_id=nearer_level.level_id,
            card_count=len(cards),
            rescored_count=len(rescored),
        )

    def _key(pair: Tuple[int, Dict[str, Any]]):
        index, card = pair
        dual = rescored.get(index)
        if dual is None:
            # No level evidence against the nearer goal -- sorts after every
            # card that has some, never displacing one that does.
            return (
                len(MATCH_TIERS),
                -float(card.get("matchScorePct") or 0.0),
                0.0,
                str(card.get("pathName") or ""),
            )
        return dual_fit_sort_key(dual, str(card.get("pathName") or ""))

    ordered = [card for _, card in sorted(enumerate(cards), key=_key)]
    for position, card in enumerate(ordered):
        card["isBestMatch"] = position == 0

    rc["retargetedToNearerGoal"] = True
    rc["effectiveTarget"] = nearer_level.canonical_title
    rc["effectiveTargetLevelId"] = nearer_level.level_id
    emit_json(
        log,
        logging.INFO,
        "bff.paths.retargeted_to_nearer_goal",
        nearer_goal_level_id=nearer_level.level_id,
        stated_target_level_id=roles.target.level_id if roles.target else None,
        rescored_count=len(rescored),
        best_match_tier=ordered[0].get("matchTier") if ordered else None,
    )
    return ordered, rc


async def generate_path_cards_for_profile(profile: ProfileFields) -> List[Dict[str, Any]]:
    paths, _ = await _build_path_cards_with_merged(profile)
    return paths


async def generate_paths_payload_for_profile(
    profile: ProfileFields,
) -> Dict[str, Any]:
    """Path cards plus Gap 4/13 ``realityCheck`` (shared retrieval grounding).

    Runs the result through the trajectory reflexion evaluator (see
    ``services/trajectory_reflexion.py``) before returning: this always
    mechanically enforces "one nearest goal, target-domain only, no
    compound titles" and "similar options must relate to the target role",
    and additionally checks (with a bounded, feedback-driven retry) that the
    headline path is genuinely about the target role when
    ``settings.trajectory_reflexion_enabled`` is on.
    """
    from .aspiration_realism_llm import decide_aspiration_realism
    from .trajectory_reflexion import apply_reflexion

    with new_request_scope():
        # Adjudicate ambiguous legs once, up front. `roles` is passed to BOTH
        # call sites below, but its reach differs between them:
        #  - `_build_path_cards_with_merged` only lets it affect `gate_dual`/
        #    `movement`, which are logging-only on this path (see that
        #    function's docstring) -- the deterministic resolution inside
        #    `retrieve_merged_paths_with_context` has already produced the
        #    roles that score every card by the time this `roles` value could
        #    matter.
        #  - `retarget_cards_to_nearer_goal` is the ONE call site where this
        #    `roles` value is user-visible: it drives the nearer-goal
        #    comparison that rewrites `matchScorePct`/`matchTier` on the cards
        #    shown to the Riser. This is a deliberate scoping decision (see
        #    FIX 1/FIX 3 in the adjudication task notes), not an oversight --
        #    adjudication's blast radius is scoped to the reality-check
        #    re-target path only, for now.
        # Any failure here (provider error, unexpected exception in the async
        # layer itself) floors `roles` to `None`, which makes both call sites
        # fall back to their own internal `resolve_roles_for_profile(profile)`
        # call -- the exact pre-adjudication behaviour.
        # resolve_profile_roles_adjudicated already floors LLM failures to the
        # deterministic pick internally; this is a second, outer floor for
        # anything above that layer.
        #
        # NOTE (FIX 3): `roles` here comes from `resolve_roles_for_profile_async`,
        # which bypasses the Node-hash cache (`resolve_roles_with_cache`) and
        # re-resolves from scratch on every call. `retrieve_merged_paths_with_context`
        # (and therefore every catalog row's score) instead resolves via the
        # SYNCHRONOUS, cache-backed `resolve_roles_for_profile`. Within a single
        # request these two can legitimately disagree -- retrieval/cards see the
        # cached-hydrated roles, retarget sees the freshly (possibly LLM-adjudicated)
        # resolved roles. This divergence is deliberate, not a bug: see
        # `resolve_roles_for_profile_async`'s docstring for why it bypasses the
        # cache on purpose.
        try:
            roles = await resolve_roles_for_profile_async(profile)
        except Exception:
            log.exception("bff_trajectory.adjudication_failed")
            roles = None
        paths, merged_items = await _build_path_cards_with_merged(profile, roles=roles)
        # The LLM decides; the deterministic scorer supplies the raw inputs and the
        # failure floor. See services/aspiration_realism_llm.py -- this always
        # returns a payload, degrading to `assess_aspiration_realism` unchanged.
        reality_check = await decide_aspiration_realism(profile, catalog_items=merged_items)
        try:
            result = await apply_reflexion(
                profile,
                {"paths": paths, "realityCheck": reality_check},
                # The catalog rows behind the cards. Reflexion's Rule 1 judge reads
                # each row's own start_title/target_title; the card's pathName and
                # whyThisPath are presentation fields and must not decide
                # correctness (see check_target_relatedness).
                merged_items,
            )
            paths, reality_check = result.paths, result.reality_check
        except Exception:
            log.exception("bff_trajectory.reflexion_failed")
        # Phase two. Deliberately AFTER reflexion: reflexion is what finalises the
        # reality check (it can fill or replace ``realisticNearestStep`` from the
        # web-search path), and re-targeting must run against the nearest step the
        # Riser will actually be shown, not an intermediate one.
        try:
            paths, reality_check = retarget_cards_to_nearer_goal(
                profile, paths, merged_items, reality_check, roles=roles
            )
        except Exception:
            log.exception("bff_trajectory.retarget_failed")
        return {"paths": paths, "realityCheck": reality_check}


def _inr_median_to_career_value(salary_block: Any) -> int:
    if not isinstance(salary_block, dict):
        return 400_000
    tier = salary_block.get("tier_2") or salary_block.get("tier_1") or {}
    med = tier.get("median")
    if med:
        return max(100_000, int(int(med) // 10))
    lo = tier.get("min")
    hi = tier.get("max")
    if lo and hi:
        return max(100_000, int((int(lo) + int(hi)) // 20))
    return 400_000


def _stage_weight(stage: Dict[str, Any]) -> float:
    """How much of the trajectory's total duration this stage should get,
    relative to the other stages -- referenced (as a to-be-written helper)
    by ``trajectory_milestone_fallback._dedupe_identical_stage_timelines``,
    which already applies this same weighting to the LLM-generated fallback
    path; this is the matching implementation for the deterministic
    catalog-mapping path below.

    Weight is milestone count + skill count, since a stage with more
    milestones/skills to work through genuinely takes proportionally
    longer -- a stage with 5 milestones and 4 skills is not the same size
    as one with 2 milestones and 1 skill. Floored at 1 so an empty stage
    still gets a nonzero (if small) share rather than zero months.
    """
    milestones = stage.get("milestones")
    skills = stage.get("skills_to_acquire")
    count = 0
    if isinstance(milestones, list):
        count += len(milestones)
    if isinstance(skills, list):
        count += len(skills)
    return float(max(1, count))


def _stage_timeline(
    stage: Dict[str, Any],
    *,
    total_lo: Optional[int] = None,
    total_hi: Optional[int] = None,
    stage_count: int = 1,
    weight: Optional[float] = None,
    total_weight: Optional[float] = None,
) -> str:
    dur = stage.get("duration_months")
    if isinstance(dur, Mapping):
        lo = dur.get("min")
        hi = dur.get("max")
        try:
            if lo is not None and hi is not None:
                a, b = int(lo), int(hi)
                if a == b:
                    return f"{a} months"
                return f"{min(a, b)}-{max(a, b)} months"
            if lo is not None:
                return f"{int(lo)} months"
            if hi is not None:
                return f"{int(hi)} months"
        except (TypeError, ValueError):
            pass
    if isinstance(dur, (int, float)):
        return f"{int(dur)} months"
    if total_lo or total_hi:
        # Weighted allocation when a per-stage weight is available (e.g.
        # from _stage_weight, based on that stage's own milestone/skill
        # count) -- this is what makes stages with more work get a
        # proportionally longer window instead of every stage showing the
        # identical "total / stage_count" range (confirmed live: a 4-stage
        # roadmap where every single stage showed "24-33 months").
        # Falls back to an even split only when no weight was given at all.
        try:
            if weight is not None and total_weight:
                share = weight / total_weight
            else:
                share = 1.0 / max(1, stage_count)
            lo = int((total_lo or total_hi or 0) * share)
            hi = int((total_hi or total_lo or 0) * share)
        except (TypeError, ValueError, ZeroDivisionError):
            return "—"
        lo = max(1, lo)
        hi = max(lo, hi)
        if lo == hi:
            return f"{lo} months"
        return f"{lo}-{hi} months"
    return "—"


#: Most rows one milestone may contribute. Was 2, which capped
#: trajectory_activities and left milestone progress able to read only 0%, 50%
#: or 100%. See .claude/specs/milestone_improvements/Phase1/01.overview.md.
_MAX_MILESTONE_ACTIONS = 8
_MIN_MILESTONE_ACTIONS = 2


def _milestone_recommended_actions(
    stage: Dict[str, Any],
    milestone: Any,
    index: int,
) -> List[str]:
    """Project catalog prose into one verb-first row per undertaking.

    The catalog authors ``evidence`` as proof already produced ("Published
    RFCs with review comments and implementation links") and stage skills as
    multi-sentence how-to prose. Emitting either verbatim is what made the
    checklist read as a report rather than as work, and capping the result at
    two is what starved the progress rollup. Each source sentence is split
    into single undertakings, each fragment is rewritten verb-first, and the
    cap is raised - the sources themselves are unchanged.

    This is also the deterministic fallback and the baseline the LLM authoring
    path has to beat, so it must never raise and never return fewer rows than
    the previous behaviour did.
    """
    actions: List[str] = []
    seen: set[str] = set()

    def add(text: str) -> None:
        cleaned = clip_row(text)
        if not cleaned or len(cleaned.split()) < 2:
            return
        if is_banned_only(cleaned):
            return
        key = cleaned.lower()
        if key in seen:
            return
        seen.add(key)
        actions.append(cleaned)

    def add_prose(text: str, *, verb: str) -> None:
        for fragment in split_undertakings(text):
            if len(actions) >= _MAX_MILESTONE_ACTIONS:
                return
            add(to_imperative(fragment, default_verb=verb))

    name = ""
    if isinstance(milestone, Mapping):
        name = str(
            milestone.get("milestone") or milestone.get("name") or ""
        ).strip()
        # Evidence describes the artefact, so its rows become the act of
        # producing it (decision D2): "Performance test reports" turns into
        # "Publish the performance test report".
        add_prose(str(milestone.get("evidence") or ""), verb="publish")
        add_prose(
            str(
                milestone.get("how_to_achieve")
                or milestone.get("recommended_action")
                or ""
            ),
            verb="complete",
        )
        add_prose(str(milestone.get("description") or ""), verb="complete")
    else:
        name = str(milestone or "").strip()

    skills = [s for s in (stage.get("skills_to_acquire") or []) if isinstance(s, Mapping)]
    if skills:
        skill = skills[index % len(skills)]
        add_prose(str(skill.get("how_to_acquire") or ""), verb="complete")
        skill_name = str(skill.get("skill_name") or skill.get("skill") or "").strip()
        if skill_name and len(actions) < _MIN_MILESTONE_ACTIONS:
            add(f"Build a work sample that demonstrates {skill_name}")

    if name and len(actions) < _MIN_MILESTONE_ACTIONS:
        add(f"Deliver one artefact that proves: {name}")
    if len(actions) < _MIN_MILESTONE_ACTIONS:
        add(f"Review progress on {name or 'this milestone'} with a senior peer")
    return actions[:_MAX_MILESTONE_ACTIONS]


def map_catalog_document_to_milestones_payload(
    doc: Dict[str, Any],
    profile: ProfileFields,
) -> Dict[str, Any]:
    stages_in = doc.get("stages")
    if not isinstance(stages_in, list) or not stages_in:
        raise ValueError("document has no stages")
    stages_out: List[Dict[str, Any]] = []
    all_skill_names: List[str] = []
    total_lo = doc.get("total_duration_months_min")
    total_hi = doc.get("total_duration_months_max")
    try:
        total_lo_i = int(total_lo) if total_lo is not None else None
        total_hi_i = int(total_hi) if total_hi is not None else None
    except (TypeError, ValueError):
        total_lo_i, total_hi_i = None, None
    usable_stages = [st for st in stages_in[:6] if isinstance(st, dict)]
    stage_weights = [_stage_weight(st) for st in usable_stages]
    total_stage_weight = sum(stage_weights) or float(len(usable_stages) or 1)
    detailed_stage_count = max(0, get_settings().trajectory_detailed_stage_count)

    for sn, st in enumerate(usable_stages):
        stage_number = int(st.get("stage_number") or sn + 1)
        # Stage-detail split: stages past the threshold ship light — empty
        # description/rationale (empty strings: the backend .slice()s the
        # description), actions and careerValueInr untouched.
        light_stage = stage_number > detailed_stage_count
        title = str(st.get("title") or f"Stage {sn + 1}")[:120]
        timeline = _stage_timeline(
            st,
            total_lo=total_lo_i,
            total_hi=total_hi_i,
            stage_count=len(usable_stages),
            weight=stage_weights[sn],
            total_weight=total_stage_weight,
        )
        milestones_raw = st.get("milestones") or []
        mrows: List[Dict[str, Any]] = []
        for j, m in enumerate(milestones_raw[:8]):
            if isinstance(m, dict):
                name = str(m.get("milestone") or f"Milestone {j + 1}")[:200]
                # R13: the description must not repeat a checklist row. The
                # catalog's `evidence` is where the first action row comes
                # from, so it cannot also be the description - that is the
                # reported duplication defect, and it fired on every single
                # milestone. Only a real per-milestone description is used
                # now. When the catalog has none the field stays empty and the
                # panel omits the line, which the frontend already handles
                # (`milestone.completionCriteria ? ... : null`). Falling back
                # to the milestone name would just move the duplication under
                # the heading, and the stage objective is already the
                # `rationale` beside it. LLM authoring supplies a written
                # description in a later phase.
                desc = str(m.get("description") or "").strip()[:500]
            else:
                name = str(m)[:200]
                desc = ""
            rationale = str(st.get("objective") or "")[:280]
            if light_stage:
                desc = ""
                rationale = ""
            mrows.append(
                {
                    "sortOrder": j + 1,
                    "name": name,
                    "description": desc,
                    "rationale": rationale,
                    "recommendedActions": _milestone_recommended_actions(st, m, j),
                    "careerValueInr": _inr_median_to_career_value(
                        (st.get("salary_at_stage_end_inr") or {})
                    ),
                }
            )
        skills_raw = st.get("skills_to_acquire") or []
        skills_out: List[Dict[str, str]] = []
        for x in skills_raw:
            if isinstance(x, dict):
                nm = str(x.get("skill_name") or x.get("skill") or x.get("skill_key") or "").strip()
                if nm:
                    row: Dict[str, str] = {"name": nm}
                    # Same canonical-key resolution already used for
                    # skill_gaps/skillProgress above — attaching it here too
                    # lets the backend match this skill to its tagged
                    # activities by exact key instead of fuzzy name text.
                    catalog_key = _catalog_key_from_skill_item(x)
                    if catalog_key:
                        row["skillKey"] = catalog_key
                    skills_out.append(row)
                    all_skill_names.append(nm)
        blockers_raw = st.get("blockers") or []
        blockers_out: List[Dict[str, str]] = []
        for b in blockers_raw:
            if not isinstance(b, dict):
                continue
            blocker = str(b.get("blocker") or "").strip()
            if not blocker:
                continue
            blockers_out.append(
                {
                    "blocker": blocker[:300],
                    "severity": str(b.get("severity") or "")[:40],
                    "whyItHappens": str(b.get("why_it_happens") or "")[:500],
                    "howToOvercome": str(b.get("how_to_overcome") or "")[:500],
                }
            )
        stages_out.append(
            {
                "number": stage_number,
                "name": title,
                "timelineLabel": timeline,
                "milestones": mrows,
                "skills": skills_out[:MAX_SKILLS_YOU_WILL_BUILD],
                "blockers": blockers_out,
            }
        )

    # Final invariant check, independent of WHY any stages ended up sharing a
    # label. _stage_timeline's weighting above only fires when a stage has no
    # per-stage duration_months of its own -- but a catalog document can also
    # just have the SAME duration_months entered on some of its stages (bad
    # source data, not a code path this function controls).
    # Confirmed live: "QA -> Marine Biologist" showed "9-13 months" on all 4
    # stages even after the weighting fix, because each stage already had its
    # own (identical) duration_months straight from the stored document.
    # Confirmed again on "Financial Analyst -> FP&A Manager": only stages 1
    # and 2 (not all 3) had matching stored duration_months, so the original
    # `len(out_labels) == 1` guard -- which only caught every stage sharing
    # one label -- silently let that partial collision through unfixed.
    # This re-derives a weighted split whenever ANY label is reused by more
    # than one stage, regardless of which branch produced it and regardless
    # of how many stages are affected.
    if len(stages_out) > 1:
        label_counts: Dict[str, int] = {}
        for s in stages_out:
            label_counts[s["timelineLabel"]] = label_counts.get(s["timelineLabel"], 0) + 1
        has_collision = any(count > 1 for count in label_counts.values())
        if has_collision:
            shared_total_lo, shared_total_hi = total_lo_i, total_hi_i
            if not shared_total_lo and not shared_total_hi:
                # The document itself has no total_duration_months_min/max --
                # reconstruct a total by summing each stage's OWN currently-set
                # label (not just one shared label times the stage count,
                # since a partial collision means the labels aren't all the
                # same), so there's still a total to redistribute.
                total_lo_sum = 0
                total_hi_sum = 0
                reconstructable = True
                for s in stages_out:
                    label = s["timelineLabel"]
                    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
                    if m:
                        total_lo_sum += int(m.group(1))
                        total_hi_sum += int(m.group(2))
                        continue
                    m = re.match(r"^\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
                    if m:
                        v = int(m.group(1))
                        total_lo_sum += v
                        total_hi_sum += v
                        continue
                    reconstructable = False
                    break
                if reconstructable:
                    shared_total_lo, shared_total_hi = total_lo_sum, total_hi_sum
            if shared_total_lo or shared_total_hi:
                for sn, s in enumerate(stages_out):
                    share = stage_weights[sn] / total_stage_weight
                    lo = max(1, int((shared_total_lo or shared_total_hi or 0) * share))
                    hi = max(lo, int((shared_total_hi or shared_total_lo or 0) * share))
                    s["timelineLabel"] = f"{lo} months" if lo == hi else f"{lo}-{hi} months"

        # Tie-break pass: the weighted redistribution above still lands two
        # or more stages on the identical label whenever their stage_weights
        # are equal (e.g. every stage has the same milestone/skill count --
        # confirmed live on a same-current-and-target-role stub roadmap,
        # "data scientist -> Data Scientist", where a trivial 2-stage
        # fallback gave both stages "2-3 months"). `share` is the same float
        # for those stages, so int()-rounding it can never separate them.
        # This only nudges stages that are STILL tied after the weighted
        # pass, staggering each group by whole months around its original
        # value so labels stop colliding without materially changing the
        # total.
        label_groups: Dict[str, List[int]] = {}
        for idx, s in enumerate(stages_out):
            label_groups.setdefault(s["timelineLabel"], []).append(idx)
        for label, idxs in label_groups.items():
            if len(idxs) < 2:
                continue
            m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
            if m:
                lo0, hi0 = int(m.group(1)), int(m.group(2))
            else:
                m = re.match(r"^\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
                if not m:
                    continue
                lo0 = hi0 = int(m.group(1))
            n = len(idxs)
            for rank, idx in enumerate(idxs):
                offset = math.floor((rank - (n - 1) / 2) + 0.5)
                lo = max(1, lo0 + offset)
                hi = max(lo, hi0 + offset)
                stages_out[idx]["timelineLabel"] = (
                    f"{lo} months" if lo == hi else f"{lo}-{hi} months"
                )

    skill_gaps = _target_role_skill_gaps(doc, profile)
    core_gaps: List[str] = []
    readiness_prof: Mapping[str, int] = dict(profile.skill_proficiency or {})

    try:
        from ..skill_readiness import assess_readiness, core_gap_skill_keys

        roles = resolve_roles_for_profile(profile)
        profile_keys = sorted(_profile_resolved_skill_keys(profile) | set(readiness_prof))
        readiness = assess_readiness(
            start_level_id=roles.start.level_id if roles.start else None,
            target_level_id=roles.target.level_id if roles.target else None,
            profile_skill_keys=profile_keys,
            skill_proficiency=readiness_prof or None,
        )
        core_gaps = core_gap_skill_keys(readiness)
        existing = {
            (g.get("name") if isinstance(g, dict) else str(g)).lower()
            for g in skill_gaps
        }
        for key in core_gaps:
            skill_rec = get_skill_by_key(key)
            label = skill_rec.label if skill_rec else key.replace("_", " ").title()
            if label.lower() not in existing:
                skill_gaps = [
                    {
                        "name": label,
                        "criticality": "critical",
                    },
                    *skill_gaps,
                ]
    except Exception:
        log.debug("readiness.personalization skipped", exc_info=True)

    year_rows: List[Dict[str, Any]] = []
    for i, st in enumerate(usable_stages[:4]):
        sar = st.get("salary_at_stage_end_inr")
        role_label = _display_role_title(
            st.get("role_during_stage"),
            str(st.get("title") or f"Stage {int(st.get('stage_number') or i + 1)}"),
        )
        salary_label = "—"
        if isinstance(sar, dict):
            tier = sar.get("tier_2") or sar.get("tier_1") or {}
            if isinstance(tier, dict):
                lo = tier.get("min")
                hi = tier.get("max")
                med = tier.get("median")
                try:
                    if lo and hi:
                        salary_label = f"{int(int(lo) / 100_000)}-{int(int(hi) / 100_000)}"
                    elif med:
                        salary_label = str(int(int(med) / 100_000))
                except (TypeError, ValueError):
                    salary_label = "—"
        year_rows.append(
            {
                "label": role_label[:80],
                "salaryLpa": salary_label,
                "growthPct": min(80, 15 * (i + 1)),
            }
        )

    progress_names = _skills_you_will_build_names(doc) or all_skill_names
    sp = _skill_progress_rows(progress_names, readiness_prof)

    details_cache = {
        "skillGaps": skill_gaps[:6],
        "yearByYear": year_rows,
        "skillProgress": sp,
        "coreGapSkillKeys": core_gaps[:12],
    }
    details_cache = apply_focus_to_details_cache(
        stages_out,
        details_cache,
        profile=profile,
    )

    return {
        "stages": stages_out,
        "detailsCache": details_cache,
    }


async def milestones_payload_for_catalog_id(
    catalog_trajectory_id: str,
    profile: ProfileFields,
) -> Optional[Dict[str, Any]]:
    t0 = time.perf_counter()
    tid = catalog_trajectory_id.strip()
    if not tid:
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.load",
            hit=False,
            reason="empty_id",
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        return None
    pool = await get_pool()
    async with pool.acquire() as conn:
        by_id = await fetch_trajectories_by_ids(conn, [tid])
    item = by_id.get(tid)
    if item is None:
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.load",
            hit=False,
            reason="not_found",
            catalog_trajectory_id=tid,
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        return None
    doc = dict(item.document or {})
    try:
        payload = map_catalog_document_to_milestones_payload(doc, profile)
    except ValueError as e:
        emit_json(
            log,
            logging.WARNING,
            "bff.milestones.load",
            hit=False,
            reason="invalid_document",
            catalog_trajectory_id=tid,
            error=str(e),
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        raise
    gap_keys = (payload.get("detailsCache") or {}).get("coreGapSkillKeys") or []
    payload = await enrich_milestones_payload(
        payload,
        catalog_trajectory_id=tid,
        catalog_doc=doc,
        skill_proficiency=dict(profile.skill_proficiency or {}),
        gap_skill_keys=[str(k) for k in gap_keys if k],
    )
    stages = payload.get("stages") or []
    emit_json(
        log,
        logging.INFO,
        "bff.milestones.load",
        hit=True,
        catalog_trajectory_id=tid,
        stage_count=len(stages) if isinstance(stages, list) else 0,
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
    return payload


def apply_deterministic_refinement(
    refinement: Dict[str, Any],
    current: Dict[str, Any],
) -> Dict[str, Any]:
    """Reorder stages, relabel timelines, and sort skills (no LLM)."""
    stages_in: List[Dict[str, Any]] = copy.deepcopy(current.get("stages") or [])
    if not isinstance(stages_in, list):
        stages_in = []

    order = refinement.get("stageOrder")
    if isinstance(order, list) and order and stages_in:
        title_to_stage = {
            str(s.get("name", "")).strip().lower(): s
            for s in stages_in
            if isinstance(s, dict)
        }
        ordered: List[Dict[str, Any]] = []
        for title in order:
            key = str(title).strip().lower()
            st = title_to_stage.get(key)
            if st is not None and st not in ordered:
                ordered.append(st)
        for s in stages_in:
            if isinstance(s, dict) and s not in ordered:
                ordered.append(s)
        stages_in = ordered

    months = refinement.get("timelineMonths")
    if isinstance(months, int) and months > 0 and stages_in:
        # BUG (fixed): `per` used to be computed once outside the loop and
        # then the SAME formatted string -- including the trajectory-level
        # `months` total baked into the text via "(~{months} mo total)" --
        # was written into every single stage's timelineLabel. Since every
        # stage displayed that identical total-months figure, users saw the
        # same time on every stage, and it read as the trajectory's overall
        # total rather than that stage's own share of it.
        #
        # Distribute `months` across stages so each stage's label reflects
        # ONLY its own share (remainder spread across the first few stages
        # so the per-stage values still sum exactly to `months`), formatted
        # the same way the rest of this module labels stage timelines
        # (see _stage_timeline): a plain "N months" string, no embedded
        # trajectory-level total.
        n = len(stages_in)
        base = months // n
        remainder = months % n
        for idx, st in enumerate(stages_in):
            if isinstance(st, dict):
                stage_months = max(1, base + (1 if idx < remainder else 0))
                st["timelineLabel"] = f"{stage_months} months"

    pri = refinement.get("skillPriorities")
    if isinstance(pri, list) and pri:
        priority_names = {
            str(p.get("skill", "")).strip().lower()
            for p in pri
            if isinstance(p, dict)
            and str(p.get("priority", "")).lower() == "priority"
        }

        def sort_skills(skills: Any) -> List[Dict[str, Any]]:
            if not isinstance(skills, list):
                return []
            out = [x for x in skills if isinstance(x, dict)]
            out.sort(
                key=lambda x: (
                    0
                    if str(x.get("name", "")).strip().lower() in priority_names
                    else 1,
                    str(x.get("name", "")).lower(),
                )
            )
            return out

        for st in stages_in:
            if isinstance(st, dict):
                st["skills"] = sort_skills(st.get("skills"))

    details = copy.deepcopy(current.get("detailsCache") or {})
    if not isinstance(details, dict):
        details = {}

    return {"stages": stages_in, "detailsCache": details}


async def refine_trajectory_milestones(
    profile: ProfileFields,
    refinement: Dict[str, Any],
    current: Dict[str, Any],
) -> Dict[str, Any]:
    """In-place roadmap adjustment for ``POST /internal/trajectory/refine``.

    Applies deterministic edits, then LLM (or fallback) enrichment for new stages
    and free-text updates. Returns milestones shape plus grounded ``changeSummary``.
    """
    from .trajectory_change_summary import summarize_trajectory_changes
    from .trajectory_focus_llm import apply_focus_to_details_cache_async
    from .trajectory_refinement import enrich_refinement_payload

    payload = apply_deterministic_refinement(refinement, current)
    payload = await enrich_refinement_payload(profile, refinement, payload)
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}
    payload["detailsCache"] = await apply_focus_to_details_cache_async(
        payload.get("stages") or [],
        details,
        profile=profile,
    )
    summary = await summarize_trajectory_changes(
        current,
        payload,
        trigger="refine",
        refinement_request=refinement,
        profile=profile,
    )
    payload["changeSummary"] = summary.get("changeSummary") or []
    payload["significant"] = bool(summary.get("significant"))
    stages = payload.get("stages") or []
    emit_json(
        log,
        logging.INFO,
        "bff.refine.done",
        stage_count=len(stages) if isinstance(stages, list) else 0,
        change_summary_count=len(payload["changeSummary"]),
        significant=payload["significant"],
    )
    return payload
