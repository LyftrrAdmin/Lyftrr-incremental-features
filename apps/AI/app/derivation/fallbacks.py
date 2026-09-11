"""Deterministic fallbacks when LLM derivation fails."""

from __future__ import annotations

from typing import Any

from ..services.skills.loader import lookup_skill_key
from .schemas import ActionDetail, MilestoneSkillOutcome, TaggedActivity
from .validation import (
    DETAIL_MAX_LEN,
    GAIN_MAX_LEN,
    clip_row,
    is_banned_only,
    normalize_proficiency_target,
    split_undertakings,
    to_imperative,
    to_noun_phrase,
)


def _stage_skill_candidates(stage: dict[str, Any]) -> list[tuple[str, str]]:
    """Return (skill_key, proficiency_hint) from stage skills_to_acquire."""
    out: list[tuple[str, str]] = []
    for item in stage.get("skills_to_acquire") or []:
        if not isinstance(item, dict):
            continue
        key = lookup_skill_key(
            str(item.get("skill_key") or item.get("skill_name") or item.get("skill") or "")
        )
        if not key:
            continue
        hint = str(item.get("proficiency_target") or item.get("proficiency_level") or "")
        out.append((key, hint))
    return out


def fallback_milestone_skills(
    stage: dict[str, Any],
    *,
    max_skills: int = 3,
) -> list[MilestoneSkillOutcome]:
    """Map stage skills_to_acquire onto a milestone when LLM derivation fails."""
    candidates = _stage_skill_candidates(stage)
    if not candidates:
        return []
    out: list[MilestoneSkillOutcome] = []
    seen: set[str] = set()
    for key, hint in candidates:
        if key in seen:
            continue
        seen.add(key)
        out.append(
            MilestoneSkillOutcome(
                skill_key=key,
                proficiency_target=normalize_proficiency_target(hint),
            )
        )
        if len(out) >= max_skills:
            break
    return out


def fallback_tagged_activities(
    actions: list[str],
    milestone_skills: list[MilestoneSkillOutcome],
    *,
    needs_review: bool = True,
) -> list[TaggedActivity]:
    """Assign all activities to the milestone's first skill."""
    if not actions or not milestone_skills:
        return []
    default_key = milestone_skills[0].skill_key
    return [
        TaggedActivity(
            action=text[:500],
            skill_key=default_key,
            needs_review=needs_review,
        )
        for text in actions
        if str(text).strip()
    ]


def _pick_details(
    pool: list[str],
    own: set[str],
    issued: set[str],
    issued_pairs: set[frozenset[str]],
) -> list[str]:
    """Two sub-points for one fallback row, and not the pair a sibling got.

    Unissued fragments first, so a milestone with prose from several skills
    spreads it out instead of printing one pair under every row. When the pool
    runs dry - which a single-skill milestone does after two or three rows -
    one slot may overlap a sibling row, because a row sharing *one* sub-point
    is a much smaller defect than a row with nothing under it. What must never
    repeat is the whole pair: that is the reported defect.

    R8 wants 2-4 lines, so a row that cannot reach two gets none. That rule
    predates this change and still holds; needs_review already marks every
    fallback row.
    """
    usable = [d for d in pool if d.lower() not in own]
    picked = [d for d in usable if d.lower() not in issued][:2]
    if len(picked) < 2:
        for extra in usable:
            if len(picked) == 2:
                break
            if extra.lower() in {p.lower() for p in picked}:
                continue
            trial = frozenset({*(p.lower() for p in picked), extra.lower()})
            if len(trial) == 2 and trial in issued_pairs:
                continue
            picked = [*picked, extra]
    if len(picked) < 2:
        return []
    if frozenset(d.lower() for d in picked) in issued_pairs:
        return []
    return picked


def _gain_text(skill_name: str, target: str, evidence: str) -> str:
    lowered = f"{evidence[0].lower()}{evidence[1:]}" if evidence else ""
    return f"{skill_name} at {target} level, evidenced by {lowered}"


#: How many words of the row to name in its outcome line. Enough to identify
#: the row, few enough that R10 - which rejects a gain overlapping its row by
#: half - still passes on a long row.
_GAIN_EVIDENCE_WORDS = 4


def _compose_gain(
    action: str,
    skill_name: str,
    target: str,
    detail: str,
    used: set[str],
) -> str:
    """The outcome line for one fallback row.

    This replaced a three-entry lookup keyed on the proficiency target. Since
    every row in a milestone shares one target, that lookup printed one
    identical sentence under every row of every milestone in
    `my_docs/MilestoneImprovements/imagerrors/MilestoneOutput/`. A line that
    identical reads as a stub and tells the Riser nothing.

    Composed per row instead, from the two concrete things to hand: the skill
    being built and a short slice of this row. Both come from the catalog, so
    R11 can ground them, and the slice is short so the overlap with the row
    stays under the R10 ceiling. ``used`` carries the lines already issued in
    this milestone, because two rows may legitimately share a first sub-point
    once the detail pool starts overlapping - and two rows must not share an
    outcome line.

    The bar here is deliberately *not identical down the column* rather than
    *as good as an authored line*. This is still the fallback.
    """
    noun = to_noun_phrase(action) or action
    words = noun.split()
    candidates = [
        " ".join(words[:_GAIN_EVIDENCE_WORDS]),
        detail,
        noun,
    ]
    for candidate in candidates:
        if not candidate:
            continue
        text = clip_row(_gain_text(skill_name, target, candidate), GAIN_MAX_LEN)
        if text not in used:
            return text
    return clip_row(_gain_text(skill_name, target, noun), GAIN_MAX_LEN)


def fallback_action_rows(
    stage: dict[str, Any],
    milestone: dict[str, Any],
    milestone_skills: list[MilestoneSkillOutcome],
    *,
    index: int = 0,
) -> list[TaggedActivity]:
    """Deterministic action rows for when authoring is unavailable.

    Same split-and-verb-prefix projection the catalog mapper uses, plus two
    detail lines taken from the stage skills' ``how_to_acquire`` prose and an
    outcome line composed per row. Both are drawn per row rather than shared,
    because one pair of sub-points and one gain sentence repeated down the
    whole column is what made a fallback recognisable as a fallback. Never raises and never returns fewer than two rows for
    input that produced two before, because it is the floor the whole feature
    rests on: the worst case has to stay usable.

    Every row is flagged ``needs_review`` - these rows are a safety net, not
    authored content.
    """
    try:
        return _fallback_action_rows_inner(stage, milestone, milestone_skills, index)
    except Exception:  # pragma: no cover - the floor must never raise
        action = str((milestone or {}).get("milestone") or "this milestone").strip()
        key = milestone_skills[0].skill_key if milestone_skills else ""
        if not key:
            return []
        return [
            TaggedActivity(
                action=clip_row(f"Deliver one artefact that proves: {action}") or "Review progress",
                skill_key=key,
                needs_review=True,
            ),
            TaggedActivity(
                action="Review progress with a senior peer",
                skill_key=key,
                needs_review=True,
            ),
        ]


def _fallback_action_rows_inner(
    stage: dict[str, Any],
    milestone: dict[str, Any],
    milestone_skills: list[MilestoneSkillOutcome],
    index: int,
) -> list[TaggedActivity]:
    if not milestone_skills:
        return []
    skills_raw = [s for s in (stage.get("skills_to_acquire") or []) if isinstance(s, dict)]
    chosen = skills_raw[index % len(skills_raw)] if skills_raw else {}
    how_to = str(chosen.get("how_to_acquire") or "")

    # Detail lines come from the same prose the rows do, so the leading
    # imperative has to go: a detail is scope, not a task (R7).
    #
    # The pool draws on EVERY stage skill, not just the one this milestone's
    # rows came from. With one skill the rows consume all of its prose and the
    # pool empties, which is how a milestone ends up with no detail lines at
    # all - see the per-row exclusion below.
    detail_pool: list[str] = []
    for skill in skills_raw or [chosen]:
        prose = str(skill.get("how_to_acquire") or "")
        for fragment in split_undertakings(prose):
            text = clip_row(to_noun_phrase(fragment), DETAIL_MAX_LEN)
            if text and text.lower() not in {d.lower() for d in detail_pool}:
                detail_pool.append(text)

    rows: list[str] = []
    seen: set[str] = set()

    def add(text: str) -> None:
        cleaned = clip_row(text)
        if not cleaned or len(cleaned.split()) < 2 or is_banned_only(cleaned):
            return
        if cleaned.lower() in seen:
            return
        seen.add(cleaned.lower())
        rows.append(cleaned)

    for fragment in split_undertakings(str(milestone.get("evidence") or "")):
        add(to_imperative(fragment, default_verb="publish"))
    for fragment in split_undertakings(how_to):
        add(to_imperative(fragment, default_verb="complete"))

    name = str(milestone.get("milestone") or milestone.get("name") or "").strip()
    if name and len(rows) < 2:
        add(f"Deliver one artefact that proves: {name}")
    if len(rows) < 2:
        add("Review progress with a senior peer")

    target = str(milestone_skills[0].proficiency_target)
    default_key = milestone_skills[0].skill_key
    skill_name = str(chosen.get("skill_name") or "").strip() or "this skill"

    # A fragment issued to one row is withdrawn from the pool, so two rows in
    # the same milestone do not show the same sub-points. Before this, every
    # row sliced `detail_pool[:2]` and the panel repeated one pair down the
    # whole column - the defect reported from
    # `my_docs/MilestoneImprovements/imagerrors/MilestoneOutput/1.png`.
    issued: set[str] = set()
    issued_pairs: set[frozenset[str]] = set()
    used_gains: set[str] = set()

    out: list[TaggedActivity] = []
    for i, action in enumerate(rows[:8]):
        # Exclusion is per row, not global: a detail must not repeat the row it
        # sits under, but the same phrase is useful under a different row. The
        # comparison is on the noun phrase too, so the row "Complete Designing
        # Data-Intensive Applications" still excludes the detail "Designing
        # Data-Intensive Applications" beneath it.
        own = {action.lower(), to_noun_phrase(action).lower()}
        details = _pick_details(detail_pool, own, issued, issued_pairs)
        issued.update(d.lower() for d in details)
        if details:
            issued_pairs.add(frozenset(d.lower() for d in details))
        gain = _compose_gain(
            action, skill_name, target, details[0] if details else "", used_gains
        )
        used_gains.add(gain)
        out.append(
            TaggedActivity(
                action=action[:500],
                skill_key=default_key,
                needs_review=True,
                details=[ActionDetail(text=d) for d in details if len(d) >= 3],
                gain=gain,
            )
        )
        del i
    return out
