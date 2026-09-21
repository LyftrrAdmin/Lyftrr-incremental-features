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
from typing import Any, Dict, List, Tuple

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..search.factory import get_reflexion_search_provider
from ..search.format import format_snippets_for_llm
from .json_extract import extract_json_object

log = logging.getLogger("app.trajectory_reflexion")

# Reused rather than re-implemented -- these already encode the domain-group
# classification the team's own bug reports this session validated against
# (SDE/CA Student catalog leakage, CFO/Financial Analyst wrong-domain nearest
# goal, SDE/fashion-designer same-domain suggestion).
from .bff_trajectory_catalog import (  # noqa: E402
    ProfileFields,
    _domain_group_indexes,
    _tokenize_role_text,
)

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


def _target_domain_groups(profile: ProfileFields) -> set[int]:
    return _domain_group_indexes(_tokenize_role_text(profile.target_role, profile.industry))


def _title_in_domain_groups(title: str, groups: set[int]) -> bool:
    if not groups:
        return True
    return bool(_domain_group_indexes(_tokenize_role_text(title)) & groups)


async def enforce_single_target_domain_nearest_goal(
    reality_check: Dict[str, Any],
    profile: ProfileFields,
    *,
    allow_llm_domain_fallback: bool = False,
) -> Tuple[Dict[str, Any], List[str]]:
    """Fix rules 2 & 3 on ``realityCheck`` in place.

    Rule 2: exactly one nearest goal, never a compound/malformed title.
    Rule 3: that one nearest goal must be in the target's domain.

    The domain check (Rule 3) is mechanical/instant by default (a keyword
    lookup against ``_DOMAIN_GROUPS``). When ``allow_llm_domain_fallback`` is
    True (wired to ``settings.trajectory_reflexion_enabled``), a candidate
    that fails the mechanical check gets one LLM judgement call before being
    dropped -- the keyword lists only cover a handful of fields, so a target
    role/industry with no matching group (or a candidate phrased differently
    than the group's fixed keywords) would otherwise be silently rejected
    even when it's a perfectly valid same-domain suggestion.
    """
    violations: List[str] = []
    rc = dict(reality_check or {})
    target_groups = _target_domain_groups(profile)

    async def _domain_ok(title: str) -> bool:
        if _title_in_domain_groups(title, target_groups):
            return True
        if allow_llm_domain_fallback:
            return await _llm_domain_match(
                title,
                profile.target_role,
                profile.industry,
                long_term_goal=profile.career_ambition or "",
            )
        return False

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
        if not await _domain_ok(title):
            violations.append(f"nearest_goal_wrong_domain({title!r})")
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
        elif not await _domain_ok(nearest_title):
            violations.append(f"realistic_nearest_step_wrong_domain({nearest_title!r})")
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
        target_groups = _target_domain_groups(profile)
        if target_groups:
            for idx, card in candidates:
                title = str(card.get("pathName") or "")
                if not _title_in_domain_groups(title, target_groups):
                    drop_indexes.add(idx)
                    violations.append(f"unrelated_similar_option({title!r})")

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
    target_groups = _target_domain_groups(profile)
    domain_ok = _title_in_domain_groups(title, target_groups)
    if not domain_ok:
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


async def _gather_target_role_grounding(target_role: str, industry: str) -> str:
    """Run 2-3 searches concurrently and return formatted snippets, or ''.

    Mirrors ``grounding/salary_facts.py``'s ``gather_grounded_salary_facts``
    parallel-search pattern.
    """
    provider = get_reflexion_search_provider()
    if provider is None:
        return ""

    queries = [
        f"{target_role} job responsibilities",
        f"{target_role} career path",
    ]
    if industry:
        queries.append(f"{target_role} {industry} role")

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


_JUDGE_SYSTEM = """You judge whether a proposed career trajectory's headline path is genuinely
related to the stated target role. Return ONLY JSON:
{"related": true|false, "reason": "one short sentence"}
A path is related if its title and description are about the target role itself, a direct
stepping-stone to it, or the same professional domain/function. It is NOT related if it is
actually about a different, unrelated role or domain that happens to share superficial words."""


async def _judge_target_relatedness(
    *,
    target_role: str,
    industry: str,
    path_title: str,
    path_summary: str,
    grounding: str,
) -> Tuple[bool, str]:
    chat = get_chat_provider()
    user = (
        f"Target role: {target_role}\n"
        f"Industry: {industry or 'unspecified'}\n"
        f"Proposed headline path title: {path_title}\n"
        f"Proposed headline path summary: {path_summary}\n\n"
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
        emit_json(log, logging.WARNING, "reflexion.judge_failed", error=str(exc))
        # Fail CLOSED (treat as "not related"), not open. Previously assumed
        # related so an unavailable judge would never block path generation --
        # but this only ever triggers ONE bounded retry
        # (`settings.trajectory_reflexion_max_retries`, default 1), never a
        # hard failure, so the cost of failing closed here is at most one
        # extra generation attempt, not a blocked request. Against a large,
        # uncurated remote catalog, an unverified headline path is exactly
        # the case worth spending that one retry on rather than silently
        # trusting.
        return False, "judge_unavailable"


async def check_target_relatedness(
    paths: List[Dict[str, Any]],
    profile: ProfileFields,
) -> Tuple[bool, str]:
    """Rule 1: is the best/headline path actually about the target role?

    Only runs when reflexion is enabled; costs one parallel search round
    plus one LLM judgement call.
    """
    if not paths:
        return True, ""
    best = next((c for c in paths if c.get("isBestMatch")), paths[0])
    grounding = await _gather_target_role_grounding(profile.target_role, profile.industry)
    related, reason = await _judge_target_relatedness(
        target_role=profile.target_role,
        industry=profile.industry,
        path_title=str(best.get("pathName") or ""),
        path_summary=str(best.get("whyThisPath") or ""),
        grounding=grounding,
    )
    return related, reason


async def apply_reflexion(
    profile: ProfileFields,
    payload: Dict[str, Any],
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

        related, reason = await check_target_relatedness(paths, profile)
        if not related:
            all_violations.append(f"headline_path_not_target_related({reason})")
            if settings.trajectory_reflexion_max_retries > 0:
                retried = True
                paths, reality_check = await _retry_generation_with_feedback(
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
                related_after, reason_after = await check_target_relatedness(paths, profile)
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
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """One bounded retry of the Actor (path generation) with reflexion feedback.

    Regenerates only the AI "requested" headline card (force_regenerate=True,
    so the fingerprint-reuse cache in ``trajectory_catalog_fallback.py``
    doesn't just hand back the exact rejected draft) with the evaluator's
    feedback appended to the query, then rebuilds the full card list around
    it. Falls back to the original payload on any failure -- a failed retry
    must never be worse than no retry.
    """
    from .aspiration_realism import assess_aspiration_realism
    from .bff_trajectory_catalog import (
        _build_path_cards_with_merged,
        _try_llm_catalog_fallback,
        collect_near_miss_titles,
        compose_requested_and_catalog_cards,
        retrieve_merged_paths,
    )

    try:
        merged = await retrieve_merged_paths(profile)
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
        near_miss_titles=collect_near_miss_titles(merged),
        gate_reason="reflexion_retry",
        force_regenerate=True,
        extra_query_context=feedback,
    )
    if not requested:
        # Retry failed to produce anything usable -- fall back to a fresh
        # full build rather than surfacing an empty result.
        paths, merged_items = await _build_path_cards_with_merged(profile)
        reality_check = assess_aspiration_realism(profile, catalog_items=merged_items)
        return paths, reality_check

    paths = compose_requested_and_catalog_cards(profile, requested=requested, catalog=merged)
    catalog_items = [item for item, _ in merged]
    reality_check = assess_aspiration_realism(profile, catalog_items=catalog_items)
    return paths, reality_check
