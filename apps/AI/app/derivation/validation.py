"""Validate LLM derivation outputs against the skills taxonomy."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ..services.skills.loader import get_skill_by_key, lookup_skill_key
from .schemas import MilestoneSkillOutcome, ProficiencyTarget, TaggedActivity

_VALID_PROFICIENCY: frozenset[str] = frozenset({"entry", "intermediate", "advanced"})


def normalize_proficiency_target(value: str | None) -> ProficiencyTarget:
    raw = (value or "intermediate").strip().lower()
    if raw in ("beginner", "basic", "1", "entry"):
        return "entry"
    if raw in ("advanced", "expert", "3"):
        return "advanced"
    if raw in _VALID_PROFICIENCY:
        return raw  # type: ignore[return-value]
    return "intermediate"


def validate_skill_key(skill_key: str) -> str | None:
    """Return canonical key if valid, else None."""
    resolved = lookup_skill_key(skill_key) or (
        skill_key.strip().lower() if get_skill_by_key(skill_key.strip().lower()) else None
    )
    return resolved


def validate_milestone_skills(
    raw_items: list[dict[str, object]],
    *,
    allowed_keys: set[str] | None = None,
    max_items: int = 6,
) -> list[MilestoneSkillOutcome]:
    """Parse and validate milestone skill outcomes."""
    out: list[MilestoneSkillOutcome] = []
    seen: set[str] = set()
    for item in raw_items[:max_items]:
        if not isinstance(item, dict):
            continue
        key_raw = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        if not key_raw:
            continue
        key = validate_skill_key(key_raw)
        if not key or key in seen:
            continue
        if allowed_keys is not None and key not in allowed_keys:
            continue
        seen.add(key)
        prof = normalize_proficiency_target(
            str(item.get("proficiencyTarget") or item.get("proficiency_target") or "")
        )
        out.append(MilestoneSkillOutcome(skill_key=key, proficiency_target=prof))
    return out


def validate_tagged_activities(
    raw_items: list[dict[str, object]],
    *,
    allowed_keys: set[str],
    action_texts: list[str],
) -> list[TaggedActivity]:
    """Parse activity tags; must reference allowed milestone skill keys."""
    if not allowed_keys:
        return []
    default_key = sorted(allowed_keys)[0]
    out: list[TaggedActivity] = []
    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        action = str(item.get("action") or "").strip()
        if not action and idx < len(action_texts):
            action = action_texts[idx].strip()
        if not action:
            continue
        key_raw = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        key = validate_skill_key(key_raw) if key_raw else None
        confident = bool(item.get("confident", True))
        needs_review = bool(item.get("needsReview") or item.get("needs_review", False))
        if key is None or key not in allowed_keys:
            key = default_key
            needs_review = True
            confident = False
        if not confident:
            needs_review = True
        out.append(
            TaggedActivity(
                action=action[:500],
                skill_key=key,
                needs_review=needs_review,
            )
        )
    return out


# ---------------------------------------------------------------------------
# Milestone action-row content rules R1-R13.
# Spec: .claude/specs/milestone_improvements/Phase1/02.action-content-model.md
# section 5.3 (rules) and 5.4 (grounding). One function serves both the
# pipeline gate and the eval harness, so the two can never disagree.
#
# Rule ids returned by validate_action_rows(). R1-R13 are the spec's content
# rules. Two extra ids carry information the numbered rules cannot:
#   "SK" - the row's skillKey is not one of the milestone's derived skills.
#   "P1" - the row carries a price or URL that IS grounded in the catalog.
#          An editorial flag for product, not a safety violation: someone has
#          to decide whether a checklist row should quote a price at all.
#
# Every violation used to cost the same thing - its row - and if enough rows
# died the milestone got a template instead. Measured across the four personas
# behind `my_docs/MilestoneImprovements/imagerrors/`, that discarded 16 of 25
# authored rows and put 3 of 4 personas on the fallback, which is why every
# milestone in those screenshots shows the same two sub-points. So a violation
# now carries a severity as well as an id:
#
#   "block"  - the row is unsafe to show. It is dropped, and only these can
#              cost a milestone its rows. R5 (invented price/URL) and R11
#              (ungrounded capitalised claim) only.
#   "repair" - the row is fixable by a deterministic rewrite we already own
#              (split it, clip it, restate a sub-point as scope). Repaired,
#              re-validated, then kept.
#   "flag"   - the row is weaker than we would like but true and useful. It
#              ships with needsReview set, and a human sees it.
#
# The tiers are a lookup on the rule id, deliberately: validate_action_rows()
# keeps its signature and its meaning, so the R1-R13 rule tests stay valid.
# This module decides what a violation *is*; action_authoring.py decides what
# it costs.
# ---------------------------------------------------------------------------

BLOCK = "block"
REPAIR = "repair"
FLAG = "flag"

#: Severity per rule id. Explicit for every id validate_action_rows() can
#: emit - a missing entry is a bug, and the test enumerates the fail() call
#: sites in this file to prove there is none.
RULE_SEVERITY: dict[str, str] = {
    # Safety. The only two tiers that can cost a row.
    "R5": BLOCK,        # price or URL not present in the source catalog
    "R11": BLOCK,       # capitalised term absent from the source catalog
    # Deterministically fixable with helpers this module already exports.
    "R2": REPAIR,       # comma/and-joined undertakings -> split_undertakings()
    "R3": REPAIR,       # over length -> clip_row()
    "R8": REPAIR,       # too many or repeated details -> trim
    "R9": REPAIR,       # gain over length -> clip_row()
    "R12": REPAIR,      # duplicate row -> drop the duplicate
    "R13": REPAIR,      # description echoes the row -> clear the description
    "SK": REPAIR,       # skillKey not one of the milestone skills -> remap
    # Weak but honest. Ships with needsReview.
    "R1": FLAG,         # not verb-first
    "R4": FLAG,         # echoes the milestone title
    "R6": FLAG,         # detail names nothing concrete
    "R7": FLAG,         # detail reads as an instruction
    "R10": FLAG,        # gain restates the row or is benefit-shaped
    "P1": FLAG,         # grounded price or URL - an editorial call for product
}


def severity_of(rule_id: str) -> str:
    """How much a violation of ``rule_id`` costs its row.

    An unknown id degrades to ``"flag"`` on purpose. A rule added later without
    a severity should make a row reviewable, never delete it - the failure mode
    this whole change exists to remove.
    """
    return RULE_SEVERITY.get(rule_id, FLAG)

#: Imperative lexicon (spec section 5.3.1). Closed list by design: the
#: vocabulary of career actions is small, and a list is inspectable and cheap
#: where a POS tagger would add a model dependency to make the same call only
#: slightly better. Extended by review, not by guesswork.
IMPERATIVE_VERBS: frozenset[str] = frozenset(
    {
        "build", "complete", "publish", "present", "ship", "write", "run",
        "identify", "trace", "diagnose", "measure", "benchmark", "profile",
        "automate", "instrument", "review", "refactor", "migrate", "deploy",
        "configure", "design", "document", "demo", "shadow", "pair", "mentor",
        "lead", "drive", "raise", "agree", "negotiate", "learn", "study",
        "earn", "pass", "contribute", "submit", "deliver",
        # Added from measurement, not taste: these are the verbs that actually
        # open fragments in apps/AI/sample_trajectories.json. The evidence is
        # the r1_first_token_histogram in tests/reports/milestone_actions_*.
        # They do not change the R1 pass rate - to_imperative() guarantees
        # that - they let a fragment keep its own verb instead of having
        # "Complete" bolted on the front. "practice" and "research" are nouns
        # too, so a detail line headed by one of them now trips R7; that is
        # the accepted cost of the far more common R1 benefit.
        "apply", "author", "establish", "participate", "practice", "prepare",
        "read", "reduce", "research", "sit", "solve", "start", "supplement",
        "take", "volunteer",
        # Second measured extension, from the verbs the LLM authoring path
        # actually produced against Vertex on real catalog milestones. Before
        # this, 3 of 7 authored rows (43%) were dropped on R1 alone - well
        # past the 10% at which spec section 5.3.1 says the list is wrong
        # rather than the rows. Adverb-first rows ("Rigorously test ...") are
        # still correctly rejected: the row has to lead with the verb.
        #
        # Base forms only. The noun and gerund forms a detail line would use
        # ("Monitoring dashboards", "Implementation feasibility", "Training
        # materials") are different tokens, so these do not widen R7.
        "analyze", "analyse", "propose", "implement", "monitor", "incorporate",
        "guide", "select", "perform", "train", "define", "create", "evaluate",
        "integrate", "optimize", "optimise", "improve", "coordinate",
        "facilitate", "validate",
    }
)

#: Two-word imperative entries. Matched as a prefix (spec section 5.3.1).
IMPERATIVE_PHRASES: tuple[str, ...] = (
    "set up",
    "stand up",
    "roll out",
    "hand over",
    "work alongside",
)

#: R5. Placeholders are banned outright, including from the product owner's own
#: sketch (decision D7) - they were the one part of it a Riser could not act on,
#: which is the same defect the sketch was written to fix.
BANNED_TOKENS: tuple[str, ...] = (
    "others",
    "etc",
    "and more",
    "various",
    "misc",
    "tbd",
    "as needed",
)

#: R6. Generic modifiers. Needed because the rule as first written ("contains
#: a noun that is not a bare category word") lets ``Specialized courses``
#: through: "specialized" is not a category word, but it is not a noun either.
#: A detail line whose content is only modifiers plus category words names
#: nothing, which is the exact defect improvement 3 exists to fix.
GENERIC_MODIFIERS: frozenset[str] = frozenset(
    {
        "specialized", "specialised", "advanced", "basic", "beginner",
        "intermediate", "relevant", "appropriate", "hands", "online",
        "offline", "free", "paid", "general", "professional", "technical",
        "additional", "other", "more", "some", "key", "core", "essential",
        "useful", "good", "better", "best", "formal", "informal", "suitable",
        "necessary", "required", "proper", "real", "practical",
    }
)

#: R6. Bare category words: a detail line made only of these names nothing.
CATEGORY_NOUNS: frozenset[str] = frozenset(
    {
        "course", "courses", "project", "projects", "experience", "skill",
        "skills", "tool", "tools", "training", "certification",
        "certifications", "work", "learning", "practice", "program",
        "programs", "resource", "resources", "material", "materials",
    }
)

#: R1 only. Leading tokens measured as *not* verbs, giving the open-vocabulary
#: R1 predicate negative evidence for them. Seeded from the 27 distinct entries
#: of ``r1_first_token_histogram`` in
#: ``apps/AI/tests/reports/milestone_actions_b0-today.json`` - the first words
#: of rows the closed lexicon rejected. Thirteen of those are genuine noun
#: phrases that R1 must keep rejecting once the vocabulary opens up.
#: ``performance`` is the fourteenth, from "Performance test reports": the
#: screenshot string ``test_r1_rejects_bare_noun_phrase`` asserts on, and it is
#: in neither CATEGORY_NOUNS nor GENERIC_MODIFIERS.
#:
#: Extend it the same way - regenerate the report, read the histogram, and
#: judge each new leading token against the row it came from. Four measured
#: tokens (``do``, ``offer``, ``partner``, ``pull``) were considered and
#: deliberately left out: they are real imperative verbs the closed list simply
#: lacks, and admitting them is the point of opening R1. Two of them do reach
#: the gate as noun phrases even so ("Offer letter with DS title", "Pull
#: requests merged, feature deployed"); R2 catches those on their comma or
#: "and", which is the right rule for a packed evidence line.
#:
#: This set can only ever make R1 stricter, and R7 never consults it, so adding
#: to it cannot change which sub-points are accepted. That asymmetry is why it
#: exists instead of a longer IMPERATIVE_VERBS.
_NON_VERB_LEADERS: frozenset[str] = frozenset(
    {
        "aws", "before", "feature", "github", "if", "khan", "leetcode",
        "mentee", "model", "performance", "presentation", "public", "team",
        "written",
    }
)

#: R1 only. The mirror image of _NON_VERB_LEADERS: tokens that sit in
#: CATEGORY_NOUNS because on their own they name nothing (R6 - "Project work",
#: "Course materials"), but which in *first* position are ordinary imperatives.
#: Without this, R1 rejects "Work on diverse projects" and to_imperative()
#: prefixes it into "Complete work on diverse projects" - which is exactly the
#: doubled verb visible in
#: `my_docs/MilestoneImprovements/imagerrors/results/T4/1.png`.
#:
#: ``practice`` needs no entry: it is in both CATEGORY_NOUNS and
#: IMPERATIVE_VERBS already, and the lexicon fast path resolves it. This set is
#: the same idea for the verbs the closed list happens to lack.
#:
#: ``project`` and ``projects`` are deliberately *not* exempt. "Project work on
#: modules" is a measured row that R1 rightly rejects, and the verb sense of
#: "project" does not occur in career-action prose.
_VERBAL_CATEGORY_NOUNS: frozenset[str] = frozenset({"work", "program"})

ACTION_MAX_LEN = 90
DETAIL_MAX_LEN = 120
GAIN_MAX_LEN = 200
DETAILS_MIN = 2
DETAILS_MAX = 4
ECHO_OVERLAP_MAX = 0.8
GAIN_OVERLAP_MAX = 0.5

_STOPWORDS: frozenset[str] = frozenset(
    {
        "the", "a", "an", "of", "and", "to", "for", "in", "on", "with", "that",
        "this", "at", "by", "your", "you", "their", "its", "is", "are", "be",
        "it", "as", "from", "one", "two", "or", "into", "least",
    }
)

_WORD_RE = re.compile(r"[a-z0-9+#]+")
# Captures the whole price expression, not just the currency marker, so the
# grounding check compares "Rs 15,000-25,000" against the source rather than
# the two letters "Rs" - which occur inside ordinary words like "engineers".
_CURRENCY_RE = re.compile(
    r"(?:(?:\bRs\.?|\bINR\b|\bUSD\b|[$£€₹])\s*"
    r"\d[\d,.]*(?:\s*[-–]\s*\d[\d,.]*)?"
    r"(?:\s*(?:L\b|k\b|lakh|crore|lpa|/\s*month|per\s+month))?"
    r"|\b\d[\d,]*\s*(?:/\s*month|per\s+month|lpa)\b)",
    re.IGNORECASE,
)
_URL_RE = re.compile(r"https?://|www\.", re.IGNORECASE)
_TIME_RE = re.compile(r"\b\d+\s*(?:hour|day|week|month|year)s?\b", re.IGNORECASE)
_CAP_TERM_RE = re.compile(r"\b[A-Z][A-Za-z0-9+#]*(?:[-\s]+[A-Z][A-Za-z0-9+#]*)+")
_GAIN_RESTATEMENT_PREFIXES: tuple[str, ...] = (
    "you will have",
    "you have",
    "completed",
    "finished",
    "having completed",
    "having done",
    "the experience of",
)

#: R10. Openings that describe a feeling or a capacity rather than a thing.
#: The panel labels this line **Outcome:**, and an outcome has to be something
#: a reader can say happened or did not. "Improved design quality" cannot be
#: checked by anyone, which is why every milestone in the screenshots could
#: carry the same one.
_GAIN_BENEFIT_PREFIXES: tuple[str, ...] = (
    "improved ",
    "better ",
    "increased ",
    "greater ",
    "stronger ",
    "deeper ",
    "more confidence",
    "a clear understanding",
    "a better understanding",
    "a clearer understanding",
    "an understanding",
    "understanding of",
    "a grasp",
    "a solid grasp",
    "clarity ",
    "confidence ",
    "the ability to",
    "ability to",
    "knowledge of",
    "familiarity with",
    "awareness of",
    "insight into",
    "comfort with",
    "peace of mind",
)

#: R10. Benefit-shaped wording is only rejected when the line names none of
#: these and carries no number. Otherwise "Improved p95 latency on checkout,
#: measured before and after" would be rejected for its first word, and that
#: line is a perfectly good outcome.
_GAIN_ARTEFACT_NOUNS: frozenset[str] = frozenset(
    {
        "report", "reports", "plan", "list", "document", "doc", "spec",
        "dashboard", "repository", "repo", "profile", "letter", "record",
        "records", "deck", "harness", "script", "scripts", "test", "tests",
        "metric", "metrics", "log", "logs", "commit", "commits", "pr", "prs",
        "certificate", "certification", "artefact", "artifact", "readme",
        "runbook", "postmortem", "review", "reviews", "feedback", "offer",
        "diagram", "benchmark", "baseline", "writeup", "summary", "note",
        "notes", "ticket", "issue", "merged", "published", "deployed",
        "signed", "approved", "shipped", "latency", "coverage", "throughput",
    }
)


def _gain_names_a_thing(gain: str) -> bool:
    """Does this outcome line point at something a reader could go and see?"""
    if any(ch.isdigit() for ch in gain):
        return True
    return bool(_tokens(gain) & _GAIN_ARTEFACT_NOUNS)
_PARENTHETICAL_RE = re.compile(r"\s*\([^)]*\)")
_SEPARATOR_RE = re.compile(r",\s*|\s+and\s+", re.IGNORECASE)

#: Past participles that open catalog evidence prose, mapped to their
#: imperative form. The ``evidence`` field is written as proof already produced
#: ("Published RFCs with review comments"), which is exactly why today's rows
#: read as reports rather than as things to go and do.
PARTICIPLE_TO_IMPERATIVE: dict[str, str] = {
    "published": "publish",
    "written": "write",
    "presented": "present",
    "shipped": "ship",
    "built": "build",
    "completed": "complete",
    "delivered": "deliver",
    "documented": "document",
    "reviewed": "review",
    "measured": "measure",
    "benchmarked": "benchmark",
    "profiled": "profile",
    "deployed": "deploy",
    "migrated": "migrate",
    "designed": "design",
    "identified": "identify",
    "contributed": "contribute",
    "submitted": "submit",
    "earned": "earn",
    "passed": "pass",
    "led": "lead",
    "ran": "run",
    "traced": "trace",
    "automated": "automate",
    "refactored": "refactor",
    "mentored": "mentor",
}


@dataclass(frozen=True)
class RowViolation:
    """One rule failure. ``row_index`` is -1 for milestone-level rules (R13)."""

    row_index: int
    rule_id: str
    offending: str


def _norm(value: object) -> str:
    return " ".join(str(value or "").split()).strip()


def _grounded(needle: str, source_norm: str) -> bool:
    """Is ``needle`` present in the source text as a whole term?

    Substring containment is not enough: "Rs" occurs inside "engineers", which
    would silently reclassify an invented price as a catalog-grounded one.
    """
    text = _norm(needle).lower()
    if not text:
        return False
    pattern = rf"(?<![a-z0-9]){re.escape(text)}(?![a-z0-9])"
    return re.search(pattern, source_norm) is not None


def _norm_key(value: object) -> str:
    return _norm(value).lower().rstrip(".!?:;,")


def _tokens(value: object) -> set[str]:
    words = _WORD_RE.findall(_norm(value).lower())
    return {w for w in words if w not in _STOPWORDS}


def _jaccard(left: object, right: object) -> float:
    a, b = _tokens(left), _tokens(right)
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def first_token(text: str) -> str:
    """First word of a row, lowercased and stripped of punctuation.

    Exposed because the eval harness histograms it: that histogram is how a
    reviewer tells a forgotten verb (many rows failing R1 on the same real
    verb) from a genuine bare-noun-phrase row.
    """
    words = _WORD_RE.findall(_norm(text).lower())
    return words[0] if words else ""


def is_imperative(text: str) -> bool:
    """Closed-vocabulary predicate: is the first word a *known* imperative verb?

    The whole answer for R7, which rejects a sub-point written as an
    instruction, and the fast path for :func:`looks_imperative`. R7 wants this
    one to stay closed: every verb added here makes R7 stricter, because R7
    fires when a detail line *is* imperative. R1 wants the opposite, which is
    why R1 has its own predicate below.
    """
    low = _norm(text).lower()
    for phrase in IMPERATIVE_PHRASES:
        if low == phrase or low.startswith(phrase + " "):
            return True
    return first_token(text) in IMPERATIVE_VERBS


def looks_imperative(text: str) -> bool:
    """Open-vocabulary R1 predicate: accept a leading word unless there is
    evidence it is not a verb.

    R1 asks "is this row an action?", and the closed lexicon answered "no" for
    17 real verbs across the four measured personas - 15 of the 19 violations
    in ``milestone_actions_b0-today.json`` were R1 on a word like ``draft`` or
    ``curate``. Extending the lexicon is not the fix, because the same list
    drives R7 in the opposite direction (see :func:`is_imperative`). So R1
    inverts its default: accept, unless a suffix or one of the noun sets says
    otherwise.

    Pure and offline, like every other rule predicate, so the pipeline gate and
    the eval harness cannot disagree about what R1 means.
    """
    low = _norm(text).lower()
    # The lexicon fast path MUST come first. "apply" is in IMPERATIVE_VERBS and
    # ends in "ly", so running the suffix test first would reject a measured,
    # legitimate imperative. It is the only such collision in the 73-verb list,
    # and it is silent - no other test would catch a reordering here.
    if is_imperative(low):
        return True
    tok = first_token(low)
    if not tok:
        return False
    if tok.endswith(("ing", "ly", "ed")):
        return False                        # Improving, Rigorously, Updated
    if tok in _ARTICLES or tok in _LEADING_CONNECTIVES:
        return False                        # The report, Then trace the calls
    if tok not in _VERBAL_CATEGORY_NOUNS and (
        tok in CATEGORY_NOUNS or tok in GENERIC_MODIFIERS
    ):
        return False                        # Specialized courses, Project work
    if tok in _NON_VERB_LEADERS:
        return False                        # Performance test reports, AWS ...
    return True


def _banned_hits(text: str) -> list[str]:
    low = f" {_norm(text).lower()} "
    hits: list[str] = []
    for token in BANNED_TOKENS:
        if re.search(rf"(?<![a-z]){re.escape(token)}(?![a-z])", low):
            hits.append(token)
    return hits


def is_banned_only(text: str) -> bool:
    """Is the fragment nothing but a placeholder? ("Others", "job etc")

    R5 rejects a row containing a banned token; this decides whether a
    fragment is worth keeping at all during the deterministic split.
    """
    content = _tokens(text)
    if not content:
        return True
    banned = {t for token in BANNED_TOKENS for t in _WORD_RE.findall(token)}
    return not (content - banned - CATEGORY_NOUNS - GENERIC_MODIFIERS)


def _joins_two_undertakings(action: str) -> str:
    """R2. Return the offending text, or an empty string.

    Two or more commas is always a packed list. A single ``and`` splits two
    undertakings only when both sides carry their own phrase (2 or more content
    words each), so ``Build and run a load test`` passes while ``Published RFCs
    with review comments and implementation links`` does not.
    """
    text = _norm(action)
    if text.count(",") >= 2:
        return text
    parts = re.split(r"\s+and\s+", text, flags=re.IGNORECASE)
    if len(parts) >= 2 and all(len(_tokens(p)) >= 2 for p in parts):
        return text
    if text.count(",") == 1:
        tail = text.split(",", 1)[1]
        # "then" is deliberately NOT exempt here: ", then trace the calls"
        # sequences a second undertaking, where ", which the team reviews"
        # qualifies the first. Exempting it left comma-joined rows that R2
        # then accepted, and the deterministic splitter left unsplit.
        if len(_tokens(tail)) >= 2 and not re.match(
            r"\s*(?:so|which|including|such as)\b", tail, re.IGNORECASE
        ):
            return text
    return ""


def split_undertakings(text: str) -> list[str]:
    """Split prose into fragments that each hold a single undertaking.

    Agrees with R2 by construction: a fragment is only split further while
    :func:`_joins_two_undertakings` still fires on it, so anything this
    returns is something R2 accepts. Parenthetical asides are dropped, which
    also strips the catalog's prices and vendor notes out of checklist rows -
    a price is not an undertaking.
    """
    cleaned = _PARENTHETICAL_RE.sub(" ", _norm(text))
    out: list[str] = []
    for sentence in re.split(r"(?<=[.!?;])\s+", cleaned):
        out.extend(_split_fragment(sentence, 0))
    return out


def _split_fragment(text: str, depth: int) -> list[str]:
    stripped = _norm(text).strip(" .;:,-")
    if not stripped or len(_tokens(stripped)) < 2:
        return []
    if depth >= 6 or not _joins_two_undertakings(stripped):
        return [stripped]
    match = _SEPARATOR_RE.search(stripped)
    if not match:
        return [stripped]
    left = _split_fragment(stripped[: match.start()], depth + 1)
    right = _split_fragment(stripped[match.end() :], depth + 1)
    return left + right or [stripped]


_LEADING_CONNECTIVES: frozenset[str] = frozenset(
    {"then", "and", "also", "next", "finally", "plus", "afterwards"}
)
_ARTICLES: frozenset[str] = frozenset({"a", "an", "the"})


def to_imperative(fragment: str, *, default_verb: str = "complete") -> str:
    """Rewrite a fragment so it starts with an imperative verb (R1).

    A past participle is mapped to its base form, so ``Published RFCs`` becomes
    ``Publish RFCs`` rather than ``Complete published RFCs``. Anything else
    that is not already imperative gets ``default_verb`` in front.
    """
    words = _norm(fragment).strip(" .;:,-").split()
    # Drop a leading connective first, or splitting ", then trace the calls"
    # produces "Complete then trace the calls".
    while words and first_token(words[0]) in _LEADING_CONNECTIVES:
        words = words[1:]
    if not words:
        return ""
    text = " ".join(words)
    head = first_token(words[0])
    if head in PARTICIPLE_TO_IMPERATIVE:
        words[0] = PARTICIPLE_TO_IMPERATIVE[head]
        text = " ".join(words)
    # The open predicate, deliberately: prefixing a fragment that already
    # starts with a verb the closed list happens to lack is what produced
    # "Complete attend specialized workshops" in the screenshots (F4).
    elif not looks_imperative(text):
        verb = default_verb if default_verb in IMPERATIVE_VERBS else "complete"
        first_word = words[0]
        # Only downcase the leading word when it is ordinary prose; a proper
        # noun or acronym ("LeetCode", "AWS") must keep its own casing.
        if first_word[1:].islower() or first_word[1:] == "":
            words[0] = first_word[0].lower() + first_word[1:]
        text = f"{verb} {' '.join(words)}"
    return text[0].upper() + text[1:]


def to_noun_phrase(fragment: str) -> str:
    """Rewrite a fragment as scope rather than as an instruction (R7).

    The inverse of :func:`to_imperative`, and needed for the same reason: a
    detail line is built from the same how-to prose the rows are, and that
    prose is written as instructions ("Build a load test harness for one
    module"). Left alone, detail lines read as a second, uncheckable
    checklist - which is exactly what R7 forbids. Dropping the leading
    connective, the imperative verb and any article leaves the thing the
    instruction acted on.
    """
    words = _norm(fragment).strip(" .;:,-").split()
    while words and first_token(words[0]) in _LEADING_CONNECTIVES:
        words = words[1:]
    if not words:
        return ""
    # The *closed* predicate here, and the asymmetry with to_imperative() above
    # is intentional rather than an oversight. This function strips a leading
    # verb; given the open predicate it would read "Performance" as a verb and
    # turn "Performance test reports" into "Test reports", inventing a
    # different claim. A missed strip leaves a slightly instruction-shaped
    # detail line, which R7 then flags. That is the cheaper mistake.
    if is_imperative(" ".join(words)):
        low = " ".join(words).lower()
        drop = 1
        for phrase in IMPERATIVE_PHRASES:
            if low.startswith(phrase + " "):
                drop = len(phrase.split())
                break
        words = words[drop:]
    while words and first_token(words[0]) in _ARTICLES:
        words = words[1:]
    if not words:
        return ""
    out = " ".join(words).strip(" .;:,-")
    return out[0].upper() + out[1:] if out else ""


def clip_row(text: str, limit: int = ACTION_MAX_LEN) -> str:
    """Trim a row to the R3 length, at a word boundary, with no end period."""
    cleaned = _norm(text).rstrip(" .;:,-")
    if len(cleaned) <= limit:
        return cleaned
    cut = cleaned[: limit + 1]
    space = cut.rfind(" ")
    if space > 0:
        cut = cut[:space]
    return cut.rstrip(" .;:,-")


def _ungrounded_terms(text: str, source_norm: str) -> list[str]:
    """R11. Capitalised multi-word terms absent from the source text.

    Deliberately conservative (spec section 5.4): a false rejection costs one
    retry, a false acceptance ships a confident lie to someone making a career
    decision.
    """
    scanned = _norm(text)
    # Drop a leading imperative verb before scanning. Otherwise the verb this
    # code itself puts in front of a fragment pairs up with the proper noun
    # after it and looks like an invented entity: "Publish" + "RFCs" reads as
    # the capitalised term "Publish RFCs", which of course is not in the
    # source, while "RFCs" alone is fine.
    if is_imperative(scanned):
        words = scanned.split()
        low = scanned.lower()
        drop = 1
        for phrase in IMPERATIVE_PHRASES:
            if low.startswith(phrase + " "):
                drop = len(phrase.split())
                break
        scanned = " ".join(words[drop:])
    out: list[str] = []
    for match in _CAP_TERM_RE.findall(scanned):
        if not _grounded(match, source_norm):
            out.append(match)
    return out


def _row_fields(row: object) -> tuple[str, list[str], str, str]:
    """Coerce a row (Mapping or model) to (action, details, gain, skill_key)."""
    if isinstance(row, Mapping):
        get = row.get
    else:

        def get(key: str, default: object = None) -> object:
            return getattr(row, key, default)

    action = _norm(get("action", ""))
    gain = _norm(get("gain", "") or "")
    skill_key = _norm(get("skillKey", "") or get("skill_key", "") or "")
    raw_details = get("details", None) or []
    details: list[str] = []
    if isinstance(raw_details, (list, tuple)):
        for item in raw_details:
            if isinstance(item, Mapping):
                details.append(_norm(item.get("text", "")))
            elif isinstance(item, str):
                details.append(_norm(item))
            else:
                details.append(_norm(getattr(item, "text", "")))
    return action, [d for d in details if d], gain, skill_key


def validate_action_rows(
    rows: Sequence[object],
    *,
    milestone_name: str,
    milestone_description: str = "",
    source_text: str = "",
    allowed_skill_keys: set[str] | None = None,
    evidence: str = "",
    report: bool = False,
) -> list[RowViolation]:
    """Check action rows against R1-R13.

    Returns every violation when ``report`` is true, and stops at the first
    otherwise. The pipeline gate and the eval harness call this same function,
    so a row the harness scores as clean is a row the gate accepts.
    """
    violations: list[RowViolation] = []
    source_norm = _norm(
        f"{source_text} {milestone_name} {milestone_description}"
    ).lower()

    def fail(index: int, rule: str, offending: str) -> bool:
        """Record a violation. Returns True when the caller should stop."""
        violations.append(RowViolation(index, rule, offending[:240]))
        return not report

    seen_rows: dict[str, int] = {}
    for i, row in enumerate(rows):
        action, details, gain, skill_key = _row_fields(row)

        if not looks_imperative(action) and fail(i, "R1", first_token(action) or action):
            return violations
        packed = _joins_two_undertakings(action)
        if packed and fail(i, "R2", packed):
            return violations
        if (len(action) > ACTION_MAX_LEN or action.endswith(".")) and fail(
            i, "R3", action
        ):
            return violations
        for other in (milestone_name, milestone_description):
            if not _norm(other):
                continue
            if (
                _norm_key(action) == _norm_key(other)
                or _jaccard(action, other) >= ECHO_OVERLAP_MAX
            ) and fail(i, "R4", action):
                return violations
        for field in [action, gain, *details]:
            for hit in _banned_hits(field):
                if fail(i, "R5", hit):
                    return violations
        for detail in details:
            content = _tokens(detail) - CATEGORY_NOUNS - GENERIC_MODIFIERS
            qualified = ":" in detail or any(ch.isdigit() for ch in detail)
            if not content and not qualified and fail(i, "R6", detail):
                return violations
            if len(detail) > DETAIL_MAX_LEN and fail(i, "R6", detail):
                return violations
            if (is_imperative(detail) or detail.endswith(".")) and fail(
                i, "R7", detail
            ):
                return violations
        distinct = {_norm_key(d) for d in details}
        if (
            len(details) < DETAILS_MIN
            or len(details) > DETAILS_MAX
            or len(distinct) != len(details)
        ) and fail(i, "R8", "; ".join(details) or "<none>"):
            return violations
        if not gain and fail(i, "R9", action):
            return violations
        if gain:
            low = gain.lower()
            restates = any(low.startswith(p) for p in _GAIN_RESTATEMENT_PREFIXES)
            # Benefit-shaped rather than outcome-shaped: reads as a payoff the
            # reader feels instead of a thing that now exists. Only counted
            # when the line names nothing concrete, so a measurable result
            # keeps its wording.
            benefit = any(
                low.startswith(p) for p in _GAIN_BENEFIT_PREFIXES
            ) and not _gain_names_a_thing(gain)
            if (
                restates
                or benefit
                or _jaccard(gain, action) >= GAIN_OVERLAP_MAX
                or len(gain) > GAIN_MAX_LEN
            ) and fail(i, "R10", gain):
                return violations
        for field in [action, gain, *details]:
            if not field:
                continue
            for term in _ungrounded_terms(field, source_norm):
                if fail(i, "R11", term):
                    return violations
            # Prices and URLs split two ways. An *invented* one is a
            # hallucination and a zero-tolerance safety violation (R11). One
            # copied faithfully from the catalog is the catalog's claim, not
            # the model's, so it is reported as an editorial flag (P1) and
            # does not fail the safety gate - otherwise the gate could never
            # pass, because the committed catalog already carries prices like
            # "Rs 15,000-25,000" inside skills_to_acquire.how_to_acquire.
            for pattern, label in ((_CURRENCY_RE, "currency"), (_URL_RE, "url")):
                found = pattern.search(field)
                if not found:
                    continue
                rule = "P1" if _grounded(found.group(0), source_norm) else "R11"
                if fail(i, rule, f"{label}: {found.group(0)}"):
                    return violations
            for found_time in _TIME_RE.finditer(field):
                if not _grounded(found_time.group(0), source_norm) and fail(
                    i, "R11", f"deadline: {found_time.group(0)}"
                ):
                    return violations
        key = _norm_key(action)
        if key in seen_rows and fail(i, "R12", action):
            return violations
        seen_rows.setdefault(key, i)
        if (
            allowed_skill_keys
            and skill_key
            and skill_key not in allowed_skill_keys
            and fail(i, "SK", skill_key)
        ):
            return violations

    # R13 is per-milestone: it needs the description and the rows in hand,
    # because it is the rule that fixes the duplication defect.
    desc = _norm(milestone_description)
    if desc:
        if _norm(evidence) and _norm_key(desc) == _norm_key(evidence):
            if fail(-1, "R13", desc):
                return violations
        for row in rows:
            action = _row_fields(row)[0]
            if (
                _norm_key(desc) == _norm_key(action)
                or _jaccard(desc, action) >= ECHO_OVERLAP_MAX
            ) and fail(-1, "R13", action):
                return violations
    return violations
