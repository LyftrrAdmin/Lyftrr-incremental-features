"""Skill-based role resolution — disambiguate titles using profile skills and YoE."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Dict, Iterable, List, Literal, Mapping, Optional, Sequence, Tuple

from ...config import get_settings
from ..skills.loader import resolve_profile_skill_keys
from .loader import get_level_by_id, lookup_level
from .role_level_skills_loader import (
    LevelSkillExpectation,
    get_level_skill_expectations,
    score_expectation_coverage,
)
from .types import LevelRecord, ResolvedLevel, ResolvedRoles

log = logging.getLogger("app.taxonomy.role_resolution")

RoleResolutionConfidence = Literal["high", "medium", "low"]
# Kept in step with services/taxonomy/types.py and internal_taxonomy_schemas.py.
# "llm_synthesized" is never produced by anything in this module -- the resolver
# stays synchronous, pure and offline -- but the union is shared.
RoleResolutionMethod = Literal[
    "alias_exact",
    "alias_exact_normalized",
    "fuzzy_alias",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
    "llm_synthesized",
    "unresolved",
]

_SKILL_MIN_SCORE_DEFAULT = 35.0
_SKILL_DISAMBIGUATE_DELTA = 15.0
# Expectation weights moved to role_level_skills_loader (CORE_WEIGHT/NICE_WEIGHT)
# when the scoring was shared with the trajectory dual-fit skill leg.
_YOE_BONUS_MAX = 12.0

# Defaults for the tiers added in phase 1. Every one is overridable through
# settings so a bad threshold is an env change, not a redeploy. Values come from
# the sweep in tests/reports/role_resolution_sweep.json - see that report before
# changing any of them.
#
# 90 sits above the measured "software development engineer" vs "software
# development manager" pair (87.7) and below its exact-superset matches (100).
_FUZZY_MIN_RATIO_DEFAULT = 90.0
# A winner must beat the best alias of any *other* track by this much. 5 is
# enough to reject the manager pair while letting a clean single-track win
# through; a tie across tracks (ratio 100 for "software engineer", claimed by
# two tracks) is refused and falls through to skills.
_FUZZY_TRACK_MARGIN_DEFAULT = 5.0
# Ranking-only nudge toward the declared function. Calibrated against the
# existing 0-100 scale, where the YoE bonus tops out at 12: comparable to being
# one ordinal off on experience - enough to break a near-tie, not enough to
# override a clear skills signal.
_FUNCTION_PRIOR_BONUS_DEFAULT = 10.0
# Mirror of the prior: overriding the declared function costs about what the
# prior grants.
_CROSS_TRACK_MARGIN_DEFAULT = 10.0
# Floor for accepting a skills match when the title hints no track at all.
# Higher than the ordinary floor, and confidence is capped, so the editorial
# queue still sees the title. Set above 100 to disable the branch entirely.
_UNHINTED_MIN_SCORE_DEFAULT = 55.0


def _yoe_ordinal_hint(years_experience: int | None) -> int | None:
    """Years of experience -> a rung on the global 1-8 seniority band.

    Caps at 5 on purpose. Bands 6-8 (director, VP, C-level) are organisational
    scope, not tenure: twenty years of experience is evidence of a Principal
    Engineer, never of a VP. Letting tenure reach the top of a track is exactly
    how a 16-year Engineering Manager would land in the CTO seat.
    """
    if years_experience is None or years_experience < 0:
        return None
    if years_experience <= 2:
        return 1
    if years_experience <= 5:
        return 2
    if years_experience <= 9:
        return 3
    if years_experience <= 14:
        return 4
    return 5


def _yoe_bonus(level: LevelRecord, years_experience: int | None) -> float:
    """Reward a level whose SENIORITY is close to what the stated YoE implies.

    Reads ``seniority_rank``, never ``ordinal``: ordinal is a per-track
    allocation key assigned in synthesis insertion order, so scoring against it
    rewarded whichever level happened to be written first.
    """
    hint = _yoe_ordinal_hint(years_experience)
    if hint is None:
        return 0.0
    if level.seniority_rank is None:
        # Unknown seniority is missing evidence, not a poor match.
        return 0.0
    delta = abs(level.seniority_rank - hint)
    if delta == 0:
        return _YOE_BONUS_MAX
    if delta == 1:
        return _YOE_BONUS_MAX * 0.5
    if delta == 2:
        return _YOE_BONUS_MAX * 0.25
    return 0.0


def _infer_track_id(
    title: str,
    *,
    industry: str | None = None,
    professional_function: str | None = None,
) -> str | None:
    """Heuristic track hint from title and profile context."""
    # Deliberately not filtered for synthetic levels: an exact alias hit on a
    # synthesized title should return its synthetic track, which is the whole
    # point of synthesizing it. lookup_level is exact-only, so it cannot fire
    # for any title other than the one that was synthesized. Do not "fix" this.
    alias_level = lookup_level(title)
    if alias_level is not None:
        return alias_level.track_id
    norm = " ".join((title or "").lower().split())
    fn = (professional_function or "").lower()
    ind = (industry or "").lower()
    if "product" in fn or "pm" in norm.split():
        if "program" in norm:
            return "program_management"
        return "product_management"
    if "manager" in norm or norm in ("em", "engineering manager"):
        return "engineering_management"
    if "data" in fn or "analyst" in norm:
        return "analytics_ic"
    if "engineer" in norm or "developer" in norm or "sde" in norm:
        return "product_ic_eng"
    if "product" in ind:
        return "product_management"
    return None


_MIN_SKILL_DISCRIMINATION_DEFAULT = 0.34

# Keyed on the set of levels the shares were computed from, so an expectations
# reload (invalidate_role_level_skills_cache) cannot serve stale shares.
_SKILL_LEVEL_SHARE_CACHE: Dict[frozenset[str], Dict[str, float]] = {}


# A share is a statistic about the vocabulary, and a statistic needs a sample.
# Below this many levels the gate is meaningless -- with one level loaded every
# skill in it has a share of 1.0 and NOTHING would be discriminating -- so it
# stands down rather than rejecting everything. This is the sparse-taxonomy and
# partially-loaded-cache case, not a tuning knob.
_MIN_POOL_FOR_DISCRIMINATION = 8


def _curated_levels_with_skills() -> frozenset[str]:
    """The levels the skills ranking actually draws from."""
    from .role_level_skills_loader import all_levels_with_skills

    return frozenset(
        lid
        for lid in all_levels_with_skills()
        if not getattr(get_level_by_id(lid), "is_synthetic", False)
    )


def _skill_level_shares() -> Mapping[str, float]:
    """Share of levels-with-expectations that list each skill key."""
    from .role_level_skills_loader import level_skill_keys

    # Measured over the SAME pool _rank_levels_by_skills ranks over, which
    # excludes synthetic levels. Using every level would make a skill's share
    # depend on how many synthetic levels happen to be loaded, so synthesizing
    # an unrelated role could push a skill across the threshold and silently
    # change an unrelated resolution -- caught by
    # test_role_synthesis_isolation's frozen cases, which is what that test is
    # for. The denominator must not move for reasons outside the pool.
    level_ids = _curated_levels_with_skills()
    cached = _SKILL_LEVEL_SHARE_CACHE.get(level_ids)
    if cached is not None:
        return cached
    shares: Dict[str, float] = {}
    total = len(level_ids)
    if total:
        counts: Dict[str, int] = {}
        for lid in level_ids:
            for key in level_skill_keys(lid):
                counts[key] = counts.get(key, 0) + 1
        shares = {key: n / total for key, n in counts.items()}
    _SKILL_LEVEL_SHARE_CACHE.clear()
    _SKILL_LEVEL_SHARE_CACHE[level_ids] = shares
    return shares


def _is_discriminating_skill(skill_key: str) -> bool:
    """True when holding ``skill_key`` narrows WHICH level someone is at.

    A skill listed by most levels is background vocabulary. It is perfectly real
    and often "core", but it carries no information about the rung, so it must
    not be able to resolve one on its own.
    """
    configured = get_settings().role_resolution_min_skill_discrimination
    max_share = float(
        configured if configured is not None else _MIN_SKILL_DISCRIMINATION_DEFAULT
    )
    if max_share >= 1.0:
        return True
    if len(_curated_levels_with_skills()) < _MIN_POOL_FOR_DISCRIMINATION:
        return True
    share = _skill_level_shares().get(skill_key)
    if share is None:
        # No level lists it, so it cannot have pulled a level into the ranking
        # in the first place. Treat it as non-evidence rather than as maximally
        # rare -- "rare" and "absent from the vocabulary" are not the same.
        return False
    return share <= max_share


def _score_level_skills(
    profile_keys: frozenset[str],
    expectations: Tuple[LevelSkillExpectation, ...],
    *,
    level: LevelRecord,
    years_experience: int | None,
    skill_proficiency: Mapping[str, int] | None = None,
) -> float:
    # The weighted core/nice, proficiency-aware coverage lives in
    # role_level_skills_loader so the trajectory dual-fit skill leg scores the
    # same data the same way. Only the YoE bonus and the 0.0-on-nothing-to-score
    # contract are resolution-specific and stay here.
    #
    # DELIBERATELY NO ``current_level_expectations`` HERE -- do not "unify" this
    # with the trajectory readiness leg, which does pass it. Resolution is what
    # PRODUCES the current level; inferring the profile's unassessed proficiency
    # from the resolved level while resolving it would be circular, and the
    # level a candidate is being scored against would feed its own score. The
    # two call sites differ on purpose (spec §6.3). Resolution keeps the flat
    # ``UNSTATED_PROFICIENCY_DEFAULT`` floor.
    base = score_expectation_coverage(
        profile_keys,
        expectations,
        skill_proficiency=skill_proficiency,
    )
    if base is None:
        return 0.0
    return min(100.0, base + _yoe_bonus(level, years_experience))


def _rank_levels_by_skills(
    profile_keys: frozenset[str],
    *,
    years_experience: int | None,
    track_id: str | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
    function_prior_track_id: str | None = None,
) -> List[Tuple[LevelRecord, float, float]]:
    """Rank levels by skill overlap.

    Returns ``(level, raw_score, ranking_score)`` per level, best first.
    ``ranking_score`` carries the function prior and is used only for ordering;
    ``raw_score`` is what confidence and the editorial-proposal trigger read, so
    a prior can never flatter a weak match into looking strong.
    """
    from .loader import get_taxonomy

    if not profile_keys:
        return []

    # No reload here. This used to call load_role_level_skills_from_json() on
    # every invocation, which silently clobbered a Postgres load and made
    # role_level_skills_source=postgres inert for the resolver -- and would have
    # made synthesized expectations invisible to it. get_level_skill_expectations
    # already lazy-loads from JSON when the cache is empty, so the JSON path is
    # unchanged; the only thing the call added was the clobbering.
    prior_bonus = float(
        get_settings().role_resolution_function_prior_bonus or _FUNCTION_PRIOR_BONUS_DEFAULT
    )
    raw = get_taxonomy()
    ranked: List[Tuple[LevelRecord, float, float]] = []
    for tr in raw.get("tracks") or []:
        if not isinstance(tr, dict):
            continue
        tid = str(tr.get("track_id") or "")
        if track_id and tid != track_id:
            continue
        # Synthetic tracks never enter the ranking pool. Their expectations are
        # an LLM's guess for one specific title, so letting them compete on
        # skill overlap would let a guess outscore a curated level for a user
        # who resolves correctly today. Together with the _ALIAS_BASE_INDEX
        # filter in loader._parse_taxonomy_payload this leaves exact alias and
        # level_id hydration as the only ways to reach a synthetic level.
        # Reverting either filter makes tests/test_role_synthesis_isolation.py
        # fail, which is the point of that test.
        if bool(tr.get("is_synthetic")):
            continue
        for lv in tr.get("levels") or []:
            if not isinstance(lv, dict):
                continue
            level_id = str(lv.get("level_id") or "")
            level = get_level_by_id(level_id)
            if level is None:
                continue
            # Belt and braces: the typed record carries the flag even if the raw
            # payload dict lost it, and the raw payload is the thing that lost
            # the type in the first place.
            if level.is_synthetic:
                continue
            expectations = get_level_skill_expectations(level_id)
            if not expectations:
                continue
            # A level may only be ranked on evidence the profile actually
            # supplies. score_expectation_coverage is correct on its own -- it
            # skips any expectation the profile does not hold (`skill_key not in
            # keys`), so zero overlap scores zero. But _score_level_skills adds
            # _yoe_bonus on top REGARDLESS of overlap, so a level with no
            # matching skill at all still scores > 0 and the `score > 0` test
            # below filters nothing. Years of experience alone then ranked
            # levels, and the caller resolved off the top of that ranking.
            #
            # Measured before this guard: a single junk skill
            # ({"zzzz_not_a_real_skill"}) ranked 10 levels, byte-identical to a
            # purely clinical profile ({patient_care, triage, phlebotomy}) --
            # which is how a Registered Nurse acquired
            # start_level_id=engineering_management.em in the catalogue.
            #
            # Dropping to no skills-based candidate is the CORRECT outcome for a
            # profile the taxonomy has no vocabulary for: the caller then falls
            # back to title/alias resolution or leaves the leg unresolved, and
            # unresolved is a state the pipeline handles. A confident wrong level
            # is not.
            overlap = profile_keys & {exp.skill_key for exp in expectations}
            if not overlap:
                continue
            # ...and the overlap must actually NARROW the field. A skill held by
            # most levels is background vocabulary: it says the person works,
            # not which rung they are on. Without this, generic tokens alone
            # resolve a level -- measured, a profile of
            # {communication, time_management, patient_care} ranked
            # program_management.pmo at 48.9, clearing
            # role_resolution_skill_min_score (35.0) on nothing but
            # `communication` and `time_management`, while `patient_care` -- the
            # only skill that identifies a nurse -- matched no level at all.
            #
            # Importance is no substitute for this test: the most universal
            # skills in the live taxonomy (stakeholder_mgmt 13/21,
            # communication 9/21) are declared "core".
            if not any(_is_discriminating_skill(key) for key in overlap):
                continue
            score = _score_level_skills(
                profile_keys,
                expectations,
                level=level,
                years_experience=years_experience,
                skill_proficiency=skill_proficiency,
            )
            if score > 0:
                bonus = (
                    prior_bonus
                    if function_prior_track_id and level.track_id == function_prior_track_id
                    else 0.0
                )
                ranked.append((level, score, score + bonus))
    ranked.sort(key=lambda row: (-row[2], -row[1], -row[0].ordinal))
    return ranked


@dataclass(frozen=True)
class AdjudicationCandidate:
    level_id: str
    canonical_title: str
    track_id: str
    seniority_rank: int | None
    core_skills: Tuple[str, ...]
    score: float


@dataclass(frozen=True)
class AdjudicationRequest:
    """A resolution the deterministic tiers could not settle.

    ``candidates`` is the ONLY permissible answer set. ``deterministic_level_id``
    is carried for the failure floor, and is deliberately NOT shown to the model
    -- telling it which one the tiers preferred would just launder the existing
    guess.
    """

    title: str
    candidates: Tuple[AdjudicationCandidate, ...]
    deterministic_level_id: Optional[str]
    reason: str


def adjudication_request_for(
    title: str,
    ranked: List[Tuple[LevelRecord, float, float]],
    *,
    resolved: Optional[ResolvedLevel],
) -> Optional[AdjudicationRequest]:
    """Escalate only when the tiers genuinely cannot separate the candidates.

    Returns ``None`` when the deterministic answer stands, which must be the
    common case: on the measured sample 8 of 10 titles never reach the LLM.

    Resolution confidence is deliberately NOT a gate here, outside the
    ``fuzzy_medium`` check. ``near_tie`` and ``cross_track`` are computed
    purely from the skills ranking, so a high-confidence resolution can still
    escalate (measured: "Senior Data Scientist", `alias_exact_normalized`,
    confidence `high`, escalates on a 3.0-point skills gap). That is
    intentional: a confident resolution whose skills evidence points somewhere
    else is exactly the case worth a second opinion, and the deterministic
    pick stays the failure floor either way (see ``deterministic_level_id``
    below and Task 4).
    """
    cfg = get_settings()
    if not cfg.role_resolution_adjudicate_enabled:
        return None
    if len(ranked) < 2:
        # One candidate is not a tie, and zero is unresolved -- which generation
        # already handles, and which no shortlist can improve.
        return None

    margin = float(cfg.role_resolution_adjudicate_margin)
    cross_margin = float(cfg.role_resolution_adjudicate_cross_track_margin)
    # raw_score (index 1), never ranking_score (index 2): the latter carries the
    # function prior, which would mask a genuine tie.
    #
    # BUG FIX: this used to read ranked[0][1]/ranked[1][1] POSITIONALLY,
    # assuming `ranked` is sorted raw-score descending. It is not --
    # _rank_levels_by_skills sorts by ranking_score (index 2), which carries
    # the function-prior bonus (see resolve_profile_roles' professional_function
    # -> function_prior_track_id). With a non-zero prior, the position-0 raw
    # score can be LOWER than position-1's, making `gap` negative and firing
    # near_tie on what is actually a wide raw separation. Task 4 is the first
    # real caller and resolve_profile_roles is exactly the path that produces
    # a prior, so this is no longer a latent bug. Sort a copy by raw score so
    # the gap is always computed on the true top-two, independent of whatever
    # order the prior-boosted ranking put them in.
    raw_ranked = sorted(ranked, key=lambda row: -row[1])
    top_score, second_score = raw_ranked[0][1], raw_ranked[1][1]
    gap = top_score - second_score
    near_tie = gap < margin
    # Cross-track is a WIDER window, not an unconditional trigger. Without the
    # margin term this fires whenever the runner-up happens to sit in another
    # track however distant -- "Product Manager" wins by 66.14 points over
    # analytics_ic.analyst and would escalate, which criterion A2 forbids.
    #
    # Uses the same raw-ordered top two as `gap` above, for the same reason:
    # the prior-boosted `ranked` order can put a same-track runner-up ahead of
    # a genuinely closer cross-track raw score, silently disabling this check.
    cross_track = (
        raw_ranked[0][0].track_id != raw_ranked[1][0].track_id
    ) and gap < cross_margin
    fuzzy_medium = (
        resolved is not None
        and resolved.method == "fuzzy_alias"
        and resolved.confidence == "medium"
    )
    if not (near_tie or cross_track or fuzzy_medium):
        return None

    # cross_track first: it is the more specific classification, and a
    # cross-track gap under the narrow margin satisfies both predicates.
    reason = "cross_track" if cross_track else ("near_tie" if near_tie else "fuzzy_medium")
    limit = max(2, int(cfg.role_resolution_adjudicate_max_candidates))
    # NOTE: the ambiguity decision above (near_tie/cross_track) is made on
    # `raw_ranked` -- the top two by RAW score. The shortlist actually offered
    # to the model, `selected`, is sliced from `ranked` -- the top N by
    # PRIOR-BOOSTED ranking_score. These are not the same ordering whenever a
    # function prior is in play, so the two levels judged "ambiguous" (the
    # raw-sorted top two) are NOT guaranteed to both land in `selected`: a
    # prior can push one of them out of the top `limit` by ranking_score even
    # though it was one of the two raw-closest. This is a real, bounded quirk,
    # not a bug to close here -- it is bounded because the deterministic level
    # is always force-injected below when the ranking would otherwise omit it,
    # so the floor is always selectable regardless of which raw-tied candidate
    # the ranking_score cut left out.
    selected = list(ranked[:limit])

    # `ranked` and the resolution that produced `resolved` are not guaranteed
    # to be the same universe. resolve_role_with_skills confines its own
    # ranking to the alias's track (rank_track = alias_level.track_id above),
    # but a caller may pass an unconfined ranking -- exactly what happens when
    # a fuzzy/typo title resolves within one track while the skills evidence
    # ranks highest in a completely different one (measured: "Enginering
    # Manager" resolves to engineering_management.em, but an unconfined
    # skills ranking on an engineering profile puts four IC engineering
    # levels ahead of it, and it drops off the shortlist entirely). Since
    # AdjudicationRequest.candidates is the ONLY permissible answer set, a
    # shortlist that cannot express "the deterministic answer was right"
    # does not adjudicate -- it forces a relocation, guaranteed wrong when
    # the deterministic tier was in fact correct. Guarantee the deterministic
    # level is always a selectable candidate, using the score the
    # deterministic tier actually assigned it (never a score from `ranked`,
    # which may not even contain this level).
    if resolved is not None and resolved.level.level_id not in {
        lvl.level_id for lvl, _raw, _rank in selected
    }:
        selected = selected[: limit - 1] + [(resolved.level, resolved.score, resolved.score)]

    # Sort by score descending unconditionally -- not only on the inject path
    # above -- so the exposed order always matches the "best first" contract.
    # _rank_levels_by_skills sorts on the prior-boosted ranking_score (index
    # 2), but candidates here expose raw score (index 1); with a non-zero
    # function_prior_track_id those two orderings can disagree.
    selected.sort(key=lambda row: -row[1])

    candidates = tuple(
        AdjudicationCandidate(
            level_id=lvl.level_id,
            canonical_title=lvl.canonical_title,
            track_id=lvl.track_id,
            seniority_rank=lvl.seniority_rank,
            core_skills=tuple(
                exp.skill_key
                for exp in (get_level_skill_expectations(lvl.level_id) or ())
                if exp.importance == "core"
            ),
            score=round(float(raw), 3),
        )
        for lvl, raw, _rank in selected
    )
    return AdjudicationRequest(
        title=title.strip(),
        candidates=candidates,
        deterministic_level_id=(resolved.level.level_id if resolved is not None else None),
        reason=reason,
    )


def _level_in_track_by_seniority(track_id: str, wanted: int | None) -> LevelRecord | None:
    """Pick the level in ``track_id`` whose seniority is NEAREST ``wanted``.

    ``wanted`` is a rung on the global 1-8 band, from a seniority word in the
    title ("Senior ...", via ``SENIORITY_ORDINALS``) or from years of experience
    (``_yoe_ordinal_hint``). Single-level tracks absorb every seniority token
    this way, which is the point.

    Two things changed here, and both matter once a track holds exec levels:

    * It selected on ``ordinal``, which is a per-track *allocation* key, not a
      seniority. A synthesized track allocates ordinals in insertion order, so
      the pick was arbitrary there; and on the curated management ladder, where
      ordinal and seniority now genuinely differ, it was simply wrong.
    * It fell back to ``levels[-1]`` -- the TOP of the track -- when no level
      matched exactly. With a track that runs Manager -> Director -> VP -> CTO,
      a seniority hint of 5 matches nothing and would hand back the CTO seat.
      Sixteen years of experience is not a C-level appointment.

    Nearest wins; a tie goes to the LOWER rank. Over-promotion is the failure
    mode this whole change exists to remove, so the tie-break leans the safe
    way. Levels with unknown seniority are skipped: they cannot be compared, and
    guessing is what got us here.
    """
    from .loader import get_taxonomy

    levels: List[LevelRecord] = []
    for tr in get_taxonomy().get("tracks") or []:
        if not isinstance(tr, dict) or str(tr.get("track_id") or "") != track_id:
            continue
        for lv in tr.get("levels") or []:
            if not isinstance(lv, dict):
                continue
            found = get_level_by_id(str(lv.get("level_id") or ""))
            if found is not None and found.seniority_rank is not None:
                levels.append(found)
    if not levels:
        return None
    levels.sort(key=lambda lvl: (lvl.seniority_rank, lvl.level_id))
    if wanted is None:
        return levels[0]
    target = int(wanted)
    return min(levels, key=lambda lvl: (abs(lvl.seniority_rank - target), lvl.seniority_rank))


def _fuzzy_track_match(
    title: str,
    *,
    years_experience: int | None,
) -> Tuple[LevelRecord, float] | None:
    """Near-miss spellings of a known title -> the right track.

    Matching runs on suffix-stripped base titles only. "Software Engineer I" and
    "Software Engineer II" differ by one character, so any string metric scores
    them as the same title; the ordinal has to be recovered from the stripped
    token instead, never from the fuzz.

    A base title claimed by more than one track (for example "software
    engineer") produces no margin and is refused on purpose - skills decide it.
    """
    from rapidfuzz import fuzz

    from .loader import get_alias_base_index
    from .title_normalizer import expand_acronyms, strip_seniority

    base, ordinal_token = strip_seniority(expand_acronyms(title))
    if not base:
        return None

    settings = get_settings()
    min_ratio = float(settings.role_resolution_fuzzy_min_ratio or _FUZZY_MIN_RATIO_DEFAULT)
    margin = float(settings.role_resolution_fuzzy_track_margin or _FUZZY_TRACK_MARGIN_DEFAULT)

    best_by_track: Dict[str, Tuple[float, LevelRecord]] = {}
    for key, recs in get_alias_base_index().items():
        # token_set_ratio alone is subset-tolerant, which is exactly wrong here:
        # the one-word base "engineer" is a subset of "site reliability
        # engineer" and scores 100, so every unknown "<something> engineer"
        # would land on whichever level happens to own that bare word. Pairing
        # it with token_sort_ratio keeps genuine typos and plurals ("data
        # scientists" -> 96.6) while dropping the degenerate subset matches
        # ("site reliability engineer" vs "engineer" -> 48.5).
        ratio = min(
            float(fuzz.token_set_ratio(base, key)),
            float(fuzz.token_sort_ratio(base, key)),
        )
        for rec in recs:
            current = best_by_track.get(rec.track_id)
            if current is None or ratio > current[0]:
                best_by_track[rec.track_id] = (ratio, rec)
    if not best_by_track:
        return None

    ordered = sorted(best_by_track.items(), key=lambda item: (-item[1][0], item[0]))
    best_track, (best_ratio, best_level) = ordered[0]
    runner_up = ordered[1][1][0] if len(ordered) > 1 else 0.0
    if best_ratio < min_ratio or best_ratio - runner_up < margin:
        return None

    wanted_rank = (
        ordinal_token if ordinal_token is not None else _yoe_ordinal_hint(years_experience)
    )
    if wanted_rank is None:
        # Nothing said anything about seniority, so trust the level whose alias
        # actually matched rather than dropping to the bottom of the track.
        return best_level, best_ratio
    level = _level_in_track_by_seniority(best_track, wanted_rank)
    if level is None:
        return None
    return level, best_ratio


def _lookup_normalized(title: str) -> LevelRecord | None:
    """Exact alias lookup retried on the acronym-expanded and stripped title.

    This, not the fuzzy tier, is what rescues a bare "SDE": an acronym scores
    about 20 against its expansion, so no string metric bridges the two.
    """
    from .title_normalizer import expand_acronyms, strip_seniority

    expanded = expand_acronyms(title)
    if expanded and expanded != (title or "").strip().lower():
        hit = lookup_level(expanded)
        if hit is not None:
            return hit
    base, _ordinal = strip_seniority(expanded or title)
    if base:
        hit = lookup_level(base)
        if hit is not None:
            return hit
    return None


def _confidence_from_score(
    score: float,
    *,
    method: RoleResolutionMethod,
) -> RoleResolutionConfidence:
    if method == "alias_exact":
        return "high"
    if score >= 55.0:
        return "high"
    if score >= 40.0:
        return "medium"
    return "low"


def resolve_role_with_skills(
    title: str,
    skill_keys: Sequence[str] | Iterable[str],
    *,
    years_experience: int | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
    industry: str | None = None,
    professional_function: str | None = None,
    is_current_leg: bool = False,
) -> ResolvedLevel | None:
    """Resolve a free-text role title to a taxonomy level using skills and optional YoE.

    Tiers, in order: exact alias, alias retried on the acronym-expanded and
    suffix-stripped title, fuzzy track match, skills, unresolved.

    ``is_current_leg`` decides how the skills tier treats the function hint
    derived from the onboarding dropdown. On the current leg the hint is a
    *prior*: the title describes work the user actually does, so a wrong
    dropdown must not veto a good skills match. On the target leg it stays a
    *gate*, exactly as before - an aspirational "CTO" must stay unresolved, or
    trajectory generation and the Reality Check would silently score the goal
    against the user's own current level. It defaults to ``False`` so an
    un-threaded caller fails safe.
    """
    settings = get_settings()
    skill_min_score = float(settings.role_resolution_skill_min_score or _SKILL_MIN_SCORE_DEFAULT)
    cross_track_margin = float(
        settings.role_resolution_cross_track_margin or _CROSS_TRACK_MARGIN_DEFAULT
    )
    unhinted_min_score = float(
        settings.role_resolution_unhinted_min_score or _UNHINTED_MIN_SCORE_DEFAULT
    )
    track_hint = _infer_track_id(
        title,
        industry=industry,
        professional_function=professional_function,
    )
    # What the *title* alone says, with no help from the onboarding dropdown or
    # the industry. This is a much stronger signal than the profile fields: a
    # user who typed "Development Manager" told us they manage. Skills may pick
    # the level inside that track, never a different track.
    title_hint = _infer_track_id(title)
    if not settings.role_resolution_use_skills:
        level = lookup_level(title)
        if level is None:
            return None
        return ResolvedLevel(
            level=level,
            confidence="high",
            method="alias_exact",
            score=100.0,
        )

    profile_keys = frozenset(resolve_profile_skill_keys(tuple(skill_keys)))
    alias_level = lookup_level(title)
    alias_method: RoleResolutionMethod = "alias_exact"

    if alias_level is None:
        normalized = _lookup_normalized(title)
        if normalized is not None:
            alias_level = normalized
            alias_method = "alias_exact_normalized"

    if alias_level is None:
        fuzzy = _fuzzy_track_match(title, years_experience=years_experience)
        if fuzzy is not None:
            # A fuzzy hit enters as an alias rather than as a final answer, so
            # the existing skills-disambiguation margin still applies. Returning
            # here instead would preempt it: "Senior Engineer" fuzzes to the
            # engineering track at ordinal 2, but staff-level skills should
            # still be able to promote it, exactly as they did before this tier
            # existed.
            alias_level, _fuzzy_ratio = fuzzy
            alias_method = "fuzzy_alias"

    alias_score = 0.0
    if alias_level is not None:
        expectations = get_level_skill_expectations(alias_level.level_id)
        alias_score = _score_level_skills(
            profile_keys,
            expectations,
            level=alias_level,
            years_experience=years_experience,
            skill_proficiency=skill_proficiency,
        )

    if alias_level is not None:
        rank_track: str | None = alias_level.track_id
        prior_track: str | None = None
    elif is_current_leg and title_hint is None:
        # The title names no track, so the only hint left comes from the
        # dropdown. Score every track and let that hint nudge, not decide - this
        # is the case the whole change exists for.
        rank_track, prior_track = None, track_hint
    elif is_current_leg:
        rank_track, prior_track = title_hint, None
    else:
        rank_track, prior_track = track_hint, None
    ranked = _rank_levels_by_skills(
        profile_keys,
        years_experience=years_experience,
        track_id=rank_track,
        skill_proficiency=skill_proficiency,
        function_prior_track_id=prior_track,
    )
    best_skill_level: LevelRecord | None = None
    best_skill_score = 0.0
    if ranked:
        best_skill_level, best_skill_score, _best_ranking_score = ranked[0]

    if alias_level is not None and not profile_keys:
        resolved = ResolvedLevel(
            level=alias_level,
            # A fuzzy hit is a guess about spelling: never high confidence, so
            # the title keeps flowing to the editorial queue for a human to see.
            confidence="medium" if alias_method == "fuzzy_alias" else "high",
            method=alias_method,
            score=100.0,
        )
        _emit_resolved(title, resolved)
        return resolved

    if alias_level is not None and profile_keys:
        if (
            best_skill_level is not None
            and best_skill_level.level_id != alias_level.level_id
            and best_skill_score >= skill_min_score
            and best_skill_score >= alias_score + _SKILL_DISAMBIGUATE_DELTA
        ):
            resolved = ResolvedLevel(
                level=best_skill_level,
                confidence=_confidence_from_score(best_skill_score, method="skill_overlap"),
                method="skill_overlap",
                score=best_skill_score,
            )
            _emit_resolved(title, resolved)
            return resolved

        method: RoleResolutionMethod = (
            alias_method
            if alias_method != "alias_exact"
            else ("alias_plus_skill" if profile_keys else "alias_exact")
        )
        conf = (
            "high"
            if alias_method != "fuzzy_alias" and (alias_score >= 50.0 or not profile_keys)
            else "medium"
        )
        resolved = ResolvedLevel(
            level=alias_level,
            confidence=conf,  # type: ignore[assignment]
            method=method,
            score=max(alias_score, 100.0 if method == "alias_exact" else alias_score),
        )
        _emit_resolved(title, resolved)
        return resolved

    if profile_keys and best_skill_level is not None and best_skill_score >= skill_min_score:
        accepted = False
        cap_confidence = False
        if not is_current_leg:
            # Target leg, unchanged: skills may pick a level only when the title
            # itself points at a known track (e.g. "Senior Engineer"). Unknown
            # aspirations (CFO, CEO) stay unresolved so generation and the
            # reality check use the raw goal.
            accepted = track_hint is not None
        elif title_hint is not None:
            # The title named a track and ranking was confined to it.
            accepted = True
        elif track_hint is None:
            # Nothing in the title or the dropdown names a track. The current
            # role still describes real work, so a strong skills match is worth
            # having - at a higher floor, and never at high confidence.
            accepted = best_skill_score >= unhinted_min_score
            cap_confidence = True
        elif best_skill_level.track_id == track_hint:
            accepted = True
        else:
            # Disagreeing with the declared function has to cost something, or
            # the prior would be pointless.
            best_in_hint = max(
                (raw for lvl, raw, _rank in ranked if lvl.track_id == track_hint),
                default=0.0,
            )
            accepted = best_skill_score >= best_in_hint + cross_track_margin
            cap_confidence = True

        if accepted:
            confidence = _confidence_from_score(best_skill_score, method="skill_overlap")
            if cap_confidence and confidence == "high":
                confidence = "medium"
            resolved = ResolvedLevel(
                level=best_skill_level,
                confidence=confidence,
                method="skill_overlap",
                # Deliberately the raw score, never the prior-boosted ranking
                # score: confidence and the backend's editorial-proposal trigger
                # both read this.
                score=best_skill_score,
            )
            _emit_resolved(title, resolved)
            return resolved

    if alias_level is not None:
        resolved = ResolvedLevel(
            level=alias_level,
            confidence="medium",
            method=alias_method,
            score=alias_score if profile_keys else 100.0,
        )
        _emit_resolved(title, resolved)
        return resolved

    log.debug(
        "taxonomy.role_resolution title=%s hit=false profile_skill_count=%s",
        title.strip()[:80],
        len(profile_keys),
    )
    return None


def _emit_resolved(title: str, resolved: ResolvedLevel) -> None:
    log.debug(
        "taxonomy.role_resolution title=%s hit=true level_id=%s track_id=%s "
        "confidence=%s method=%s score=%s",
        title.strip()[:80],
        resolved.level.level_id,
        resolved.level.track_id,
        resolved.confidence,
        resolved.method,
        round(resolved.score, 1),
    )


def resolve_profile_roles(
    current: str,
    target: str,
    *,
    skill_keys: Sequence[str] | Iterable[str] = (),
    years_experience: int | None = None,
    skill_proficiency: Mapping[str, int] | None = None,
    industry: str | None = None,
    professional_function: str | None = None,
) -> ResolvedRoles:
    """Resolve start/target levels; skills disambiguate when titles are ambiguous."""
    start_res = resolve_role_with_skills(
        current,
        skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
        is_current_leg=True,
    )
    target_res = resolve_role_with_skills(
        target,
        skill_keys,
        years_experience=None,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
        is_current_leg=False,
    )
    return ResolvedRoles(
        start=start_res.level if start_res else None,
        target=target_res.level if target_res else None,
        start_resolution=start_res,
        target_resolution=target_res,
    )
