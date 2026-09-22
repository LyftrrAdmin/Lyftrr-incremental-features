"""Reflexion agent for trajectory path generation (Actor -> Evaluator -> bounded retry).

Background: this module implements what the team calls a "reflexion" check --
see https://www.promptingguide.ai/techniques/reflexion. The Actor is the
existing trajectory-generation pipeline in ``bff_trajectory_catalog.py`` /
``aspiration_realism.py``; this module is the Evaluator (+ Self-Reflection
feedback loop) that runs after a first draft is built and, when a violation
is found, either fixes it mechanically (no LLM call) or issues ONE bounded
retry of the Actor with feedback appended to the query.

Rules enforced (as specified by the team):
  1. The trajectory content (best/"requested" path) must relate to the
     stated TARGET role.
  2. Exactly ONE nearest-goal suggestion is surfaced, and it must be a
     single concrete role -- never a compound/hybrid title such as
     "SDE / Financial Analyst".
  3. That one nearest goal must come from the TARGET domain only, never
     the current domain.
  4. Other ("similar") trajectory path options shown must be related to
     the target role (or a close neighbor of it).

Rules 2-4 are enforced deterministically by reusing the domain-group
helpers already in ``bff_trajectory_catalog.py`` (no LLM call, no latency
cost -- these are just data hygiene fixes). Rule 1 is the one rule that
benefits from grounding beyond what's already in the DB, so it alone uses
a parallel web-search tool + one LLM judgement call, and only when
``settings.trajectory_reflexion_enabled`` is True.

When taxonomy/catalog data has no nearest-goal candidate at all (e.g. an
executive/unmodeled target role with no earlier rungs in our own data --
the "Financial Analyst -> Chief Financial Officer" case that prompted
this), the agent also falls back to a parallel web search for a plausible
intermediate role (``fill_nearer_goal_via_web_search_if_missing``). That
candidate is never trusted outright: reflexion re-verifies it against
Rule 3 (target-domain-only) the same way it verifies every other nearest-
goal candidate, and silently drops it rather than surface an off-domain or
hallucinated suggestion. Also gated behind ``trajectory_reflexion_enabled``.

This module is intentionally conservative about latency: the team's own
prior incident (see ``trajectory_bff_grounded_salary_enabled`` in
config.py) was an ~80s tail on the interactive generate-paths path from
sequential search + extra LLM extraction. Here, searches for rule 1 run
concurrently (``asyncio.gather``), the retry budget is hard-capped at
``settings.trajectory_reflexion_max_retries`` (default 1), and the whole
module is a no-op unless explicitly enabled.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Sequence, Tuple

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..search.factory import get_reflexion_search_provider
from ..search.format import format_snippets_for_llm
from .grounding_cache import cached_role_grounding
from .json_extract import extract_json_object

log = logging.getLogger("app.trajectory_reflexion")

# Reused rather than re-implemented -- these already encode the domain-group
# classification the team's own bug reports this session validated against
# (SDE/CA Student catalog leakage, CFO/Financial Analyst wrong-domain nearest
# goal, SDE/fashion-designer same-domain suggestion).
from .bff_trajectory_catalog import (  # noqa: E402
    ProfileFields,
)
from .role_domain import (  # noqa: E402
    DomainRef,
    DomainVerdict,
    compare_domains,
)
from ..schemas import TrajectorySearchItem  # noqa: E402

# Titles that look like more than one role glued together -- the exact shape
# the team called out: "SDE/Financial Analyst" style hybrids are never a
# valid single nearest goal.
#
# "&" and "+" require surrounding whitespace to count as a separator here --
# without that, this incorrectly split legitimate single-role titles that
# happen to contain a bare "&", like "FP&A Analyst", "R&D Engineer", or
# "AT&T Account Manager", treating them as two roles glued together and
# discarding a perfectly good web-search-found nearest goal (observed live:
# "Senior FP&A Analyst" was wrongly rejected as compound). A real compound
# separator like "Software Engineer & Product Manager" always has spaces
# around the "&", so this stays strict for the actual bug it targets.
_COMPOUND_TITLE_SPLIT_RE = re.compile(
    r"(?:\s*/\s*|\s*,\s*|\s+or\s+|\s+&\s+|\s+\+\s+)", re.IGNORECASE
)


@dataclass
class ReflexionResult:
    paths: List[Dict[str, Any]]
    reality_check: Dict[str, Any]
    passed: bool
    violations: List[str] = field(default_factory=list)
    retried: bool = False
    duration_ms: float = 0.0


def _is_compound_title(title: str) -> bool:
    parts = [p.strip() for p in _COMPOUND_TITLE_SPLIT_RE.split(title or "") if p.strip()]
    return len(parts) > 1


def _is_malformed_title(title: str) -> bool:
    """Catches an annotated/qualified string standing in for a real role
    title -- e.g. "Data Scientist (with sales-focused learning)". This is
    not "compound" in the multi-role sense _is_compound_title targets, but
    it's just as invalid a single nearest-goal title: a real role name never
    carries a parenthetical clause or a trailing "with <x>" qualifier.

    Added after a live loop repro: a web-search-derived candidate with this
    exact shape passed the (then-nonexistent) check here, got written into
    the Riser's target_role, and immediately failed its own next Reality
    Check, looping forever.
    """
    t = title or ""
    if "(" in t or ")" in t:
        return True
    if re.search(r"\bwith\b", t, re.IGNORECASE):
        return True
    return False


def _target_domain_ref(profile: ProfileFields) -> DomainRef:
    """The Riser's TARGET side of a domain comparison.

    Prefers the resolved taxonomy level (``TrackRecord.function``); the raw
    target role/industry text is the weaker signal behind it.
    """
    return DomainRef.of(
        profile.target_role or "",
        profile.industry or "",
        level_id=profile.resolved_target_level_id,
    )


def _title_domain_verdict(title: str, target: DomainRef) -> DomainVerdict:
    """Tier 1: mechanical, free, no network.

    This REPLACES ``_title_in_domain_groups``, whose ``if not groups: return
    True`` was the vacuous pass at the heart of the marketing incident: a
    target with no hardcoded keyword group produced an empty group set, which
    read as "no restriction", so every candidate passed AND the LLM tier below
    was never consulted. The answer here is now tri-state -- UNKNOWN means
    "cannot decide mechanically", which is a TRIGGER for inference, never a
    pass.
    """
    return compare_domains(DomainRef.of(title or ""), target)


def _is_seniority_variant_of(title: str, other: str) -> bool:
    """True when both titles are the same base role at any seniority.

    "Senior Data Scientist" and "Data Scientist" are the same domain by
    definition -- one is the other's next rung. ``compare_domains`` cannot see
    that: it returns UNKNOWN for the pair, which sends an obviously-fine
    candidate to the LLM judge, and on to tier 3's conservative drop whenever
    that judge is unavailable or errors. That is how the same-role reality
    check ended up showing "Realistic Nearest Step: N/A" for the very
    suggestion it had just computed.

    Deliberately narrow: this only answers SAME when the two titles reduce to
    an *identical* base after seniority stripping, so it cannot resurrect the
    vacuous pass the tri-state verdict was introduced to kill. UNKNOWN still
    means UNKNOWN for every genuinely undecidable pair.
    """
    from .taxonomy.title_normalizer import expand_acronyms, strip_seniority

    a_base, _ = strip_seniority(expand_acronyms(title or ""))
    b_base, _ = strip_seniority(expand_acronyms(other or ""))
    return bool(a_base) and a_base == b_base


async def enforce_single_target_domain_nearest_goal(
    reality_check: Dict[str, Any],
    profile: ProfileFields,
    *,
    allow_llm_domain_fallback: bool = False,
) -> Tuple[Dict[str, Any], List[str]]:
    """Fix rules 2 & 3 on ``realityCheck`` in place.

    Rule 2: exactly one nearest goal, never a compound/malformed title.
    Rule 3: that one nearest goal must be in the target's domain.

    The domain check (Rule 3) resolves in three tiers:

      1. **Taxonomy / mechanical** -- ``_title_domain_verdict``. Deterministic,
         free, no network. Decides whenever both sides can be classified, by
         ``TrackRecord.function`` first and the demoted keyword groups second.
      2. **LLM inference** -- ``_llm_domain_match``, consulted whenever tier 1
         returns DIFFERENT *or* UNKNOWN and ``allow_llm_domain_fallback`` is
         True (wired to ``settings.trajectory_reflexion_enabled``, which this
         deployment sets on). UNKNOWN reaching this tier is the fix for the
         marketing incident: the old code answered "no hardcoded group for
         this target" with a vacuous True and therefore never called the judge
         that was built for exactly that case.
      3. **Conservative default** -- only when tier 2 is unavailable. UNKNOWN
         is then treated as NOT the target domain and the candidate is dropped
         with a distinct ``..._domain_undetermined`` violation. It must never
         read as same-domain: a nearest goal is adoptable -- it gets written
         into the Riser's ``target_role`` -- and a wrong one previously caused
         an endless Reality Check loop, so an undecidable candidate is the one
         worth losing.
    """
    violations: List[str] = []
    rc = dict(reality_check or {})
    target_ref = _target_domain_ref(profile)

    async def _domain_ok(title: str) -> Tuple[bool, str]:
        """Returns (ok, tier-3 violation suffix)."""
        # Tier 0: a seniority variant of the stated target role is the target's
        # own domain, decidable without network or taxonomy coverage. Checked
        # ahead of tier 1 because `compare_domains` answers UNKNOWN for exactly
        # this pair, which then costs an LLM call in production and a dropped
        # candidate anywhere the judge is off or failing.
        if _is_seniority_variant_of(title, profile.target_role or ""):
            return True, ""
        verdict = _title_domain_verdict(title, target_ref)
        if verdict is DomainVerdict.SAME:
            return True, ""
        if allow_llm_domain_fallback:
            ok = await _llm_domain_match(
                title,
                profile.target_role,
                profile.industry,
                long_term_goal=profile.career_ambition or "",
            )
            return ok, ""
        if verdict is DomainVerdict.UNKNOWN:
            return False, "_domain_undetermined"
        return False, ""

    suggestions = list(rc.get("suggestedNearTermTargets") or [])
    nearest_title = str(rc.get("realisticNearestStep") or "").strip()

    if len(suggestions) > 1:
        violations.append(f"more_than_one_nearest_goal({len(suggestions)})")
        suggestions = suggestions[:1]

    kept: List[Dict[str, Any]] = []
    for s in suggestions:
        title = str((s or {}).get("title") or "").strip()
        if not title:
            continue
        if _is_compound_title(title):
            violations.append(f"compound_nearest_goal_title({title!r})")
            continue
        if _is_malformed_title(title):
            violations.append(f"malformed_nearest_goal_title({title!r})")
            continue
        ok, undetermined = await _domain_ok(title)
        if not ok:
            violations.append(
                f"nearest_goal{undetermined or '_wrong_domain'}({title!r})"
            )
            continue
        kept.append(s)
        break  # rule 2: at most one, ever
    rc["suggestedNearTermTargets"] = kept

    if nearest_title:
        if _is_compound_title(nearest_title):
            violations.append(f"compound_realistic_nearest_step({nearest_title!r})")
            nearest_title = kept[0]["title"] if kept else ""
        elif _is_malformed_title(nearest_title):
            violations.append(f"malformed_realistic_nearest_step({nearest_title!r})")
            nearest_title = kept[0]["title"] if kept else ""
        else:
            ok, undetermined = await _domain_ok(nearest_title)
            if not ok:
                violations.append(
                    f"realistic_nearest_step{undetermined or '_wrong_domain'}"
                    f"({nearest_title!r})"
                )
                nearest_title = kept[0]["title"] if kept else ""
    rc["realisticNearestStep"] = nearest_title

    return rc, violations


async def enforce_similar_options_related_to_target(
    paths: List[Dict[str, Any]],
    profile: ProfileFields,
    *,
    allow_llm_verification: bool = False,
) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Drop any non-best "similar path" card that isn't actually related to
    the stated target role.

    When ``allow_llm_verification`` is True (wired to
    ``settings.trajectory_reflexion_enabled``), every candidate card is
    independently judged against the target role by the LLM (the same
    ``_llm_domain_match`` judge used for the nearest-goal rule), rather than
    looked up against the hardcoded ``_DOMAIN_GROUPS`` keyword lists. Those
    lists only cover a handful of fields (fashion, healthcare, finance,
    software, product, sales) -- for any target role outside them, the
    mechanical check's target-group set comes back empty, which
    ``_title_in_domain_groups`` treats as "no restriction" and passes
    everything through unfiltered.

    Confirmed live: an "SDE -> Neuro Scientist" aspiration, downgraded to
    "Lab Technician" via "Nearer Goal, Faster", filled the "Trajectory
    Matches" page with DevOps/SDE catalog cards -- life sciences has no
    domain group, so upstream's ``filter_catalog_by_stated_domain`` fell back
    to matching on the Riser's pooled current+target tokens (still
    containing "software"/"engineer" from the current role) and let them
    all through. Rather than adding yet another hardcoded field to the
    keyword lists (which will always be missing the next one), each
    candidate is now actually verified against the target role by the judge
    -- this generalizes to any field without needing its own entry.

    Falls back to the mechanical ``_DOMAIN_GROUPS`` check when reflexion is
    disabled (no LLM call available), so this rule still does something with
    the feature off, just with the older, narrower coverage.

    All candidates are judged in ONE batched LLM call (``_llm_batch_domain_match``)
    rather than N independent per-card calls fired concurrently. Confirmed
    live: firing one ``_llm_domain_match`` call per card via ``asyncio.gather``
    let 2 of 3 off-target "SDE to DevOps Engineer" cards survive alongside a
    correctly-dropped 3rd, off an otherwise-identical target ("Lab
    Technician") -- independent concurrent calls don't share a standard, and
    each one fails open on its own transient error, so a batch of N calls has
    up to N independent chances to silently keep an off-target card. A single
    batched call judges every candidate against the same target with the same
    context in one pass, and gets its own bounded retry before falling open.
    """
    violations: List[str] = []
    if not paths:
        return paths, violations

    candidates = [
        (idx, card)
        for idx, card in enumerate(paths)
        if not card.get("isBestMatch") and card.get("source") != "ai"
    ]
    if not candidates:
        return paths, violations

    drop_indexes: set[int] = set()

    if allow_llm_verification:
        titled = [(idx, card, str(card.get("pathName") or "")) for idx, card in candidates]
        judged = [(idx, title) for idx, _card, title in titled if title]
        if judged:
            verdicts = await _llm_batch_domain_match(
                [title for _idx, title in judged],
                profile.target_role,
                profile.industry,
                long_term_goal=profile.career_ambition or "",
            )
            for (idx, title), ok in zip(judged, verdicts):
                if not ok:
                    drop_indexes.add(idx)
                    violations.append(f"unrelated_similar_option({title!r})")
    else:
        # Tier 3 (no LLM available). Tri-state, per card:
        #   DIFFERENT -> drop, as before.
        #   UNKNOWN   -> KEEP, but record a violation so the undecided call is
        #                visible in ``reflexion.evaluated``. Deliberately less
        #                aggressive than the nearest-goal rule above: these are
        #                read-only secondary cards, not an adoptable target, so
        #                the blast radius of keeping a wrong one is a bad
        #                suggestion rather than a corrupted profile -- whereas
        #                dropping every undecidable card would leave the Riser
        #                with only the headline path. It is still not a
        #                *silent* pass, which is what the old
        #                ``if target_groups:`` guard did.
        target_ref = _target_domain_ref(profile)
        for idx, card in candidates:
            title = str(card.get("pathName") or "")
            if not title:
                continue
            verdict = _title_domain_verdict(title, target_ref)
            if verdict is DomainVerdict.DIFFERENT:
                drop_indexes.add(idx)
                violations.append(f"unrelated_similar_option({title!r})")
            elif verdict is DomainVerdict.UNKNOWN:
                violations.append(f"similar_option_domain_undetermined({title!r})")

    kept = [card for idx, card in enumerate(paths) if idx not in drop_indexes]
    for index, card in enumerate(kept):
        card["isBestMatch"] = index == 0
    return kept, violations


_DOMAIN_MATCH_SYSTEM = """You judge whether a candidate job title belongs to the same professional
field/domain as a target job title. Return ONLY JSON:
{"same_domain": true|false, "reason": "one short sentence"}
Two titles are the same domain if a person in the candidate role works in the same industry or
functional area as someone in the target role (e.g. "Sales Representative" and "Sales Manager" are
the same domain; "Fashion Designer" and "Sales Manager" are not). An entry-level or junior version
of the target's field still counts as the same domain. When a longer-term career aspiration is
given alongside the target role, the target role may be a short-term/intermediate step adopted
specifically on the way to that aspiration -- judge the candidate against the FIELD implied by
BOTH together, not the target title in isolation. This matters most for a generic-sounding target
title (e.g. "Research Assistant", "Coordinator", "Analyst") that reads as a different, unrelated
field on its own but is actually anchored to the aspiration's field (e.g. a "Research Assistant"
adopted toward "Marine Biologist" is a life-sciences role, not a generic/CS research role -- a
"Machine Learning Engineer" candidate would NOT be the same domain there)."""


async def _llm_domain_match(
    title: str, target_role: str, industry: str, *, long_term_goal: str = ""
) -> bool:
    """LLM fallback for the target-domain check (Rule 3).

    The hardcoded ``_DOMAIN_GROUPS`` keyword lists in ``bff_trajectory_catalog.py``
    only cover a handful of fields and only match specific keywords -- a
    target role/industry combination that isn't in any group, or a candidate
    title that describes the same field in different words, silently fails
    the mechanical check (this is what produced the "No nearer-term
    suggestion available" regression after the sales-domain-group fix: the
    mechanical check is a fast allowlist, not a general domain classifier).
    This is called ONLY when the mechanical check already failed, so it adds
    latency/cost only on the rare candidate the fast path can't classify.
    Gets one bounded retry on a failed/malformed response before falling
    open (treats as same-domain) -- a single transient error should not be
    the reason a valid nearer-goal is dropped, but neither should it be
    trusted on the very first hiccup without at least one more attempt.

    ``long_term_goal`` (wired to ``profile.career_ambition``) gives the judge
    the original aspiration a "Nearer Goal, Faster" target_role was adopted
    from, when the backend has recorded one -- see the matching note on
    ``resolveRealityCheck``'s ``nearer_goal`` branch in
    ``trajectory.service.ts``. Without it, a generic-sounding adopted target
    (e.g. "Research Assistant") is ambiguous on its own.
    """
    chat = get_chat_provider()
    user = (
        f"Candidate title: {title}\n"
        f"Target role: {target_role}\n"
        f"Industry: {industry or 'unspecified'}"
        + (
            f"\nLonger-term career aspiration this target role was adopted toward: {long_term_goal}"
            if long_term_goal
            else ""
        )
    )
    for attempt in range(2):
        try:
            text = await chat.complete(
                [
                    {"role": "system", "content": _DOMAIN_MATCH_SYSTEM},
                    {"role": "user", "content": user},
                ],
                temperature=0.0,
                # Plain single-candidate true/false classification -- no
                # multi-step reasoning needed, so run it at low reasoning
                # depth for latency (see vertex_gemini.py's thinking_level).
                thinking_level="low",
                # The whole answer is a tiny JSON object; cap it so nothing
                # pads the response with extra tokens.
                max_output_tokens=200,
            )
            raw = extract_json_object(text)
            return bool(raw.get("same_domain", True))
        except Exception as exc:
            emit_json(
                log, logging.WARNING, "reflexion.domain_judge_failed", attempt=attempt, error=str(exc)
            )
    # Fail CLOSED (not same-domain) after exhausting the retry, not open.
    # This used to fail open ("assume same domain") on the theory that a
    # transient judge error shouldn't be the reason a valid candidate is
    # dropped -- reasonable when the catalog backing this check is small and
    # curated. It stops being reasonable against a large, uncurated remote
    # catalog full of loosely-tagged or LLM-generated rows: there, an
    # unverifiable candidate is exactly the kind of thing this check exists
    # to catch, not wave through. Every caller of this function already
    # treats "not same domain" as "drop this one candidate, not the whole
    # request" (a nearest-goal fallback, one similar-option card, one
    # web-search candidate), so failing closed here never blocks the Riser's
    # actual generation -- it just means a genuinely uncertain candidate goes
    # unshown instead of shown-but-possibly-wrong.
    #
    # ai-hotfix independently reached the opposite policy here (fail OPEN,
    # "assume same domain") -- kept only its audit-logging idea (an explicit
    # flag distinguishing "judge said same-domain" from "judge unavailable"),
    # not its fail-open behavior. This is a real product-behavior fork
    # between the two branches, not a mechanical merge -- flagged for
    # manager sign-off before this reaches prod, not decided unilaterally.
    emit_json(
        log,
        logging.WARNING,
        "reflexion.domain_judge_unavailable",
        fail_open=False,
        title=title,
        target_role=target_role,
    )
    return False


_SIMILAR_OPTIONS_BATCH_JUDGE_SYSTEM = """You judge, for a list of candidate career-path titles,
whether EACH ONE is genuinely in the same professional field/domain as a stated target role. Judge
every candidate independently but with the same standard. Return ONLY JSON:
{"related": [true|false, true|false, ...]}
The array must have exactly one entry per candidate, in the same order they were given. A
candidate is related if someone in that role works in the same industry or functional area as
someone in the target role (e.g. "Sales Representative" and "Sales Manager" are related;
"Fashion Designer" and "Sales Manager" are not). An entry-level or junior version of the target's
field still counts as related. When a longer-term career aspiration is given alongside the target
role, the target role may be a short-term/intermediate step adopted specifically on the way to
that aspiration -- judge every candidate against the FIELD implied by BOTH together, not the
target title in isolation. This matters most for a generic-sounding target title (e.g. "Research
Assistant", "Coordinator", "Analyst") that reads as a different, unrelated field on its own but is
actually anchored to the aspiration's field (e.g. a "Research Assistant" adopted toward "Marine
Biologist" is a life-sciences role, not a generic/CS research role -- a "Machine Learning Engineer"
candidate would NOT be related there)."""


async def _llm_batch_domain_match(
    titles: List[str], target_role: str, industry: str, *, long_term_goal: str = ""
) -> List[bool]:
    """Judge every "similar path" candidate title against the target role in
    ONE LLM call, with a bounded retry on a failed/malformed response before
    falling open.

    Deliberately a single batched call rather than N independent per-card
    calls -- see ``enforce_similar_options_related_to_target``'s docstring
    for the live repro this replaced (N concurrent calls let some off-target
    cards silently survive via fail-open on transient errors, inconsistently
    with sibling cards that happened to succeed).

    ``long_term_goal`` (wired to ``profile.career_ambition``) is the same
    signal ``_llm_domain_match`` takes -- see its docstring. Confirmed live:
    without it, "SDE -> Marine Biologist" downgraded to "Research Assistant"
    still let an "SDE to Machine Learning Engineer" catalog card through as
    "similar", because "Research Assistant" alone reads as a plausible
    CS/ML role.
    """
    if not titles:
        return []
    chat = get_chat_provider()
    numbered = "\n".join(f"{i + 1}. {t}" for i, t in enumerate(titles))
    user = (
        f"Target role: {target_role}\n"
        f"Industry: {industry or 'unspecified'}"
        + (
            f"\nLonger-term career aspiration this target role was adopted toward: {long_term_goal}"
            if long_term_goal
            else ""
        )
        + f"\n\nCandidate titles:\n{numbered}"
    )
    for attempt in range(2):
        try:
            text = await chat.complete(
                [
                    {"role": "system", "content": _SIMILAR_OPTIONS_BATCH_JUDGE_SYSTEM},
                    {"role": "user", "content": user},
                ],
                temperature=0.0,
                # Batched true/false classification per candidate title --
                # same reasoning as the single-candidate judge above.
                thinking_level="low",
                # Scales with the number of candidates being judged in this
                # one call (still just a short JSON bool array), with a
                # floor so a small batch isn't cut off mid-response.
                max_output_tokens=max(200, 40 * len(titles)),
            )
            raw = extract_json_object(text)
            results = raw.get("related")
            if isinstance(results, list) and len(results) == len(titles):
                return [bool(r) for r in results]
            emit_json(
                log,
                logging.WARNING,
                "reflexion.similar_options_judge_bad_shape",
                attempt=attempt,
                expected=len(titles),
                got=(len(results) if isinstance(results, list) else type(results).__name__),
            )
        except Exception as exc:
            emit_json(
                log,
                logging.WARNING,
                "reflexion.similar_options_judge_failed",
                attempt=attempt,
                error=str(exc),
            )
    # Fail CLOSED (drop every unverified candidate), not open. Previously
    # failed open on the reasoning that an unavailable judge shouldn't be the
    # reason every similar-option card disappears -- but against a large,
    # uncurated remote catalog, an unverified "similar path" card is exactly
    # the failure mode this rule exists to prevent: showing the Riser
    # something that LOOKS related by retrieval score alone but was never
    # actually confirmed to be. Dropping the unverified candidates here still
    # leaves the headline/requested card (never touched by this function)
    # fully intact, so the Riser is never left with nothing -- just fewer,
    # more trustworthy "similar" options on a bad day for the judge.
    #
    # See the fail-open/fail-closed note on the single-candidate domain judge
    # above -- same cross-branch policy fork, same resolution (kept the
    # audit-logging idea, not the fail-open behavior), same manager sign-off
    # flag applies here too.
    emit_json(
        log,
        logging.WARNING,
        "reflexion.similar_options_judge_unavailable",
        fail_open=False,
        candidate_count=len(titles),
        target_role=target_role,
    )
    return [False] * len(titles)


def _titles_effectively_equal(a: str, b: str) -> bool:
    """Loose equality guard so a web-found "nearer goal" can't just echo the
    current or target role back (see the identical guard/rationale in
    ``aspiration_realism.py``)."""
    norm = lambda s: re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
    return len(shorter) >= 6 and shorter in longer


_NEARER_GOAL_SEARCH_SYSTEM = """You find ONE concrete, realistic nearer-term role a person could
reach on the way to their stated long-term target role, grounded ONLY in the provided web search
snippets about typical career paths, promotion ladders, and entry points into a field. Return ONLY
JSON:
{"title": "string, or empty if no clear intermediate step is supported by the snippets",
 "timeline_label": "short label like '1-2 years'",
 "rationale": "one short sentence citing what the snippets say"}
Rules:
- The title must be a single concrete role title -- never a compound/hybrid (no "/", "or", "&").
- It must be a genuine intermediate step: not the same as the current role, and not the same as
  the long-term target role.
- It must belong to the same professional domain/field as the long-term TARGET role (not the
  person's current field, unless they're staying in that field).
- If the person is changing fields entirely (their current role and the target role are in
  different professions, e.g. "fashion designer" -> "sales manager"), do NOT require the
  intermediate step to be reachable by promotion from their current role -- there usually is no
  such ladder. Instead, pick an ENTRY-LEVEL or JUNIOR role within the TARGET's own field (e.g. a
  "Sales Representative" or "Sales Associate" role on the way to "Sales Manager"). That is a
  completely valid and expected answer for a career changer.
- If the snippets don't clearly support ANY specific intermediate title (not even an entry-level
  one in the target field), return an empty title -- never invent one."""


async def _search_and_extract_nearer_goal(
    profile: "ProfileFields",
) -> Dict[str, Any] | None:
    """Web-search fallback for Rule 2/3's "nearest goal" when taxonomy and
    catalog data have nothing to offer (e.g. an executive/unmodeled target
    role with no earlier rungs in our own data, like the CFO case that
    prompted this).

    Runs only when reflexion is enabled and only when the mechanical
    taxonomy/catalog path has already come back empty -- this is a gap
    filler, not a replacement for the grounded data. The result is treated
    as a draft: it still has to pass the same target-domain check (Rule 3)
    as every other nearest-goal candidate before being surfaced, so a
    hallucinated or off-domain suggestion gets silently dropped rather than
    shown to the Riser.
    """
    provider = get_reflexion_search_provider()
    if provider is None:
        return None
    current = (profile.current_role or "").strip()
    target = (profile.target_role or "").strip()
    if not current or not target:
        return None

    queries = [
        f"career path from {current} to {target}",
        f"typical promotion steps to become {target}",
        # Career-changer case: "career path from fashion designer to sales
        # manager" often returns nothing at all, because there is no
        # promotion ladder connecting two unrelated fields. This query is
        # domain-general -- it finds an entry point INTO the target's field
        # regardless of the person's current role -- so the search doesn't
        # come back empty just because the transition is a field change
        # rather than a promotion.
        f"entry level jobs to start a career in {target} field",
    ]

    async def _search_one(q: str):
        try:
            return await provider.search(q, max_results=4)
        except Exception as exc:
            emit_json(
                log, logging.WARNING, "reflexion.nearer_goal_search_failed", query=q[:80], error=str(exc)
            )
            return []

    batches = await asyncio.gather(*[_search_one(q) for q in queries])
    results = [r for batch in batches for r in batch]
    if not results:
        emit_json(
            log,
            logging.INFO,
            "reflexion.nearer_goal_web_no_results",
            query_count=len(queries),
            current_role=current,
            target_role=target,
        )
        return None
    seen: set[str] = set()
    deduped = []
    for r in results:
        if r.url and r.url in seen:
            continue
        if r.url:
            seen.add(r.url)
        deduped.append(r)
    snippets = format_snippets_for_llm(deduped[:8])

    chat = get_chat_provider()
    user = (
        f"Current role: {current}\n"
        f"Long-term target role: {target}\n"
        f"Industry: {profile.industry or 'unspecified'}\n\n"
        f"Search snippets about typical career paths:\n{snippets}"
    )
    try:
        text = await chat.complete(
            [
                {"role": "system", "content": _NEARER_GOAL_SEARCH_SYSTEM},
                {"role": "user", "content": user},
            ],
            temperature=0.1,
        )
        raw = extract_json_object(text)
    except Exception as exc:
        emit_json(log, logging.WARNING, "reflexion.nearer_goal_extract_failed", error=str(exc))
        return None

    title = str(raw.get("title") or "").strip()
    if not title:
        emit_json(
            log,
            logging.INFO,
            "reflexion.nearer_goal_web_empty_title",
            reason="llm_returned_no_title",
            result_count=len(deduped),
        )
        return None
    if _is_compound_title(title):
        emit_json(log, logging.INFO, "reflexion.nearer_goal_web_rejected_compound", title=title)
        return None
    if _is_malformed_title(title):
        emit_json(log, logging.INFO, "reflexion.nearer_goal_web_rejected_malformed", title=title)
        return None
    if _titles_effectively_equal(title, target) or _titles_effectively_equal(title, current):
        emit_json(
            log,
            logging.INFO,
            "reflexion.nearer_goal_web_rejected_no_op",
            title=title,
            reason="matches_current_or_target",
        )
        return None

    # Reflexion's own verification pass (Rule 3): a web-found candidate is
    # only ever surfaced if it independently checks out against the TARGET's
    # domain -- the LLM extraction above is not trusted on its own. Try the
    # fast mechanical check first; only fall back to an LLM judgement call if
    # that fails, since the hardcoded domain-group keyword lists don't cover
    # every field/wording (see ``_llm_domain_match``).
    verdict = _title_domain_verdict(title, _target_domain_ref(profile))
    domain_ok = verdict is DomainVerdict.SAME
    if not domain_ok:
        # DIFFERENT *and* UNKNOWN both defer to the inference tier here -- the
        # old code passed UNKNOWN straight through (empty group set == "no
        # restriction"), which is how a malformed web-search candidate got
        # adopted as the Riser's new target.
        domain_ok = await _llm_domain_match(
            title, target, profile.industry, long_term_goal=profile.career_ambition or ""
        )
    if not domain_ok:
        emit_json(
            log,
            logging.INFO,
            "reflexion.nearer_goal_web_rejected_domain",
            title=title,
            target_role=target,
        )
        return None

    timeline_label = str(raw.get("timeline_label") or "").strip() or "1-2 years"
    return {
        "title": title,
        "timelineLabel": timeline_label,
        "catalogTrajectoryId": None,
        "rationale": str(
            raw.get("rationale") or "Web-grounded nearer-term step toward your target role."
        ),
    }


#: Confirmed live: a single search+extract+verify pass can come back empty
#: (no results for that phrasing, the LLM extraction returning no title, or
#: the candidate failing the compound/malformed/domain checks) even when a
#: valid nearer-term step genuinely exists -- the Riser should never see
#: "No nearer-term suggestion available" just because one attempt didn't
#: land. Retrying re-runs the whole pipeline (fresh searches, fresh LLM
#: extraction at temperature=0.1, so it isn't just repeating the identical
#: failed attempt) up to this many times before actually giving up.
_NEARER_GOAL_WEB_SEARCH_MAX_ATTEMPTS = 3


async def fill_nearer_goal_via_web_search_if_missing(
    reality_check: Dict[str, Any],
    profile: "ProfileFields",
) -> Tuple[Dict[str, Any], List[str]]:
    """When taxonomy/catalog produced no nearest-goal suggestion at all,
    search the web for one and verify it against the target domain (Rule 3)
    before surfacing it. No-op if a suggestion already exists.
    """
    violations: List[str] = []
    if reality_check.get("suggestedNearTermTargets"):
        return reality_check, violations

    rc = dict(reality_check)
    candidate = None
    for attempt in range(_NEARER_GOAL_WEB_SEARCH_MAX_ATTEMPTS):
        try:
            candidate = await _search_and_extract_nearer_goal(profile)
        except Exception as exc:
            emit_json(
                log,
                logging.WARNING,
                "reflexion.nearer_goal_web_failed",
                attempt=attempt,
                error=str(exc),
            )
            candidate = None
        if candidate is not None:
            break
        emit_json(
            log,
            logging.INFO,
            "reflexion.nearer_goal_web_empty_retrying",
            attempt=attempt,
            attempts_left=_NEARER_GOAL_WEB_SEARCH_MAX_ATTEMPTS - attempt - 1,
            target_role=profile.target_role,
        )

    if candidate is None:
        violations.append("no_nearer_goal_found_in_taxonomy_catalog_or_web")
        return rc, violations

    rc["suggestedNearTermTargets"] = [candidate]
    rc["realisticNearestStep"] = candidate["title"]
    # No duration claim in the caption -- see the matching note in
    # aspiration_realism.py. `candidate["timelineLabel"]` is still kept on
    # the suggestion object itself (used internally if this goal gets
    # adopted), just not asserted as a specific time in the copy shown here.
    rc["realisticNearestStepCaption"] = "a more attainable next step from your current level"
    emit_json(
        log,
        logging.INFO,
        "reflexion.nearer_goal_filled_from_web",
        title=candidate["title"],
        target_role=profile.target_role,
    )
    return rc, violations


def _resolved_target_titles(profile: ProfileFields) -> Tuple[str, List[str]]:
    """(canonical title, alias alternates) for the Riser's target.

    Falls back to ``("", [])`` when the target did not resolve, in which case
    callers keep using the raw user string.
    """
    from .taxonomy.loader import aliases_for_level, get_level_by_id, lookup_level

    level = None
    try:
        level = get_level_by_id(profile.resolved_target_level_id) or lookup_level(
            (profile.target_role or "").strip()
        )
    except Exception:  # pragma: no cover - taxonomy unavailable
        level = None
    if level is None:
        return "", []
    aliases = [a for a in aliases_for_level(level) if a and a != level.canonical_title]
    return level.canonical_title, aliases


async def _gather_target_role_grounding(
    target_role: str,
    industry: str,
    *,
    canonical_title: str = "",
    aliases: Sequence[str] = (),
) -> str:
    """Run 2-4 searches concurrently and return formatted snippets, or ''.

    Routed through ``grounding_cache`` so that realism and this module do not
    each pay for the same queries -- they call this with the same canonical
    title on the same request.

    Searches the RESOLVED canonical title when the target resolved in the
    taxonomy, with the level's aliases as alternates, and only falls back to
    the user's raw string when it did not. The raw string is whatever the
    Riser typed ("mktg mgr", "Marketing Mgr (growth)"), which is a poor search
    key and pulls back snippets about the wrong role -- the same snippets the
    judge below then treats as ground truth.

    Mirrors ``grounding/salary_facts.py``'s ``gather_grounded_salary_facts``
    parallel-search pattern.
    """

    async def _fetch() -> str:
        return await _gather_target_role_grounding_uncached(
            target_role,
            industry,
            canonical_title=canonical_title,
            aliases=aliases,
        )

    return await cached_role_grounding(
        (canonical_title or "").strip() or target_role,
        industry,
        fetch=_fetch,
    )


async def _gather_target_role_grounding_uncached(
    target_role: str,
    industry: str,
    *,
    canonical_title: str = "",
    aliases: Sequence[str] = (),
) -> str:
    provider = get_reflexion_search_provider()
    if provider is None:
        return ""

    primary = (canonical_title or "").strip() or target_role
    queries = [
        f"{primary} job responsibilities",
        f"{primary} career path",
    ]
    if industry:
        queries.append(f"{primary} {industry} role")
    alt = next((a for a in aliases if a and a.strip() and a.strip() != primary), "")
    if alt:
        queries.append(f"{alt} job responsibilities")

    async def _search_one(q: str):
        try:
            return await provider.search(q, max_results=3)
        except Exception as exc:
            emit_json(log, logging.WARNING, "reflexion.search_failed", query=q[:80], error=str(exc))
            return []

    batches = await asyncio.gather(*[_search_one(q) for q in queries])
    results = [r for batch in batches for r in batch]
    if not results:
        return ""
    seen: set[str] = set()
    deduped = []
    for r in results:
        if r.url and r.url in seen:
            continue
        if r.url:
            seen.add(r.url)
        deduped.append(r)
    return format_snippets_for_llm(deduped[:8])


_JUDGE_SYSTEM = """You judge whether a proposed career trajectory is genuinely the transition THIS
person asked for. You are given where the Riser is now (their current role), where they want to go
(the target role), and the proposed path's OWN start and end roles. Return ONLY JSON:
{"related": true|false, "reason": "one short sentence"}
Judge BOTH ends:
- The path's END must be the target role itself, a direct stepping-stone to it, or the same
  professional domain/function as it.
- The path's START must be where the Riser actually is: the same role as their current role, a
  close equivalent of it, or at least the same professional domain/function. A path that begins
  from an unrelated role is NOT this person's transition even when it ends in the right place --
  e.g. for a Marketing Analyst aiming at Marketing Manager, a path starting from a finance or an
  engineering role is unrelated, because its whole route is someone else's.
Answer false if EITHER end fails, or if the path is actually about a different, unrelated role or
domain that happens to share superficial words."""


async def _judge_target_relatedness(
    *,
    current_role: str,
    target_role: str,
    industry: str,
    path_start_title: str,
    path_target_title: str,
    grounding: str,
) -> Tuple[bool, str]:
    """Judge the catalog ROW, never the rendered card.

    ``path_start_title`` / ``path_target_title`` are the underlying
    ``TrajectorySearchItem``'s own fields. They deliberately replace the card's
    ``pathName`` / ``whyThisPath``: ``pathName`` is a rewritten display string
    and ``whyThisPath`` is the source row's subtitle, and that pair is exactly
    why this judge passed the incident row -- it saw a marketing-shaped title
    next to a finance-shaped summary and had no way to tell which one described
    the actual transition. Presentation fields must never be load-bearing for
    correctness.

    ``current_role`` is new too: without it the judge was structurally blind to
    a wrong START, and could only ask "is this vaguely about the target".
    """
    chat = get_chat_provider()
    user = (
        f"Riser's current role: {current_role or 'unspecified'}\n"
        f"Riser's target role: {target_role}\n"
        f"Industry: {industry or 'unspecified'}\n"
        f"Proposed path starts from role: {path_start_title or 'unspecified'}\n"
        f"Proposed path ends at role: {path_target_title or 'unspecified'}\n\n"
        + (f"Reference snippets about the target role:\n{grounding}\n" if grounding else "")
    )
    try:
        text = await chat.complete(
            [
                {"role": "system", "content": _JUDGE_SYSTEM},
                {"role": "user", "content": user},
            ],
            temperature=0.0,
            # Same-domain related/unrelated verdict on a single already-
            # composed path -- a classification, not a synthesis task.
            thinking_level="low",
            # bool + a one-sentence reason -- small, bounded output.
            max_output_tokens=250,
        )
        raw = extract_json_object(text)
        related = bool(raw.get("related", True))
        reason = str(raw.get("reason") or "")
        return related, reason
    except Exception as exc:
        # Fail CLOSED (treat as "not related"), not open. Previously assumed
        # related so an unavailable judge would never block path generation --
        # but this only ever triggers ONE bounded retry
        # (`settings.trajectory_reflexion_max_retries`, default 1), never a
        # hard failure, so the cost of failing closed here is at most one
        # extra generation attempt, not a blocked request. Against a large,
        # uncurated remote catalog, an unverified headline path is exactly
        # the case worth spending that one retry on rather than silently
        # trusting.
        #
        # Same cross-branch fail-open/fail-closed fork as the two judges
        # above -- kept develop's fail-closed behavior, kept ai-hotfix's
        # explicit audit flag. Same manager sign-off flag applies.
        emit_json(
            log,
            logging.WARNING,
            "reflexion.judge_failed",
            error=str(exc),
            fail_open=False,
            target_role=target_role,
            path_target_title=path_target_title,
        )
        return False, "judge_unavailable"


def _item_by_trajectory_id(
    catalog_items: Sequence["TrajectorySearchItem"] | None,
) -> Dict[str, "TrajectorySearchItem"]:
    return {str(it.trajectory_id): it for it in (catalog_items or []) if it is not None}


async def check_target_relatedness(
    paths: List[Dict[str, Any]],
    profile: ProfileFields,
    catalog_items: Sequence["TrajectorySearchItem"] | None = None,
) -> Tuple[bool, str]:
    """Rule 1: is the headline path actually THIS Riser's transition?

    Judges the underlying catalog ROW (``start_title`` / ``target_title``, plus
    level ids where available), not the rendered card. The cards carry
    ``catalogTrajectoryId``, which is what maps a card back to the row
    ``_build_path_cards_with_merged`` produced it from; ``catalog_items`` is
    that list, threaded down from ``generate_paths_payload_for_profile``.

    When the headline card has no matching row (e.g. a stub card, which never
    gets a ``catalogTrajectoryId``), the judge is skipped rather than fed the
    presentation fields -- an unjudgeable card must not be judged on the wrong
    evidence.

    Only runs when reflexion is enabled; costs one parallel search round plus
    one LLM judgement call.
    """
    if not paths:
        return True, ""
    best = next((c for c in paths if c.get("isBestMatch")), paths[0])
    by_id = _item_by_trajectory_id(catalog_items)
    item = by_id.get(str(best.get("catalogTrajectoryId") or ""))
    if item is None:
        emit_json(
            log,
            logging.INFO,
            "reflexion.relatedness_skipped",
            reason="no_catalog_row_for_headline_card",
            catalog_trajectory_id=best.get("catalogTrajectoryId"),
            candidate_row_count=len(by_id),
        )
        return True, "no_catalog_row"

    canonical, aliases = _resolved_target_titles(profile)
    grounding = await _gather_target_role_grounding(
        (profile.target_role or "").strip(),
        (profile.industry or "").strip(),
        canonical_title=canonical,
        aliases=aliases,
    )
    related, reason = await _judge_target_relatedness(
        current_role=profile.current_role,
        target_role=canonical or profile.target_role,
        industry=profile.industry,
        path_start_title=str(item.start_title or ""),
        path_target_title=str(item.target_title or ""),
        grounding=grounding,
    )
    emit_json(
        log,
        logging.INFO,
        "reflexion.relatedness_judged",
        related=related,
        reason=reason,
        judged_start_title=str(item.start_title or ""),
        judged_target_title=str(item.target_title or ""),
        judged_start_level_id=item.start_level_id,
        judged_target_level_id=item.target_level_id,
        judge_unavailable=(reason == "judge_unavailable"),
    )
    return related, reason


async def apply_reflexion(
    profile: ProfileFields,
    payload: Dict[str, Any],
    catalog_items: Sequence["TrajectorySearchItem"] | None = None,
) -> ReflexionResult:
    """Evaluate a generated {"paths": [...], "realityCheck": {...}} payload.

    Rules 2 & 3 are always mechanically enforced when the payload is passed
    through this function (cheap, deterministic, no gating needed). Rule 1's
    search+LLM check, and the retry-with-feedback loop, only run when
    ``settings.trajectory_reflexion_enabled`` is True.
    """
    t0 = time.perf_counter()
    paths = list(payload.get("paths") or [])
    reality_check = dict(payload.get("realityCheck") or {})
    all_violations: List[str] = []

    settings = get_settings()
    reality_check, rc_violations = await enforce_single_target_domain_nearest_goal(
        reality_check, profile, allow_llm_domain_fallback=settings.trajectory_reflexion_enabled
    )
    paths, path_violations = await enforce_similar_options_related_to_target(
        paths, profile, allow_llm_verification=settings.trajectory_reflexion_enabled
    )
    all_violations.extend(rc_violations)
    all_violations.extend(path_violations)

    retried = False
    if settings.trajectory_reflexion_enabled:
        reality_check, web_fill_violations = await fill_nearer_goal_via_web_search_if_missing(
            reality_check, profile
        )
        all_violations.extend(web_fill_violations)

        related, reason = await check_target_relatedness(paths, profile, catalog_items)
        if not related:
            all_violations.append(f"headline_path_not_target_related({reason})")
            if settings.trajectory_reflexion_max_retries > 0:
                retried = True
                paths, reality_check, catalog_items = await _retry_generation_with_feedback(
                    profile, reason=reason
                )
                # Re-check the mechanical rules on the freshly regenerated
                # draft too -- a retry can reintroduce them.
                reality_check, rc_violations2 = await enforce_single_target_domain_nearest_goal(
                    reality_check, profile, allow_llm_domain_fallback=True
                )
                paths, path_violations2 = await enforce_similar_options_related_to_target(
                    paths, profile, allow_llm_verification=True
                )
                all_violations.extend(rc_violations2)
                all_violations.extend(path_violations2)
                related_after, reason_after = await check_target_relatedness(
                    paths, profile, catalog_items
                )
                if not related_after:
                    all_violations.append(f"headline_path_still_not_target_related({reason_after})")

    # Final guarantee, independent of which branch above produced the blank
    # state (the compound/malformed/wrong-domain fallbacks in
    # ``enforce_single_target_domain_nearest_goal``, or a web search that
    # found nothing after ``_NEARER_GOAL_WEB_SEARCH_MAX_ATTEMPTS`` retries in
    # ``fill_nearer_goal_via_web_search_if_missing``): the Riser must never
    # see a blank "Realistic Nearest Step". Checked here, after every pass
    # (including the second reflexion pass on a retried headline path) has
    # had its chance to fill in a real suggestion, so this can't be
    # overwritten by a later step. "N/A" is deliberately in
    # ``PLACEHOLDER_NEAREST`` on the frontend (reality-check-targets.ts) so
    # ``nearerGoalSuggestion()`` treats it as "no suggestion" rather than a
    # literal role title -- otherwise the "Nearer Goal, Faster" option would
    # incorrectly re-enable with title "N/A".
    if not reality_check.get("realisticNearestStep") and not reality_check.get(
        "suggestedNearTermTargets"
    ):
        reality_check["realisticNearestStep"] = "N/A"
        reality_check["realisticNearestStepCaption"] = (
            "We couldn't find a realistic nearer-term step for this goal after multiple attempts."
        )
        if "no_nearer_goal_found_in_taxonomy_catalog_or_web" not in all_violations:
            all_violations.append("no_nearer_goal_found_after_reflexion")

    result = ReflexionResult(
        paths=paths,
        reality_check=reality_check,
        passed=not all_violations,
        violations=all_violations,
        retried=retried,
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
    emit_json(
        log,
        logging.INFO,
        "reflexion.evaluated",
        passed=result.passed,
        violation_count=len(all_violations),
        # Full violation list, not just the count -- this is the line meant
        # to double as the audit trail for "what did reflexion actually
        # catch/fix on this request", not just a pass/fail flag.
        violations=all_violations,
        retried=retried,
        duration_ms=result.duration_ms,
    )
    return result


async def _retry_generation_with_feedback(
    profile: ProfileFields,
    *,
    reason: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any], List["TrajectorySearchItem"]]:
    """One bounded retry of the Actor (path generation) with reflexion feedback.

    Regenerates only the AI "requested" headline card (force_regenerate=True,
    so the fingerprint-reuse cache in ``trajectory_catalog_fallback.py``
    doesn't just hand back the exact rejected draft) with the evaluator's
    feedback appended to the query, then rebuilds the full card list around
    it. Falls back to the original payload on any failure -- a failed retry
    must never be worse than no retry.
    """
    from .aspiration_realism_llm import decide_aspiration_realism
    from .bff_trajectory_catalog import (
        _build_path_cards_with_merged,
        _try_llm_catalog_fallback,
        collect_near_miss_titles,
        compose_requested_and_catalog_cards,
        retrieve_merged_paths_with_context,
    )

    # The context variant, not the items-only back-compat wrapper: it also
    # carries the titles the movement filter rejected, which are the prompt's
    # "don't just rebuild these" hints. A reflexion retry runs precisely when
    # the first draft was off-target, and `merged` is usually empty there
    # (the filter emptied), so without these the retry regenerates blind.
    rejected_titles: List[str] = []
    try:
        retrieved = await retrieve_merged_paths_with_context(profile)
        merged = retrieved.items
        rejected_titles = retrieved.near_miss_titles
    except Exception:
        merged = []

    feedback = (
        "Reflexion feedback from a prior attempt: the previously generated headline "
        f"trajectory was judged NOT clearly related to the target role ({reason}). "
        f"Regenerate a trajectory that is unambiguously about becoming a "
        f"{profile.target_role or 'the stated target role'}, staying strictly within that "
        "role's real-world domain and responsibilities."
    )
    requested = await _try_llm_catalog_fallback(
        profile,
        # Same precedence as _build_path_cards_with_merged.
        near_miss_titles=collect_near_miss_titles(merged) or rejected_titles[:3],
        gate_reason="reflexion_retry",
        force_regenerate=True,
        extra_query_context=feedback,
    )
    if not requested:
        # Retry failed to produce anything usable -- fall back to a fresh
        # full build rather than surfacing an empty result.
        paths, merged_items = await _build_path_cards_with_merged(profile)
        reality_check = await decide_aspiration_realism(profile, catalog_items=merged_items)
        return paths, reality_check, merged_items

    paths = compose_requested_and_catalog_cards(profile, requested=requested, catalog=merged)
    catalog_items = [item for item, _ in merged]
    reality_check = await decide_aspiration_realism(profile, catalog_items=catalog_items)
    # The regenerated "requested" rows are included so the post-retry
    # relatedness re-check can still judge the ROW behind the new headline
    # card, not its rendered title.
    return paths, reality_check, [item for item, _ in requested] + catalog_items
