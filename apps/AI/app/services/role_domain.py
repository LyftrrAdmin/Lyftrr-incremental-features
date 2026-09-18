"""Shared "are these two roles in the same domain?" answer, taxonomy-first.

Why this module exists
----------------------
Domain classification used to be a hand-maintained tuple of keyword sets
(``_DOMAIN_GROUPS``, previously in ``bff_trajectory_catalog.py``) covering
exactly six fields: fashion, healthcare, finance, software, product, sales.
Two production incidents came out of the same structural defect:

  * "Fashion Designer -> Sales Manager" had no group at all, so the target
    group set came back empty. Both consumers treated an empty target set as
    "no restriction", i.e. a *vacuous pass*, and a malformed web-search
    nearer-goal candidate sailed straight through. Sales was added to the
    list afterwards.
  * "Marketing Analyst -> Marketing Manager" had no group either -- marketing
    was simply the next gap in line -- and a finance-team-leadership path was
    surfaced as a marketing trajectory.

A vocabulary that needs a curated entry per function forever, where each gap
is discovered through a production incident, is the wrong mechanism. The
taxonomy already encodes domain properly and for every track:
``TrackRecord.function`` (reachable from any ``LevelRecord`` via
``LevelRecord.function``). So the taxonomy is the primary mechanism here and
the keyword lists are demoted to a fallback for roles that do not resolve.

Two design rules this module exists to enforce
----------------------------------------------
1. **Tri-state, never boolean.** ``DomainVerdict`` is SAME / DIFFERENT /
   UNKNOWN. A boolean is what produced the original defect: "could not
   determine" collapsed into "no objection" which read as "fine". Callers are
   forced to spell out what UNKNOWN means for them.
2. **Case-insensitive, trimmed function comparison.** Curated tracks carry
   lowercase functions (``engineering``, ``data``, ``product``,
   ``operations``); LLM-synthesized tracks carry whatever the model produced
   (``Marketing``). A case-sensitive compare would report a synthesized
   ``Marketing`` level and a curated ``marketing`` level as *different*
   domains, which is the same class of silent wrongness this module replaces.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from enum import Enum
from typing import Iterable, Sequence

log = logging.getLogger("app.role_domain")


class DomainVerdict(str, Enum):
    """Tri-state answer to "are these two roles in the same domain?".

    UNKNOWN means *we could not tell*, and is deliberately not falsy-equal to
    either other state: no call site may treat it as SAME.
    """

    SAME = "same"
    DIFFERENT = "different"
    UNKNOWN = "unknown"


# ---------------------------------------------------------------------------
# Demoted text heuristic (previously the ONLY mechanism)
# ---------------------------------------------------------------------------

ROLE_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "assistant",
        "associate",
        "career",
        "chief",
        "designer",
        "director",
        "executive",
        "for",
        "from",
        "head",
        "in",
        "intern",
        "into",
        "junior",
        "lead",
        "manager",
        "of",
        "officer",
        "on",
        "path",
        "president",
        "principal",
        "role",
        "senior",
        "specialist",
        "the",
        "to",
        "track",
        "trainee",
        "vice",
        "with",
    }
)

GENERIC_DOMAIN_TOKENS = frozenset(
    {
        "design",
        "digital",
        "focus",
        "system",
        "tech",
        "technology",
        "transformation",
    }
)

#: Legacy keyword vocabulary. Deliberately NOT extended with marketing (or the
#: next missing field): the taxonomy path above is the mechanism that is meant
#: to generalize. This stays only to answer for roles that do not resolve to a
#: taxonomy level at all, and it is now allowed to say "unknown".
DOMAIN_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"fashion", "apparel", "textile", "garment", "couture", "stylist"}),
    frozenset(
        {
            "nurse",
            "nursing",
            "surgeon",
            "surgical",
            "clinical",
            "hospital",
            "physician",
            "doctor",
            "healthcare",
        }
    ),
    frozenset(
        {
            "finance",
            "financial",
            "accounting",
            "accountant",
            "accountancy",
            "auditor",
            "auditing",
            "cfo",
            "fp&a",
            "treasury",
            "audit",
        }
    ),
    frozenset({"software", "sde", "swe", "engineer", "developer", "engineering"}),
    frozenset({"product", "pm", "roadmap", "roadmapping"}),
    frozenset(
        {
            "sales",
            "salesperson",
            "selling",
            "retail",
            "merchandising",
            "merchandiser",
            "bd",
        }
    ),
)


def tokenize_role_text(*parts: str) -> set[str]:
    """Lowercase content tokens from role text, expanded by domain group."""
    tokens: set[str] = set()
    for part in parts:
        for raw in re.findall(r"[a-z0-9&]+", (part or "").lower()):
            if len(raw) < 3 or raw in ROLE_STOPWORDS:
                continue
            tokens.add(raw)
    expanded = set(tokens)
    for group in DOMAIN_GROUPS:
        if expanded & group:
            expanded |= group
    return expanded


def domain_group_indexes(tokens: set[str]) -> set[int]:
    return {i for i, group in enumerate(DOMAIN_GROUPS) if tokens & group}


# ---------------------------------------------------------------------------
# Taxonomy mechanism
# ---------------------------------------------------------------------------


def normalize_function(value: str | None) -> str:
    """Case-fold and trim a track function for comparison.

    Curated tracks store ``engineering``; a synthesized track stores whatever
    the LLM produced, e.g. ``Marketing`` or `` marketing ``. These must all
    compare equal.
    """
    return (value or "").strip().casefold()


def function_for_level_id(level_id: str | None) -> str:
    """Normalized ``TrackRecord.function`` for a level id, or "" if unknown."""
    if not level_id:
        return ""
    # Imported lazily: the taxonomy loader reaches back into app.observability
    # and settings, and this module is imported very early by the catalog.
    from .taxonomy.loader import get_level_by_id

    try:
        level = get_level_by_id(str(level_id))
    except Exception:  # pragma: no cover - taxonomy unavailable
        log.debug("role_domain.level_lookup_failed", exc_info=True)
        return ""
    return normalize_function(level.function if level else "")


def function_for_title(title: str | None) -> str:
    """Normalized function for a free-text role title, or "" if unresolvable.

    Uses the exact/normalized alias index only (``lookup_level``), never the
    fuzzy tier -- a wrong fuzzy hit here would assert a *determinate* domain
    on no real evidence, which is worse than returning "unknown".
    """
    text = (title or "").strip()
    if not text:
        return ""
    from .taxonomy.loader import lookup_level

    try:
        level = lookup_level(text)
    except Exception:  # pragma: no cover - taxonomy unavailable
        log.debug("role_domain.title_lookup_failed", exc_info=True)
        return ""
    return normalize_function(level.function if level else "")


@dataclass(frozen=True)
class DomainRef:
    """One side of a domain comparison.

    ``level_id`` is the strong signal (resolved taxonomy level). ``texts`` are
    the weak signals used both for a taxonomy title lookup and, failing that,
    for the demoted keyword heuristic.
    """

    level_id: str | None = None
    texts: tuple[str, ...] = field(default_factory=tuple)

    @classmethod
    def of(cls, *texts: str, level_id: str | None = None) -> "DomainRef":
        return cls(level_id=level_id, texts=tuple(t for t in texts if t))


def taxonomy_function(ref: DomainRef) -> str:
    """Normalized function for a ref, or "" when the taxonomy cannot say."""
    fn = function_for_level_id(ref.level_id)
    if fn:
        return fn
    for text in ref.texts:
        fn = function_for_title(text)
        if fn:
            return fn
    return ""


def text_group_indexes(ref: DomainRef) -> set[int]:
    """Legacy keyword-group indexes for a ref.

    The taxonomy function name is thrown into the token pool too, so a
    resolved-but-unlisted side can still meet an unresolved side on shared
    vocabulary (e.g. function ``engineering`` vs a raw "Software Engineer").
    """
    parts: list[str] = [t for t in ref.texts]
    fn = taxonomy_function(ref)
    if fn:
        parts.append(fn)
    return domain_group_indexes(tokenize_role_text(*parts))


def compare_domains(a: DomainRef, b: DomainRef) -> DomainVerdict:
    """Tri-state domain comparison: taxonomy first, keyword heuristic second.

    Returns UNKNOWN when neither mechanism can classify BOTH sides. Callers
    must decide what that means for them -- it is never SAME.
    """
    fa, fb = taxonomy_function(a), taxonomy_function(b)
    if fa and fb:
        return DomainVerdict.SAME if fa == fb else DomainVerdict.DIFFERENT

    ga, gb = text_group_indexes(a), text_group_indexes(b)
    if ga and gb:
        return DomainVerdict.SAME if (ga & gb) else DomainVerdict.DIFFERENT

    return DomainVerdict.UNKNOWN


def is_determinate(ref: DomainRef) -> bool:
    """True when at least one mechanism can classify this side on its own."""
    return bool(taxonomy_function(ref)) or bool(text_group_indexes(ref))


def compare_domain_sets(a: DomainRef, candidates: Sequence[DomainRef]) -> list[DomainVerdict]:
    return [compare_domains(a, c) for c in candidates]


def any_same(a: DomainRef, others: Iterable[DomainRef]) -> DomainVerdict:
    """SAME if any other ref matches ``a``; DIFFERENT if all are determinate
    and none match; UNKNOWN otherwise."""
    verdicts = [compare_domains(a, o) for o in others]
    if not verdicts:
        return DomainVerdict.UNKNOWN
    if DomainVerdict.SAME in verdicts:
        return DomainVerdict.SAME
    if all(v is DomainVerdict.DIFFERENT for v in verdicts):
        return DomainVerdict.DIFFERENT
    return DomainVerdict.UNKNOWN
