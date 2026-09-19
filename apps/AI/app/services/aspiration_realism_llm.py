"""Aspiration realism, decided by the LLM with the existing logic as input.

See ``docs/realism-llm-decision-spec.md``. The short version:

The three dimensions the deterministic scorer weighs -- timeline fit,
advancement pace, domain difficulty -- are the right dimensions. Every constant
that turns them into a decision (the 0.45/0.35/0.20 weights, the < 40 trigger,
the seven-band score ladders, the 30-point resolution penalty, the 24
months-per-level estimate) was chosen by hand and has never been calibrated
against outcome data. Worse, when a role does not resolve the scorer substitutes
a constant for the missing measurement, and one of those substitutions points
the wrong way: two roles the taxonomy cannot place get ``level_distance = 0``,
which hits the ``level_distance <= 0`` branch of ``_level_pace_score`` and
returns **90** on the leg that exists to catch overreach. An unrealistic goal
between two unknown roles therefore scores ~46 -- above the 40 trigger -- and
never fires a reality check at all.

So the decision moves to the model, and the existing logic becomes an input
supplier:

* **Raw measurements, never scored ones.** ``pace_score = 18`` already has the
  arbitrary bands baked in; forwarding it would keep the guesses in the loop
  *and* add a model call. What goes in the prompt is the seniority ranks, the
  gap between them, the stated months, and the catalog's own
  ``total_duration_months_min/max`` from a row that actually matched.
* **An unresolvable input is absent from the prompt, never defaulted.** That is
  the whole of Sec 1.2: there is no constant standing in for a measurement that
  could not be taken, so there is no wrong-pointing constant either.
* **The deterministic scorer stays** as the failure floor (LLM error, timeout,
  schema exhaustion, no real provider configured) and as the source of every
  field the verdict does not speak to. It is a degraded floor, not an inverted
  answer: failing open would show an unrealistic roadmap as achievable, failing
  closed would block a legitimate goal.

Sync or async: ``assess_aspiration_realism`` stays **synchronous** and this is
an async layer on top of it, rather than the function itself becoming async.
Making it async would push ``await`` into every caller and every test for the
sake of a path that, by design, is skipped whenever the LLM is unavailable --
and it would bury the deterministic fallback inside a coroutine, so the floor
could no longer be exercised without an event loop. The three production call
sites are already ``async``; they gain one ``await`` each.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)

from ..config import Settings, get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..schemas import TrajectorySearchItem
from .aspiration_realism import (
    _doc_duration_months,
    _is_usable_nearer_step,
    _normalize_title_for_comparison,
    _pick_grounding_item,
    _titles_effectively_equal,
    assess_aspiration_realism,
    format_months_as_timeline_label,
    parse_timeline_to_months,
)
from .bff_trajectory_catalog import ProfileFields, resolve_roles_for_profile
from .json_extract import extract_json_object
from .llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)
from .taxonomy.loader import lookup_level
from .taxonomy.types import ResolvedRoles

log = logging.getLogger("app.aspiration_realism_llm")

#: Bumped whenever ``_SYSTEM`` or the rendered input block changes shape. It is
#: part of the cache primary key, so a bump invalidates by construction rather
#: than by a manual purge.
PROMPT_VERSION = "v2"  # v2 adds nearer_role_months_min/max (019)


# --------------------------------------------------------------------------
# Cache key
# --------------------------------------------------------------------------


def timeline_band(months: Optional[int]) -> str:
    """Coarse band for the cache key.

    Deliberately coarse. Keyed on the exact month count, "2 years" and "24
    months" would be one shape but "23 months" a second, and the cache would
    approach one call per request -- which is the thing it exists to prevent.
    The bands are wide enough that a shape recurs across Risers and narrow
    enough that they never straddle a plausible verdict boundary.
    """
    if months is None:
        return "unstated"
    m = int(months)
    if m <= 6:
        return "0-6m"
    if m <= 12:
        return "7-12m"
    if m <= 24:
        return "13-24m"
    if m <= 48:
        return "25-48m"
    if m <= 96:
        return "49-96m"
    return "97m+"


# Both normalized titles sit in migration 018's btree PRIMARY KEY. A btree index
# tuple cannot exceed 2704 bytes, so two uncapped titles totalling more than that
# make the INSERT raise -- and `_cache_put`'s blanket `except` swallows it, leaving
# an LLM round trip on every single request for that title shape, forever, with no
# error surfaced. 200 characters is the cap migration 020 already uses for the
# adjudication cache key; keep the two in step.
MAX_TITLE_CHARS = 200


@dataclass(frozen=True)
class RealismCacheKey:
    normalized_current_title: str
    normalized_target_title: str
    timeline_band: str
    prompt_version: str = PROMPT_VERSION


def cache_key_for(profile: ProfileFields, stated_months: Optional[int]) -> RealismCacheKey:
    return RealismCacheKey(
        normalized_current_title=_normalize_title_for_comparison(profile.current_role or "")[
            :MAX_TITLE_CHARS
        ],
        normalized_target_title=_normalize_title_for_comparison(profile.target_role or "")[
            :MAX_TITLE_CHARS
        ],
        timeline_band=timeline_band(stated_months),
    )


# --------------------------------------------------------------------------
# Inputs -- raw measurements, omitted when they cannot be taken
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class RealismInputs:
    """Every field is optional and ``None`` means **omit from the prompt**.

    Nothing here is a default, an estimate or a placeholder. That is the point:
    a missing measurement must reach the model as a missing measurement.
    """

    current_title: str = ""
    target_title: str = ""
    current_level_id: Optional[str] = None
    current_seniority_rank: Optional[int] = None
    target_level_id: Optional[str] = None
    target_seniority_rank: Optional[int] = None
    seniority_gap: Optional[int] = None
    stated_timeline_months: Optional[int] = None
    catalog_typical_months_min: Optional[int] = None
    catalog_typical_months_max: Optional[int] = None
    cross_track: Optional[bool] = None
    years_experience: Optional[int] = None
    years_experience_band: Optional[str] = None
    industry: Optional[str] = None
    mappable_rungs: Tuple[str, ...] = ()
    grounding: str = ""


MAX_MAPPABLE_RUNGS = 10


def mappable_rungs(roles: ResolvedRoles) -> Tuple[str, ...]:
    """Curated rungs that lie between the start and the target, if any resolved.

    Measured live: for ``Junior Software Engineer -> Chief Technology Officer``
    the model's nearer role was "Tech Lead" -- a defensible answer, and one the
    taxonomy cannot place. Since bfb7dbe a nearer role that does not resolve
    cannot carry the card re-target, so the Riser was told to aim at Tech Lead
    above an 81% best match for the CTO goal just called unrealistic: the exact
    self-contradiction that change fixed.

    The cure is vocabulary, not pressure. Nothing in the prompt said which
    titles the product can map, so this hands over the rungs that sit on the
    way and leaves the judgement alone -- the model may still name something
    else, and a pair where neither leg resolves (the Sec 1.2 case) gets no list
    at all, which is correct: there is nothing to offer and nothing to imply.
    """
    from .aspiration_realism import _levels_on_track
    from .movement_classify import level_seniority

    start, target = roles.start, roles.target
    out: List[str] = []
    seen: set[str] = set()

    # Order by seniority_rank, NEVER by LevelRecord.ordinal. On a synthesized
    # ladder ordinal is an allocation counter in synthesis insertion order
    # (synthetic_level_writer._allocate_ordinal), so comparing it misorders the
    # ladder -- and this function exists precisely for the unresolvable-target
    # case that lands on synthesized ladders. The prompt tells the model to
    # PREFER a rung from this list, so a mis-ordered list steers it to a wrong
    # rung. A level whose rank is unknown is skipped, the same degradation rule
    # the movement filters apply: no seniority evidence never stands in for
    # some.
    target_rank = level_seniority(target)
    start_rank = level_seniority(start)

    def add(levels: Sequence[Any]) -> None:
        # Sorted by seniority too: `out` is truncated to MAX_MAPPABLE_RUNGS, so
        # the order decides WHICH rungs the model is offered, not just how they
        # read. _levels_on_track returns ordinal order.
        for lv in sorted(levels, key=lambda l: (level_seniority(l) or 0)):
            title = str(lv.canonical_title or "").strip()
            key = title.lower()
            if not title or key in seen:
                continue
            seen.add(key)
            out.append(title)

    if target is not None:
        # The target's OWN track only. A promotion on an unrelated track brings
        # nobody closer to the stated aspiration -- the point
        # _near_term_entry_points_on_target_track already makes -- and since
        # bfb7dbe it is worse than useless: the cards get re-scored against the
        # nearer goal, so an off-track suggestion turns every card into
        # tier=different_track. Measured: offering the IC ladder alongside the
        # management one for Junior SWE -> CTO got "Senior Software Engineer"
        # back and collapsed the S3 card set from 50%/31% to 31%/0%.
        on_target_track = [
            lv
            for lv in _levels_on_track(target.track_id)
            if level_seniority(lv) is not None
            and target_rank is not None
            and level_seniority(lv) < target_rank
        ]
        if start is not None and start.track_id == target.track_id:
            on_target_track = [
                lv
                for lv in on_target_track
                if start_rank is not None and level_seniority(lv) > start_rank
            ]
        add(on_target_track)
    elif start is not None:
        # The target did not resolve, so the track it belongs to is unknown and
        # the current ladder is the only thing the taxonomy can speak about.
        add(
            [
                lv
                for lv in _levels_on_track(start.track_id)
                if level_seniority(lv) is not None
                and start_rank is not None
                and level_seniority(lv) > start_rank
            ]
        )
    return tuple(out[:MAX_MAPPABLE_RUNGS])


def build_realism_inputs(
    profile: ProfileFields,
    roles: ResolvedRoles,
    catalog_items: Sequence[TrajectorySearchItem],
    *,
    grounding: str = "",
) -> RealismInputs:
    """Collect what is actually known. No substitutions.

    ``catalog_typical_months_*`` comes only from a catalog row that genuinely
    matched (``_pick_grounding_item``) -- never from
    ``_estimate_months_from_levels`` and never from the 120-180 flat guess for
    executive-sounding titles, both of which are the invented constants this
    change exists to stop treating as data.
    """
    start, target = roles.start, roles.target

    seniority_gap: Optional[int] = None
    if (
        start is not None
        and target is not None
        and start.seniority_rank is not None
        and target.seniority_rank is not None
    ):
        seniority_gap = int(target.seniority_rank) - int(start.seniority_rank)

    cross_track: Optional[bool] = None
    if start is not None and target is not None:
        cross_track = start.track_id != target.track_id

    catalog_min: Optional[int] = None
    catalog_max: Optional[int] = None
    grounding_item = _pick_grounding_item(list(catalog_items or []), roles)
    if grounding_item is not None:
        catalog_min, catalog_max = _doc_duration_months(dict(grounding_item.document or {}))

    band = None
    raw = profile.raw_profile or {}
    if isinstance(raw, dict):
        band = str(raw.get("years_experience_band") or "").strip() or None

    return RealismInputs(
        current_title=(profile.current_role or "").strip(),
        target_title=(profile.target_role or "").strip(),
        current_level_id=start.level_id if start is not None else None,
        current_seniority_rank=start.seniority_rank if start is not None else None,
        target_level_id=target.level_id if target is not None else None,
        target_seniority_rank=target.seniority_rank if target is not None else None,
        seniority_gap=seniority_gap,
        stated_timeline_months=parse_timeline_to_months(profile.target_timeline),
        catalog_typical_months_min=catalog_min,
        catalog_typical_months_max=catalog_max,
        cross_track=cross_track,
        years_experience=(
            int(profile.years_experience) if profile.years_experience is not None else None
        ),
        years_experience_band=band,
        industry=(profile.industry or "").strip() or None,
        mappable_rungs=mappable_rungs(roles),
        grounding=grounding or "",
    )


def render_inputs_block(inputs: RealismInputs) -> str:
    """Render only what is known.

    A line is emitted if and only if the measurement exists. There is no
    "unknown" line: an absent fact must be absent, not asserted as unknown and
    then quietly reasoned about as if it were zero.
    """
    lines: List[str] = [
        f"Current role (as stated): {inputs.current_title or 'unstated'}",
        f"Target role (as stated): {inputs.target_title or 'unstated'}",
    ]

    def add(label: str, value: Any) -> None:
        if value is None:
            return
        lines.append(f"{label}: {value}")

    add("Current role resolved to taxonomy level", inputs.current_level_id)
    add("Current role seniority rank (1-8 band)", inputs.current_seniority_rank)
    add("Target role resolved to taxonomy level", inputs.target_level_id)
    add("Target role seniority rank (1-8 band)", inputs.target_seniority_rank)
    add("Seniority gap between them (band units)", inputs.seniority_gap)
    add("Stated timeline (months)", inputs.stated_timeline_months)
    add(
        "Typical duration of this transition from comparable catalog paths (months, min)",
        inputs.catalog_typical_months_min,
    )
    add(
        "Typical duration of this transition from comparable catalog paths (months, max)",
        inputs.catalog_typical_months_max,
    )
    if inputs.cross_track is not None:
        lines.append(
            "Crosses into a different professional track: "
            + ("yes" if inputs.cross_track else "no")
        )
    add("Years of experience (band)", inputs.years_experience_band)
    if inputs.years_experience_band is None:
        add("Years of experience (approximate)", inputs.years_experience)
    add("Industry", inputs.industry)
    if inputs.mappable_rungs:
        lines.append(
            "Rungs on the way that this product can already map to a concrete path: "
            + ", ".join(inputs.mappable_rungs)
        )

    block = "\n".join(lines)
    if inputs.grounding.strip():
        block += "\n\nWeb grounding on the target role:\n" + inputs.grounding.strip()
    return block


_SYSTEM = """You judge whether a person's stated career goal is achievable in the timeline they
stated, and if it is not, you name a nearer role to aim at instead.

You are given raw measurements, not scores. Some of them will be MISSING. A measurement that is
absent could not be taken -- the role is outside the curated taxonomy, or no comparable path was
found. Absent is not zero and not "no distance to travel": reason from the role titles themselves
and from any web grounding given, and say so through a lower confidence. Never assume a transition
is small merely because its size could not be measured.

Judge on three things and nothing else:
1. TIMELINE FIT -- how long this transition actually takes people, against the months stated.
2. ADVANCEMENT PACE -- how many levels of seniority the move spans, against the months stated.
3. DOMAIN DIFFICULTY -- whether it crosses into a different field, profession, or licence/
   credential regime, and what that costs in time.

Return ONLY this JSON object and nothing else:
{"realistic": true|false,
 "typical_months_min": <integer>,
 "typical_months_max": <integer>,
 "nearer_role": "<a real job title>" or null,
 "nearer_role_months_min": <integer> or null,
 "nearer_role_months_max": <integer> or null,
 "confidence": "low"|"medium"|"high"}

Rules:
- "typical_months_min"/"typical_months_max": how long this transition takes people who make it,
  ignoring the stated timeline. Always give both.
- "nearer_role_months_min"/"nearer_role_months_max": how long it takes to reach "nearer_role"
  FROM THE CURRENT ROLE -- not to reach the stated target. Give both whenever "nearer_role" is set,
  and null when it is null. This is the whole point of suggesting a nearer step, so it must be
  SHORTER than "typical_months_min"/"typical_months_max": if the step you are naming takes just as
  long as the full goal, it is not a nearer step and you should name a closer one instead.
- "realistic" is true when a motivated person in this situation has a genuine chance of reaching
  the STATED target within the STATED timeline. It is false when the stated timeline is a small
  fraction of the typical duration, when the move spans several seniority levels far faster than
  people advance, or when it requires years of training, licensing or re-qualification that do not
  fit.
- "nearer_role" must be null when "realistic" is true.
- "nearer_role" must be a real, specific job title when "realistic" is false. It must be a genuine
  step FROM the current role TOWARD the stated target -- in the target's field when the move is a
  field change, on the rung the target's ladder actually runs through when it is a promotion --
  and reachable within roughly the stated timeline.
- "nearer_role" must NOT be the stated target itself, and must NOT be a rephrasing of the CURRENT
  role. Adding or removing a seniority word is a rephrasing, not a step: for a "Junior Accountant"
  aiming at "Chief Financial Officer", "Accountant" is not an answer -- name the rung that is
  actually on the way, such as "Finance Manager". Do not return a vague placeholder ("your next
  role", "a more senior position", "N/A") either.
- When a list of rungs "this product can already map to a concrete path" is given, PREFER one of
  those titles for "nearer_role" if one genuinely fits -- a suggestion off that list can be turned
  into a real plan, one off it cannot. It is a preference, not a constraint: if none of them is
  honestly the right next step, name the right one anyway. It must never change your "realistic"
  judgement.
- "confidence" is "high" only when both roles are well known to you and the timeline evidence is
  clear; "low" when you are inferring a transition between roles you can only guess at."""


# --------------------------------------------------------------------------
# Output -- strict schema
# --------------------------------------------------------------------------


class RealismVerdict(BaseModel):
    model_config = ConfigDict(extra="ignore")

    realistic: bool
    typical_months_min: int = Field(ge=1, le=600)
    typical_months_max: int = Field(ge=1, le=600)
    nearer_role: Optional[str] = None
    # The nearer role's OWN horizon, from the current role. Optional because a
    # realistic verdict has no nearer role, and because a model that omits the
    # pair must leave the caption absent rather than have the aspiration's
    # months silently stand in for it -- which is the defect this pair exists to
    # end. See 019_realism_nearer_role_months.sql.
    nearer_role_months_min: Optional[int] = Field(default=None, ge=1, le=600)
    nearer_role_months_max: Optional[int] = Field(default=None, ge=1, le=600)
    confidence: str

    @model_validator(mode="after")
    def _nearer_months_are_coherent(self) -> "RealismVerdict":
        lo, hi = self.nearer_role_months_min, self.nearer_role_months_max
        if self.nearer_role is None:
            # No step, no horizon for it. Drop anything the model volunteered
            # rather than carry months that belong to nothing.
            self.nearer_role_months_min = None
            self.nearer_role_months_max = None
            return self
        if lo is None or hi is None:
            # Half a range is not a range.
            self.nearer_role_months_min = None
            self.nearer_role_months_max = None
            return self
        if lo > hi:
            self.nearer_role_months_min, self.nearer_role_months_max = hi, lo
        # A "nearer" step that takes at least as long as the full goal is not
        # nearer. Drop the range instead of rejecting the whole verdict: the
        # realistic/unrealistic judgement is the load-bearing part and is still
        # usable, and an absent caption is honest where a wrong one is not.
        if self.nearer_role_months_min >= self.typical_months_max:
            self.nearer_role_months_min = None
            self.nearer_role_months_max = None
        return self

    @field_validator("confidence")
    @classmethod
    def _confidence_vocab(cls, v: str) -> str:
        val = str(v or "").strip().lower()
        if val not in ("low", "medium", "high"):
            raise ValueError("must be one of: low, medium, high")
        return val

    @field_validator("nearer_role")
    @classmethod
    def _blank_is_null(cls, v: Optional[str]) -> Optional[str]:
        text = str(v or "").strip()
        return text or None


def parse_realism_verdict(
    text: str,
    *,
    target_role: str,
    current_role: str,
) -> Tuple[bool, Optional[RealismVerdict], List[str]]:
    """``parse_and_validate`` for ``complete_with_schema_reflection``.

    The extra rules past the Pydantic schema are the ones that decide whether
    the answer is *usable*, and they are checked here so a failure is fed back
    to the model as a correction rather than silently discarded downstream. In
    particular ``nearer_role`` has to survive ``_is_usable_nearer_step``,
    because since bfb7dbe that string is what the whole card set gets re-scored
    against -- a nonsense suggestion is no longer cosmetic.
    """
    try:
        raw = extract_json_object(text)
    except Exception as exc:  # malformed / no JSON at all
        return False, None, [f"response was not a JSON object: {exc}"]
    if not isinstance(raw, dict):
        return False, None, ["response was not a JSON object"]
    try:
        verdict = RealismVerdict.model_validate(raw)
    except ValidationError as exc:
        return False, None, format_validation_errors(exc)

    errors: List[str] = []
    if verdict.typical_months_max < verdict.typical_months_min:
        errors.append("typical_months_max: must be >= typical_months_min")
    if verdict.realistic:
        if verdict.nearer_role:
            errors.append("nearer_role: must be null when realistic is true")
    else:
        step = verdict.nearer_role
        if not step:
            errors.append("nearer_role: required (a real job title) when realistic is false")
        elif _titles_effectively_equal(step, current_role):
            # Named separately from the target/placeholder case because it is a
            # different mistake and needs different feedback. Live, the model's
            # first answer for Junior Software Engineer -> CTO was "Software
            # Engineer": a real promotion, but the current title with the
            # seniority word removed, so _is_usable_nearer_step's loose
            # containment rule rejects it -- correctly, since re-targeting the
            # cards onto it would score them against the role the Riser is
            # already in. A generic "must not be the target or the current
            # role" message left the model to guess which half it had broken.
            errors.append(
                f"nearer_role: {step!r} is a rephrasing of the current role "
                f"({current_role!r}) -- adding or dropping a seniority word is not a step. "
                "Give a materially different title that sits between the current role and "
                "the stated target on the way there."
            )
        elif _titles_effectively_equal(step, target_role):
            errors.append(
                f"nearer_role: {step!r} is effectively the stated target itself -- give a "
                "genuinely nearer job title, reachable within roughly the stated timeline."
            )
        elif not _is_usable_nearer_step(step, target_role, current_role):
            errors.append(
                "nearer_role: must be a real, specific job title, not a placeholder such as "
                "'your next role' or 'N/A'"
            )
    if errors:
        return False, None, errors
    return True, verdict, []


# --------------------------------------------------------------------------
# Cache I/O
# --------------------------------------------------------------------------


async def _cache_get(key: RealismCacheKey) -> Optional[RealismVerdict]:
    try:
        from ..db import get_pool

        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                SELECT realistic, typical_months_min, typical_months_max,
                       nearer_role, nearer_role_months_min, nearer_role_months_max,
                       confidence
                FROM aspiration_realism_verdict
                WHERE normalized_current_title = $1
                  AND normalized_target_title = $2
                  AND timeline_band = $3
                  AND prompt_version = $4
                """,
                key.normalized_current_title,
                key.normalized_target_title,
                key.timeline_band,
                key.prompt_version,
            )
    except Exception as exc:  # no pool, no table, unreachable DB
        emit_json(log, logging.WARNING, "realism.cache_unavailable", op="get", error=str(exc))
        return None
    if row is None:
        return None
    try:
        return RealismVerdict(
            realistic=bool(row["realistic"]),
            typical_months_min=int(row["typical_months_min"] or 1),
            typical_months_max=int(row["typical_months_max"] or 1),
            nearer_role=row["nearer_role"],
            nearer_role_months_min=row["nearer_role_months_min"],
            nearer_role_months_max=row["nearer_role_months_max"],
            confidence=str(row["confidence"]),
        )
    except ValidationError:
        return None


async def _cache_put(key: RealismCacheKey, verdict: RealismVerdict, *, model: str) -> None:
    try:
        from ..db import get_pool

        pool = await get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO aspiration_realism_verdict (
                    normalized_current_title, normalized_target_title, timeline_band,
                    prompt_version, realistic, typical_months_min, typical_months_max,
                    nearer_role, nearer_role_months_min, nearer_role_months_max,
                    confidence, model, raw_response
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
                ON CONFLICT (normalized_current_title, normalized_target_title,
                             timeline_band, prompt_version) DO NOTHING
                """,
                key.normalized_current_title,
                key.normalized_target_title,
                key.timeline_band,
                key.prompt_version,
                bool(verdict.realistic),
                int(verdict.typical_months_min),
                int(verdict.typical_months_max),
                verdict.nearer_role,
                verdict.nearer_role_months_min,
                verdict.nearer_role_months_max,
                verdict.confidence,
                model,
                json.dumps(verdict.model_dump()),
            )
    except Exception as exc:
        emit_json(log, logging.WARNING, "realism.cache_unavailable", op="put", error=str(exc))


# --------------------------------------------------------------------------
# Verdict -> payload
# --------------------------------------------------------------------------


def _catalog_id_for_step(
    step_title: str,
    base: Dict[str, Any],
    catalog_items: Sequence[TrajectorySearchItem],
    *,
    target_level_id: Optional[str] = None,
) -> Optional[str]:
    """The trajectory id behind a suggested nearer step, when one exists.

    The deterministic scorer builds ``suggestedNearTermTargets`` from catalog
    rows and each entry carries a REAL ``catalogTrajectoryId``
    (aspiration_realism.py, the ``scored.append`` block). ``apply_verdict`` used
    to replace that whole list with a single LLM-titled entry whose id was
    hardcoded ``None`` -- so on the LLM path, which is the production path,
    EVERY fired reality check handed the Riser a suggestion with no trajectory
    behind it and nothing to click through to.

    Lookups, cheapest and strongest first:

    1. a base suggestion whose title is effectively the same step (the common
       case -- the model usually names the rung the scorer already found).
       These entries were produced for this profile already, so reusing their
       id is safe even under a loose match.
    2. failing that, a catalog row whose resolved ``target_level_id`` is the
       taxonomy level the step itself resolved to (via ``lookup_level`` at the
       call site). This is the strongest available signal for "this catalog
       row is genuinely about the same role", because it compares taxonomy
       identity rather than surface text.
    3. failing that (the step did not resolve to a level), a catalog row whose
       TARGET title is EXACTLY the step title, normalized. Exact, not the
       substring-with-a-6-character-minimum ``_titles_effectively_equal``: that
       helper is loose enough to match "Manager" against "Product Manager", or
       "Engineering Manager" against "Senior Engineering Manager", handing the
       Riser a trajectory for a different, usually more senior, role than the
       one they were shown. A wrong id is worse than ``None`` here because it
       is clickable -- the person acts on a path that is not the step they
       were shown.

    ``None`` when nothing matches, which is honest: the model named a step the
    catalog does not cover.
    """
    step = (step_title or "").strip()
    if not step:
        return None
    for row in base.get("suggestedNearTermTargets") or []:
        if not isinstance(row, Mapping):
            continue
        tid = row.get("catalogTrajectoryId")
        if tid and _titles_effectively_equal(str(row.get("title") or ""), step):
            return str(tid)
    if target_level_id:
        for item in catalog_items:
            if item.target_level_id and str(item.target_level_id) == str(target_level_id):
                return str(item.trajectory_id)
    step_norm = _normalize_title_for_comparison(step)
    if step_norm:
        for item in catalog_items:
            target_title = (item.target_title or "").strip()
            if target_title and _normalize_title_for_comparison(target_title) == step_norm:
                return str(item.trajectory_id)
    return None


def apply_verdict(
    base: Dict[str, Any],
    verdict: RealismVerdict,
    *,
    profile: ProfileFields,
    settings: Settings,
    catalog_items: Sequence[TrajectorySearchItem] = (),
) -> Dict[str, Any]:
    """Overlay the model's decision onto the deterministic payload.

    Only the fields the verdict actually speaks to are replaced. Everything
    else -- the goal summary, the success-rate band, the signals block -- stays
    as the deterministic scorer produced it, so the payload keeps the same shape
    whichever path produced it.

    The numeric ``aspirationRealismScore`` is clamped to the side of the
    configured trigger that matches the verdict. It is a display artifact here,
    not the decision, and a screen reading "score 46" above "your goal is not
    realistic" is the kind of self-contradiction this whole change is about.
    The clamp is derived from ``aspiration_realism_trigger_score``; it does not
    introduce another hand-picked number.
    """
    out = dict(base)
    trigger = float(settings.aspiration_realism_trigger_score)
    stated_target = (profile.target_role or "").strip()

    out["realismDecidedBy"] = "llm"
    out["realismConfidence"] = verdict.confidence

    # A same-role "goal" is a structural fact, not a judgement: the deterministic
    # path forces the reality check for it and the model does not get a vote.
    same_role = bool(base.get("edgeScenario") == "same_role_no_forward_progress")

    requires = (not verdict.realistic) or same_role
    out["requiresRealityCheck"] = requires

    score = float(base.get("aspirationRealismScore") or 0)
    if requires:
        out["aspirationRealismScore"] = int(max(0.0, min(score, trigger - 10.0)))
    else:
        out["aspirationRealismScore"] = int(min(100.0, max(score, trigger + 20.0)))

    out["typicalTimelineLabel"] = format_months_as_timeline_label(
        verdict.typical_months_min, verdict.typical_months_max
    )

    if not requires:
        out["edgeScenario"] = None
        out["headline"] = "Your goal looks grounded — here's the data"
    elif not same_role and not base.get("edgeScenario"):
        # The model found an overreach the deterministic scorer's edge picker
        # did not flag (Sec 1.2 is exactly this case). Name it rather than
        # returning a fired reality check with no reason attached.
        out["edgeScenario"] = "unrealistic_timeline"
        out["headline"] = "Your goal is ambitious, here's what the data says"
    elif not same_role:
        out["headline"] = "Your goal is ambitious, here's what the data says"

    if verdict.nearer_role and requires:
        level = lookup_level(verdict.nearer_role)
        title = level.canonical_title if level is not None else verdict.nearer_role
        out["realisticNearestStep"] = title
        out["nearerStepResolved"] = level is not None
        if level is None:
            # Offered, but flagged. An unresolvable suggestion silently adopted
            # as the new target is how the endless Reality Check loop happened
            # before (see the _DOMAIN_GROUPS incident comment in
            # bff_trajectory_catalog.py), and since bfb7dbe it would also drive
            # the card re-target. retarget_cards_to_nearer_goal declines to
            # re-score when the step does not resolve, and this flag is how a
            # caller can tell that apart from no suggestion at all.
            emit_json(
                log,
                logging.INFO,
                "realism.nearer_role_unresolved",
                nearer_role=verdict.nearer_role[:80],
            )
        # The nearer step's OWN horizon, never the aspiration's. Building this
        # from typical_months_* captioned "Engineering Manager" as 10-15 years
        # on a 2-year ask -- identical to typicalTimelineLabel, and longer than
        # the goal it is a step toward. When the model does not supply the pair
        # (or supplies one that is not actually nearer, which the verdict
        # validator drops) the label is OMITTED: no caption beats a wrong one,
        # and the frontend renders the step without it.
        nearer_lo = verdict.nearer_role_months_min
        nearer_hi = verdict.nearer_role_months_max
        nearer_label = (
            format_months_as_timeline_label(nearer_lo, nearer_hi)
            if nearer_lo is not None and nearer_hi is not None
            else ""
        )
        out["realisticNearestStepCaption"] = (
            f"a more attainable next step from your current level — typically {nearer_label}"
            if nearer_label
            else "a more attainable next step from your current level"
        )
        out["suggestedNearTermTargets"] = [
            {
                "title": title,
                "timelineLabel": nearer_label,
                # Carried forward, not discarded. See _catalog_id_for_step.
                "catalogTrajectoryId": _catalog_id_for_step(
                    title,
                    base,
                    catalog_items,
                    target_level_id=level.level_id if level is not None else None,
                ),
                "rationale": "A realistic nearer step toward "
                + (stated_target or "your stated goal"),
                "resolvedToTaxonomyLevel": level is not None,
            }
        ]
    elif not requires:
        out["nearerStepResolved"] = None

    return out


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------


def _model_id(settings: Settings) -> str:
    provider = (settings.llm_chat_provider or "mock").lower()
    if provider in ("gemini", "vertex", "google"):
        return f"{provider}/{settings.gemini_chat_model}"
    if provider == "ollama":
        return f"ollama/{settings.ollama_chat_model}"
    return provider


async def _grounding_for(profile: ProfileFields, roles: ResolvedRoles) -> str:
    """Exa snippets on the resolved canonical title, or '' on any failure.

    Only ever reached on a cache miss, so the search cost is bounded by the
    number of novel shapes, not by request volume.
    """
    try:
        from .trajectory_reflexion import (
            _gather_target_role_grounding,
            _resolved_target_titles,
        )

        canonical, aliases = _resolved_target_titles(profile)
        return await _gather_target_role_grounding(
            (profile.target_role or "").strip(),
            (profile.industry or "").strip(),
            canonical_title=canonical,
            aliases=aliases,
        )
    except Exception as exc:
        emit_json(log, logging.WARNING, "realism.grounding_failed", error=str(exc))
        return ""


async def decide_aspiration_realism(
    profile: ProfileFields,
    catalog_items: Sequence[TrajectorySearchItem] | None = None,
    *,
    settings: Settings | None = None,
) -> Dict[str, Any]:
    """The ``realityCheck`` payload, decided by the LLM where one is available.

    Always returns a payload. The deterministic scorer runs first and
    unconditionally: it supplies the floor and every field the verdict does not
    speak to, so an LLM error, timeout, schema exhaustion or missing provider
    degrades to exactly today's answer rather than to no answer.
    """
    cfg = settings or get_settings()
    items = list(catalog_items or [])
    base = assess_aspiration_realism(profile, catalog_items=items, settings=cfg)
    base.setdefault("realismDecidedBy", "deterministic")

    if not bool(getattr(cfg, "aspiration_realism_llm_enabled", True)):
        return base
    # Deliberately reads the ``cfg`` that was passed in rather than calling
    # ``llm_available()``, which consults the process-global settings: a caller
    # that hands in a Settings object (tests, and the per-environment overrides)
    # must get the provider it named, not the ambient one.
    if (cfg.llm_chat_provider or "mock").lower() == "mock":
        return base
    if not (profile.current_role or "").strip() or not (profile.target_role or "").strip():
        # Nothing to judge. The deterministic path already handles the empty
        # case, and a prompt with "unstated" on both ends is not a question.
        return base

    stated_months = parse_timeline_to_months(profile.target_timeline)
    key = cache_key_for(profile, stated_months)

    cached = await _cache_get(key)
    if cached is not None:
        emit_json(
            log,
            logging.INFO,
            "realism.cache_hit",
            timeline_band=key.timeline_band,
            realistic=cached.realistic,
        )
        out = apply_verdict(base, cached, profile=profile, settings=cfg, catalog_items=items)
        out["realismCacheHit"] = True
        return out

    roles = resolve_roles_for_profile(profile)
    grounding = await _grounding_for(profile, roles)
    inputs = build_realism_inputs(profile, roles, items, grounding=grounding)

    messages = [
        {"role": "system", "content": _SYSTEM},
        {"role": "user", "content": render_inputs_block(inputs) + "\n\nReturn the JSON verdict."},
    ]

    def _parse(text: str):
        return parse_realism_verdict(
            text,
            target_role=profile.target_role or "",
            current_role=profile.current_role or "",
        )

    try:
        verdict, meta = await complete_with_schema_reflection(
            get_chat_provider(),
            messages,
            _parse,
            temperature=0.0,
            event_prefix="realism.schema_reflect",
            # A single bounded judgement, not multi-step reasoning -- low
            # thinking depth, for latency on a blocking request path (same
            # rationale as _llm_domain_match). The token cap is generous
            # relative to the ~60-token answer because thinking tokens are
            # drawn from the same budget: at 400 the response came back as a
            # truncated, unparseable JSON string live.
            thinking_level="low",
            max_output_tokens=1200,
        )
    except SchemaReflectionExhausted as exc:
        emit_json(
            log,
            logging.WARNING,
            "realism.llm_unusable",
            reason="schema_exhausted",
            attempts=exc.attempts,
        )
        return base
    except Exception as exc:
        emit_json(log, logging.WARNING, "realism.llm_unusable", reason=str(exc)[:200])
        return base

    assert isinstance(verdict, RealismVerdict)
    await _cache_put(key, verdict, model=_model_id(cfg))
    emit_json(
        log,
        logging.INFO,
        "realism.decided",
        realistic=verdict.realistic,
        confidence=verdict.confidence,
        attempts=meta.attempts,
        timeline_band=key.timeline_band,
        had_grounding=bool(grounding),
        seniority_gap=inputs.seniority_gap,
    )
    out = apply_verdict(base, verdict, profile=profile, settings=cfg, catalog_items=items)
    out["realismCacheHit"] = False
    return out
