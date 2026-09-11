"""LLM authoring of milestone action rows, with a hard content gate.

The catalog stores a milestone's proof (``evidence``) and a stage skill's
how-to prose, both written for other purposes. Projecting either into a
checklist is what made the rows read as reports rather than as work. This
module asks a model to author the rows instead, and then refuses to return any
row that fails the content rules - so a violating row cannot reach the
database, and the worst case is the deterministic fallback rather than a
confident lie.

Mirrors ``activity_tagging.tag_activities_with_skills``: same provider, same
mock-provider short circuit, same emit_json telemetry, plus one retry because
content rules are more brittle than skill-key validation.

Spec: .claude/specs/milestone_improvements/Phase1/02.action-content-model.md
sections 6.4 (prompt) and 6.5 (ladder).
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..services.json_extract import extract_json_object
from .fallbacks import fallback_action_rows
from .prompts import ACTION_AUTHORING_SYSTEM
from .schemas import ActionDetail, MilestoneSkillOutcome, TaggedActivity
from .validation import (
    ACTION_MAX_LEN,
    DETAILS_MAX,
    DETAILS_MIN,
    RowViolation,
    _norm_key,
    clip_row,
    severity_of,
    to_imperative,
    split_undertakings,
    to_noun_phrase,
    validate_action_rows,
)

log = logging.getLogger("app.derivation.action_authoring")

#: Below this many surviving rows a partial pass is not worth keeping, so the
#: prompt is retried with the violated rules named. Also the personalisation
#: floor: fewer than three rows is the coarse-progress defect coming back.
MIN_SURVIVING_ROWS = 3
MAX_ROWS = 7


@dataclass(frozen=True)
class AuthoredActions:
    """Rows plus the rewritten description, from one authoring call."""

    rows: list[TaggedActivity]
    description: str
    all_confident: bool
    #: How the rows were produced: "authored" (the model, clean first pass),
    #: "partial" (the model, after repair and/or a dropped row) or "fallback"
    #: (the deterministic template). Additive with a default, so a caller that
    #: predates it keeps working - but without it "partial" and "fallback" are
    #: indistinguishable from outside, since both are all_confident=False with
    #: rows flagged for review, and the eval harness cannot compute a fallback
    #: rate at all. That is why a 75% fallback rate shipped unnoticed.
    provenance: str = "authored"


def action_source_text(stage: dict[str, Any], milestone: dict[str, Any]) -> str:
    """Everything a row is allowed to be grounded in (spec 02 section 5.4).

    Catalog content only. No Riser name, email, employer or free-text profile
    field is reachable from here - which is both the privacy requirement (N4)
    and what makes the authoring cache shareable between Risers (D5).
    """
    parts = [
        str(milestone.get("milestone") or milestone.get("name") or ""),
        str(milestone.get("evidence") or ""),
        str(milestone.get("how_to_achieve") or milestone.get("recommended_action") or ""),
        str(milestone.get("description") or ""),
        str(stage.get("title") or ""),
        str(stage.get("objective") or ""),
    ]
    for skill in stage.get("skills_to_acquire") or []:
        if isinstance(skill, dict):
            parts.extend(
                [
                    str(skill.get("skill_name") or ""),
                    str(skill.get("how_to_acquire") or ""),
                    str(skill.get("skill_category") or ""),
                ]
            )
    return " ".join(p for p in parts if p)


def _user_payload(
    stage: dict[str, Any],
    milestone: dict[str, Any],
    derived_skills: list[MilestoneSkillOutcome],
) -> str:
    stage_skills = [
        {
            "skillKey": str(s.get("skill_key") or s.get("skill_name") or ""),
            "skillName": str(s.get("skill_name") or ""),
            "howToAcquire": str(s.get("how_to_acquire") or ""),
        }
        for s in (stage.get("skills_to_acquire") or [])
        if isinstance(s, dict)
    ]
    lines = [
        f"Milestone: {milestone.get('milestone') or milestone.get('name') or ''}",
        f"What completion looks like: {milestone.get('evidence') or ''}",
        "How it is typically achieved: "
        f"{milestone.get('how_to_achieve') or milestone.get('recommended_action') or ''}",
        f"Stage objective: {stage.get('objective') or ''}",
        "Stage skills available to reference:",
        json.dumps(stage_skills, indent=2),
        "Milestone derived skills:",
        json.dumps(
            [
                {"skillKey": s.skill_key, "proficiencyTarget": s.proficiency_target}
                for s in derived_skills
            ],
            indent=2,
        ),
    ]
    return "\n".join(lines)


def _retry_note(violations: list[RowViolation]) -> str:
    """Name the rules that failed, and the strings that failed them.

    Only the blocking ones, when there are any. Spending a second model call
    to complain about a flag-tier rule on a row we have already decided to
    keep buys nothing. When nothing blocked - the answer was simply too short
    - every violation is named, because then the row count is the problem and
    the model needs the whole picture.
    """
    blocking = [v for v in violations if severity_of(v.rule_id) == "block"]
    violations = blocking or violations
    seen: set[tuple[str, str]] = set()
    lines = ["Your previous answer broke these rules. Fix them and return the whole JSON again:"]
    for v in violations:
        key = (v.rule_id, v.offending)
        if key in seen:
            continue
        seen.add(key)
        lines.append(f"- rule {v.rule_id} on: {v.offending}")
        if len(lines) > 21:
            break
    return "\n".join(lines)


def _parse_rows(
    raw: object,
    *,
    default_skill_key: str,
    allowed_keys: set[str],
) -> list[TaggedActivity]:
    """Structural parse only. Content rules are checked separately."""
    if not isinstance(raw, list):
        raise ValueError("missing rows array")
    out: list[TaggedActivity] = []
    for item in raw[:MAX_ROWS]:
        if not isinstance(item, dict):
            continue
        action = str(item.get("action") or "").strip()
        if not action:
            continue
        details_raw = item.get("details")
        details: list[ActionDetail] = []
        if isinstance(details_raw, list):
            for d in details_raw[:4]:
                text = d.get("text") if isinstance(d, dict) else d
                text = str(text or "").strip()[:120]
                if len(text) >= 3:
                    details.append(ActionDetail(text=text))
        key = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        if key not in allowed_keys:
            key = default_skill_key
        gain = str(item.get("gain") or "").strip()[:200] or None
        out.append(
            TaggedActivity(
                action=action[:500],
                skill_key=key,
                needs_review=False,
                details=details,
                gain=gain,
            )
        )
    return out


def _check(
    rows: list[TaggedActivity],
    *,
    stage: dict[str, Any],
    milestone: dict[str, Any],
    description: str,
    allowed_keys: set[str],
) -> list[RowViolation]:
    return validate_action_rows(
        [
            {
                "action": r.action,
                "skillKey": r.skill_key,
                "details": [{"text": d.text} for d in r.details],
                "gain": r.gain,
            }
            for r in rows
        ],
        milestone_name=str(milestone.get("milestone") or milestone.get("name") or ""),
        milestone_description=description,
        source_text=action_source_text(stage, milestone),
        evidence=str(milestone.get("evidence") or ""),
        allowed_skill_keys=allowed_keys,
        report=True,
    )


def _fallback(
    stage: dict[str, Any],
    milestone: dict[str, Any],
    derived_skills: list[MilestoneSkillOutcome],
    index: int,
    *,
    reason: str,
) -> AuthoredActions:
    rows = fallback_action_rows(stage, milestone, derived_skills, index=index)
    emit_json(
        log,
        logging.INFO,
        "derivation.action_authoring.fallback",
        reason=reason,
        row_count=len(rows),
    )
    # No authored description in the fallback path: an empty description is
    # honest, and the panel omits the line. Echoing the evidence back is the
    # defect this work exists to remove.
    return AuthoredActions(
        rows=rows, description="", all_confident=False, provenance="fallback"
    )


def _as_scope(detail: str) -> str:
    """R7. Rewrite a detail line as scope rather than as an instruction."""
    return to_noun_phrase(detail.rstrip(" .")) or detail.rstrip(" .")


def _distinct(details: list[str]) -> list[str]:
    """R8. Drop repeats, keep order, keep at most DETAILS_MAX."""
    out: list[str] = []
    seen: set[str] = set()
    for text in details:
        key = _norm_key(text)
        if not text or key in seen:
            continue
        seen.add(key)
        out.append(text)
    return out[:DETAILS_MAX]


def _repair(
    rows: list[TaggedActivity],
    violations: list[RowViolation],
    *,
    stage: dict[str, Any],
    milestone: dict[str, Any],
    description: str,
    allowed_keys: set[str],
) -> tuple[list[TaggedActivity], list[RowViolation]]:
    """Rewrite what can be rewritten, instead of deleting the row.

    Three of the four measured defects are mechanical: a row packing two
    undertakings, a row a few characters too long, a sub-point phrased as an
    instruction. Every one of them has a deterministic fix this package already
    owns and tests - ``split_undertakings()``, ``clip_row()``,
    ``to_noun_phrase()`` - and using them turns a dropped row into a kept one.

    Runs **once**, never in a loop, and re-validates its own output: a repair
    that introduces a new violation must not be trusted just because it was
    well meant. Rules with no honest deterministic fix (R6 names nothing, R9
    has no gain to compose from, R5/R11 are safety) are left alone for the
    caller to tier.

    R13 is not handled here. It condemns the description rather than a row, and
    the ladder already clears the description before calling this.

    Returns the repaired rows and a freshly computed violation list.
    """
    broke_by_row: dict[int, set[str]] = {}
    for violation in violations:
        if violation.row_index >= 0:
            broke_by_row.setdefault(violation.row_index, set()).add(violation.rule_id)
    if not broke_by_row:
        return rows, violations

    repaired: list[TaggedActivity] = []
    for i, row in enumerate(rows):
        broke = broke_by_row.get(i, set())
        if not broke:
            repaired.append(row)
            continue

        details = [d.text for d in row.details]
        if "R7" in broke:
            details = [_as_scope(d) for d in details]
        if "R8" in broke or "R7" in broke:
            details = _distinct(details)

        action = row.action
        if "R3" in broke:
            action = clip_row(action, ACTION_MAX_LEN)

        fragments = [action]
        if "R2" in broke:
            # to_imperative() after the split, not instead of it: the split
            # keeps the connective ("then trace the slowest three calls") and
            # to_imperative() is the helper that drops it, recases the front
            # and only adds a verb when the fragment really lacks one.
            split = [
                clip_row(to_imperative(f), ACTION_MAX_LEN)
                for f in split_undertakings(action)
            ]
            fragments = [f for f in split if f] or [action]

        # A row is only worth emitting if it can carry its own DETAILS_MIN
        # distinct sub-points. Sharing one pair across two rows would satisfy
        # R8 - it checks within a row - and reintroduce the identical-
        # sub-points defect this whole change exists to remove. So the split
        # produces as many rows as the detail lines can support, and the
        # retry note still names R2 so the model can do better next attempt.
        per_row = DETAILS_MIN if len(fragments) > 1 else len(details)
        budget = max(1, len(details) // per_row) if per_row else 1
        emitted = fragments[: max(1, min(len(fragments), budget))]

        cursor = 0
        for position, fragment in enumerate(emitted):
            if position == len(emitted) - 1:
                slice_ = details[cursor:]
            else:
                slice_ = details[cursor : cursor + DETAILS_MIN]
            cursor += len(slice_)
            repaired.append(
                row.model_copy(
                    update={
                        "action": fragment,
                        "details": [ActionDetail(text=t) for t in slice_[:DETAILS_MAX]],
                    }
                )
            )

    # R12. Splitting can create a duplicate, so dedupe after the rewrites
    # rather than before them.
    deduped: list[TaggedActivity] = []
    seen_actions: set[str] = set()
    for row in repaired:
        key = _norm_key(row.action)
        if key in seen_actions:
            continue
        seen_actions.add(key)
        deduped.append(row)

    return deduped, _check(
        deduped,
        stage=stage,
        milestone=milestone,
        description=description,
        allowed_keys=allowed_keys,
    )


async def author_action_rows(
    milestone: dict[str, Any],
    stage: dict[str, Any],
    derived_skills: list[MilestoneSkillOutcome],
    *,
    index: int = 0,
) -> AuthoredActions:
    """Author 3-7 verb-first rows with detail lines and a gain line.

    Falls back to the deterministic projection on a mock provider, on any
    exception, and when a retry still cannot produce enough valid rows.
    """
    if not derived_skills:
        return AuthoredActions(
            rows=[], description="", all_confident=False, provenance="fallback"
        )

    allowed_keys = {s.skill_key for s in derived_skills}
    default_key = sorted(allowed_keys)[0]
    settings = get_settings()
    if (settings.llm_chat_provider or "mock").lower() == "mock":
        return _fallback(stage, milestone, derived_skills, index, reason="mock_provider")

    messages = [
        {"role": "system", "content": ACTION_AUTHORING_SYSTEM},
        {"role": "user", "content": _user_payload(stage, milestone, derived_skills)},
    ]

    try:
        chat = get_chat_provider()
        for attempt in (1, 2):
            text = await chat.complete(messages, temperature=0.2)
            raw = extract_json_object(text)
            if not isinstance(raw, dict):
                raise ValueError("authoring response was not an object")
            description = str(raw.get("description") or "").strip()[:500]
            rows = _parse_rows(
                raw.get("rows"),
                default_skill_key=default_key,
                allowed_keys=allowed_keys,
            )
            violations = _check(
                rows,
                stage=stage,
                milestone=milestone,
                description=description,
                allowed_keys=allowed_keys,
            )
            if not violations:
                emit_json(
                    log,
                    logging.INFO,
                    "derivation.action_authoring.ok",
                    row_count=len(rows),
                    violation_count=0,
                    attempt=attempt,
                )
                return AuthoredActions(rows=rows, description=description, all_confident=True)

            # A milestone-level R13 failure condemns the description, not the
            # rows, so drop the description and keep judging rows on their own.
            if any(v.rule_id == "R13" for v in violations):
                description = ""

            # Fix what is mechanically fixable before deciding what to drop.
            # Then only a safety violation costs a row: a disliked leading verb
            # and an invented salary figure used to have identical
            # consequences, which is how 16 of 25 authored rows were discarded
            # across the four measured personas.
            repaired_count = len(rows)
            rows, violations = _repair(
                rows,
                violations,
                stage=stage,
                milestone=milestone,
                description=description,
                allowed_keys=allowed_keys,
            )
            repaired_count = len(rows) - repaired_count

            blocked = {
                v.row_index
                for v in violations
                if v.row_index >= 0 and severity_of(v.rule_id) == "block"
            }
            # Anything still failing a rule after the repair pass ships, but a
            # human sees it. That is the point of the flag tier.
            reviewable = {
                v.row_index for v in violations if v.row_index >= 0
            } - blocked
            survivors = [r for i, r in enumerate(rows) if i not in blocked]
            if len(survivors) >= MIN_SURVIVING_ROWS:
                for i, row in enumerate(rows):
                    if i in reviewable:
                        row.needs_review = True
                emit_json(
                    log,
                    logging.WARNING,
                    "derivation.action_authoring.partial",
                    row_count=len(survivors),
                    dropped=len(blocked),
                    repaired=repaired_count,
                    flagged=len(reviewable),
                    violation_count=len(violations),
                    rules=sorted({v.rule_id for v in violations}),
                    blocking_rules=sorted(
                        {
                            v.rule_id
                            for v in violations
                            if severity_of(v.rule_id) == "block"
                        }
                    ),
                    attempt=attempt,
                )
                return AuthoredActions(
                    rows=survivors,
                    description=description,
                    all_confident=False,
                    provenance="partial",
                )

            if attempt == 1:
                messages = [*messages, {"role": "user", "content": _retry_note(violations)}]
                continue

            emit_json(
                log,
                logging.WARNING,
                "derivation.action_authoring.retry_exhausted",
                surviving=len(survivors),
                violation_count=len(violations),
                rules=sorted({v.rule_id for v in violations}),
                blocking_rules=sorted(
                    {
                        v.rule_id
                        for v in violations
                        if severity_of(v.rule_id) == "block"
                    }
                ),
            )
    except Exception as exc:
        log.warning("derivation.action_authoring.failed err=%s", exc)
        return _fallback(stage, milestone, derived_skills, index, reason="exception")

    return _fallback(stage, milestone, derived_skills, index, reason="retry_exhausted")
