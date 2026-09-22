"""Aspiration realism scorer (Blueprint Gaps 4 + 13).

Deterministic, catalog-grounded scoring for unrealistic goals. Exposed on
``POST /internal/trajectory/generate-paths`` as ``realityCheck``. Thresholds are
product config (see Settings), not AI-invented hard caps.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

from ..config import Settings, get_settings
from ..observability import emit_json
from ..schemas import TrajectorySearchItem
from .bff_trajectory_catalog import ProfileFields, resolve_roles_for_profile
from .movement_classify import Movement, classify_movement
from .taxonomy.loader import get_level_by_id, get_taxonomy, lookup_level
from .taxonomy.types import LevelRecord, ResolvedRoles

log = logging.getLogger("app.aspiration_realism")

_MONTH_RE = re.compile(
    r"(?P<a>\d+(?:\.\d+)?)\s*(?:-\s*(?P<b>\d+(?:\.\d+)?))?\s*"
    r"(?P<unit>years?|yrs?|months?|mos?)",
    re.IGNORECASE,
)
_BARE_NUMBER_RE = re.compile(r"^\s*(?P<a>\d+(?:\.\d+)?)\s*(?:-\s*(?P<b>\d+(?:\.\d+)?))?\s*$")

_CONFLICT_SALARY = re.compile(
    r"\b(salary|comp|compensation|pay|high\s*pay|earn|lpa|ctc)\b",
    re.IGNORECASE,
)
_CONFLICT_NONPROFIT = re.compile(
    r"\b(nonprofit|non-profit|ngo|social\s*impact|mission.driven|lower\s*pay)\b",
    re.IGNORECASE,
)

_HIGH_AI_RISK = frozenset({"high", "critical", "very_high", "severe"})

_SENIOR_LEADERSHIP_TITLE_RE = re.compile(
    r"\b(ceo|cto|cfo|coo|cio|chief\s+\w+\s+officer|chief|president|founder|"
    r"co-?founder|vp\b|vice\s+president|managing\s+director|"
    r"(?:^|\s)director(?:\s|$)|head\s+of\b)",
    re.IGNORECASE,
)


def _looks_like_senior_leadership_title(title: Optional[str]) -> bool:
    """True only for titles that are genuinely multi-level executive leaps
    (CEO, CTO, VP, Director, Founder, ...) with no narrower signal available.

    The flat multi-year assumption this gates is meant for exactly that case.
    Applying it to ANY unresolved target — including a modest, near-term
    title such as an LLM-generated stepping stone ("CA Student
    (Foundation/Intermediate)") — produces a nonsensical result: a step
    explicitly offered as "nearer, faster" ending up with a longer typical
    timeline than the original long-term goal.
    """
    text = (title or "").strip()
    if not text:
        return False
    return bool(_SENIOR_LEADERSHIP_TITLE_RE.search(text))

MAX_NEAR_TERM_TARGETS = 3
_MONTHS_PER_LEVEL_ESTIMATE = 24
_PLACEHOLDER_NEAREST = frozenset(
    {
        "your next role",
        "a nearer role on this track",
        "n/a",
    }
)


def parse_timeline_to_months(raw: Optional[str]) -> Optional[int]:
    """Parse free-text timeline to months. Ranges use the upper bound."""
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    match = _MONTH_RE.search(text)
    if match:
        a = float(match.group("a"))
        b = match.group("b")
        value = float(b) if b is not None else a
        unit = match.group("unit").lower()
        if unit.startswith("year") or unit.startswith("yr"):
            return max(1, int(round(value * 12)))
        return max(1, int(round(value)))
    bare = _BARE_NUMBER_RE.match(text)
    if bare:
        a = float(bare.group("a"))
        b = bare.group("b")
        value = float(b) if b is not None else a
        # Bare numbers in onboarding are typically years (e.g. "2").
        return max(1, int(round(value * 12)))
    return None


def heuristic_next_role_title(current: str, target: str = "") -> str:
    """A concrete nearer role when taxonomy/catalog cannot name one."""
    cur = (current or "").strip()
    tgt = (target or "").strip()
    if not cur:
        return tgt or "a nearer role on this track"
    lower = cur.lower()
    prefix_rules: Tuple[Tuple[str, str], ...] = (
        ("junior nurse", "Staff Nurse"),
        ("jr nurse", "Staff Nurse"),
        ("junior nursing", "Staff Nurse"),
        ("intern ", "Junior "),
        ("trainee ", "Junior "),
        ("junior ", ""),
        ("jr. ", ""),
        ("jr ", ""),
        ("assistant ", ""),
        ("associate ", ""),
    )
    for prefix, replacement in prefix_rules:
        if lower.startswith(prefix):
            rest = cur[len(prefix) :].strip()
            if prefix.startswith("junior nurse") or prefix.startswith("jr nurse"):
                return "Staff Nurse"
            if replacement == "Junior ":
                return f"Junior {rest}" if rest else "Junior specialist"
            if rest:
                if rest.lower() == "nurse":
                    return "Staff Nurse"
                return rest
    if not lower.startswith(("senior ", "staff ", "lead ", "principal ", "head ")):
        return f"Senior {cur}"
    if not lower.startswith("lead "):
        return f"Lead {cur}"
    return tgt or cur


def format_months_as_timeline_label(months_min: int, months_max: Optional[int] = None) -> str:
    lo = max(1, int(months_min))
    hi = max(lo, int(months_max if months_max is not None else months_min))
    lo_y = max(1, lo // 12) if lo >= 12 else None
    hi_y = max(1, hi // 12) if hi >= 12 else None
    if lo_y is not None and hi_y is not None:
        if lo_y == hi_y:
            return f"{lo_y} year" if lo_y == 1 else f"{lo_y} years"
        return f"{lo_y}-{hi_y} years"
    if lo < 12 and hi < 12:
        if lo == hi:
            return f"{lo} months"
        return f"{lo}-{hi} months"
    # Mixed: prefer year framing from max.
    years = max(1, hi // 12)
    return f"{years} years" if years == 1 else f"~{years} years"


def _levels_on_track(track_id: str) -> List[LevelRecord]:
    tax = get_taxonomy()
    out: List[LevelRecord] = []
    for track in tax.get("tracks") or []:
        if str(track.get("track_id") or "") != track_id:
            continue
        for level in track.get("levels") or []:
            lid = str(level.get("level_id") or "")
            rec = get_level_by_id(lid)
            if rec is not None:
                out.append(rec)
        break
    out.sort(key=lambda r: r.ordinal)
    return out


def _doc_duration_months(doc: Dict[str, Any]) -> Tuple[Optional[int], Optional[int]]:
    lo = doc.get("total_duration_months_min")
    hi = doc.get("total_duration_months_max")
    try:
        lo_i = int(lo) if lo is not None else None
    except (TypeError, ValueError):
        lo_i = None
    try:
        hi_i = int(hi) if hi is not None else None
    except (TypeError, ValueError):
        hi_i = None
    return lo_i, hi_i


def _catalog_ai_risk(doc: Dict[str, Any]) -> str:
    target = doc.get("target_role") if isinstance(doc.get("target_role"), dict) else {}
    risk = (
        doc.get("ai_automation_risk")
        or target.get("ai_automation_risk")
        or ""
    )
    return str(risk).strip().lower()


def _pick_grounding_item(
    items: Sequence[TrajectorySearchItem],
    roles: ResolvedRoles,
) -> Optional[TrajectorySearchItem]:
    if not items:
        return None
    start_id = roles.start.level_id if roles.start else None
    target_id = roles.target.level_id if roles.target else None
    if not start_id or not target_id:
        # EITHER leg failing to resolve means there is no trustworthy
        # level-to-level match to ground a duration on -- domain-agnostic,
        # this can happen for ANY current/target pair the taxonomy doesn't
        # model yet, not just one domain. The original guard here only
        # caught the case where BOTH legs were unresolved; it missed the
        # equally common case of a resolvable CURRENT role paired with an
        # unresolved, often ambitious TARGET. Confirmed live: "AI Engineer"
        # -> "CEO" and "AI Engineer" -> "Neurosurgeon" both resolve
        # `start_id` fine, leaving `target_id` None. With only the
        # both-unresolved guard, the loop below matched on `start_id` alone
        # (the old `not target_id or ...` made the target check vacuously
        # true) and returned the FIRST catalog item that merely shared the
        # Riser's current level -- e.g. an "AI Engineer -> Senior AI
        # Engineer" document -- silently borrowing its short, unrelated
        # duration as "grounding" for a transition to a completely
        # different, unresolved target. That wrong catalog_min then
        # short-circuits assess_aspiration_realism's own target-unresolved +
        # senior-leadership-title fallback below, which exists specifically
        # to flag an unresolved, executive-sounding goal as ambitious.
        # Returning None here lets that fallback (or, for a non-executive
        # unresolved target, _estimate_months_from_levels' own domain-aware
        # default) actually run instead.
        return None
    for item in items:
        doc = dict(item.document or {})
        if (
            str(doc.get("start_level_id") or "") == start_id
            and str(doc.get("target_level_id") or "") == target_id
        ):
            return item
    for item in items:
        doc = dict(item.document or {})
        if str(doc.get("target_level_id") or "") == target_id:
            return item
    return items[0]


def _estimate_months_from_levels(
    start: LevelRecord | None,
    target: LevelRecord | None,
    *,
    domain_switch: bool,
) -> Tuple[int, int]:
    if start is None and target is None:
        # Both sides unresolved was previously treated as the SAME window as
        # a plain same-domain estimate, ignoring ``domain_switch`` entirely
        # -- confirmed live via "Chartered Accountant" -> "Neurosurgeon"
        # (with a stated ~3-year timeline carried over from an earlier edit)
        # landing inside this lenient 36-60 window and scoring high enough
        # on timeline fit alone to slip back above the reality-check
        # trigger even after the caller starts passing ``domain_switch=True``
        # for this exact case. Mirror the start-or-target-unresolved branch
        # below instead: a pair that fails to resolve on BOTH sides against
        # a taxonomy that only models a handful of tech/product/analytics
        # tracks is at least as likely to be a genuine cross-domain leap as
        # a partially-unresolved one, not more lenient.
        base = 60 if domain_switch else 36
        return base, base + 24
    if start is None or target is None:
        base = 60 if domain_switch else 36
        return base, base + 24
    distance = abs(target.ordinal - start.ordinal)
    if domain_switch:
        distance = max(distance, 2) + 2
    if distance == 0:
        return 12, 24
    lo = distance * _MONTHS_PER_LEVEL_ESTIMATE
    hi = int(lo * 1.5)
    return lo, hi


def _timeline_fit_score(
    stated_months: Optional[int],
    catalog_min: Optional[int],
    catalog_max: Optional[int],
) -> float:
    if stated_months is None:
        return 70.0
    if catalog_min is None:
        return 55.0
    if stated_months >= catalog_min:
        if catalog_max is not None and stated_months <= catalog_max:
            return 95.0
        if catalog_max is not None and stated_months > catalog_max:
            return 85.0
        return 90.0
    ratio = stated_months / max(1, catalog_min)
    if ratio >= 0.75:
        return 70.0
    if ratio >= 0.5:
        return 45.0
    if ratio >= 0.33:
        return 25.0
    if ratio >= 0.2:
        return 12.0
    return 5.0


def _level_pace_score(
    level_distance: int,
    stated_months: Optional[int],
    max_levels_per_year: float,
) -> float:
    if level_distance <= 0:
        return 90.0
    if stated_months is None:
        return 65.0
    years = max(stated_months / 12.0, 1 / 12)
    pace = level_distance / years
    if pace <= max_levels_per_year:
        return 95.0
    if pace <= max_levels_per_year * 1.5:
        return 70.0
    if pace <= max_levels_per_year * 2.5:
        return 40.0
    if pace <= max_levels_per_year * 4:
        return 18.0
    return 5.0


def _domain_switch_score(
    domain_switch: bool,
    stated_months: Optional[int],
    min_years: float,
) -> float:
    if not domain_switch:
        return 100.0
    if stated_months is None:
        return 55.0
    years = stated_months / 12.0
    if years >= min_years:
        return 80.0
    if years >= min_years * 0.66:
        return 45.0
    return 15.0


def _success_pct_band(stated_months: Optional[int], catalog_min: Optional[int]) -> str:
    if stated_months is None or catalog_min is None:
        return "20-30%"
    ratio = stated_months / max(1, catalog_min)
    if ratio >= 1.0:
        return "40-60%"
    if ratio >= 0.75:
        return "20-30%"
    if ratio >= 0.5:
        return "10-15%"
    if ratio >= 0.33:
        return "5-10%"
    return "2-3%"


def _is_reverse_transition(start: LevelRecord | None, target: LevelRecord | None) -> bool:
    if start is None or target is None:
        return False
    if start.ladder_kind == "management" and target.ladder_kind != "management":
        return True
    if start.track_id == target.track_id:
        s_rank, t_rank = start.seniority_rank, target.seniority_rank
        if s_rank is not None and t_rank is not None and t_rank < s_rank:
            return True
    return False


def _has_conflicting_goals(ambition: Optional[str]) -> bool:
    text = (ambition or "").strip()
    if not text:
        return False
    return bool(_CONFLICT_SALARY.search(text) and _CONFLICT_NONPROFIT.search(text))


def _skills_without_credentials(
    profile: ProfileFields,
    roles: ResolvedRoles,
) -> bool:
    if not profile.skills:
        return False
    if profile.years_experience > 2:
        return False
    start_res = roles.start_resolution
    if start_res is None:
        return True
    if start_res.method in ("skill_overlap", "unresolved") and start_res.confidence != "high":
        return True
    if roles.start is None:
        return True
    return False


def _pick_edge_scenario(
    *,
    score: int,
    trigger: float,
    reverse: bool,
    unrealistic_timeline: bool,
    domain_switch_unrealistic: bool,
    target_unresolved: bool,
    declining_ai: bool,
    conflicting: bool,
    skills_no_creds: bool,
) -> Optional[str]:
    # Priority order from plan.
    if reverse:
        return "reverse_transition"
    if unrealistic_timeline:
        return "unrealistic_timeline"
    if domain_switch_unrealistic:
        return "unrealistic_domain_switch"
    if target_unresolved:
        return "non_standard_target_role"
    if declining_ai:
        return "declining_ai_disrupted_field"
    if conflicting:
        return "conflicting_goals"
    if skills_no_creds:
        return "skills_without_credentials"
    if score < trigger:
        return "unrealistic_timeline"
    return None


def _near_term_entry_points_on_target_track(
    target: LevelRecord,
    stated_months: Optional[int],
) -> List[Dict[str, Any]]:
    """Earlier, more attainable rungs within the TARGET's own field.

    Used when start and target are on different tracks (a domain switch):
    the realistic "nearer goal" has to live in the target's field, not the
    current one, since a promotion in an unrelated track brings someone no
    closer to the stated aspiration.
    """
    target_levels = [lv for lv in _levels_on_track(target.track_id) if lv.ordinal < target.ordinal]
    if not target_levels:
        return []
    target_levels.sort(key=lambda lv: lv.ordinal)
    budget_levels = 1
    if stated_months is not None:
        budget_levels = max(1, int(stated_months / 12.0 * 1.0 + 0.5))
    picks = target_levels[: max(1, min(len(target_levels), budget_levels))]
    out: List[Dict[str, Any]] = []
    for lv in picks[:MAX_NEAR_TERM_TARGETS]:
        gap = max(1, lv.ordinal)
        months = gap * _MONTHS_PER_LEVEL_ESTIMATE
        label = format_months_as_timeline_label(months, int(months * 1.25))
        out.append(
            {
                "title": lv.canonical_title,
                "timelineLabel": label,
                "catalogTrajectoryId": None,
                "rationale": (
                    f"Entry point into {target.canonical_title}'s field, "
                    "achievable before the full goal"
                ),
            }
        )
    return out


def _near_term_from_taxonomy(
    start: LevelRecord,
    target: LevelRecord | None,
    stated_months: Optional[int],
) -> List[Dict[str, Any]]:
    # Cross-domain switch: a same-track promotion in the CURRENT field is not
    # a step toward the target at all (e.g. "Senior Software Engineer" is not
    # nearer to "General Surgeon"). Offer an earlier, attainable rung on the
    # TARGET's own track instead — an entry point into that field.
    if target is not None and target.track_id != start.track_id:
        return _near_term_entry_points_on_target_track(target, stated_months)

    levels = _levels_on_track(start.track_id)
    candidates = [lv for lv in levels if lv.ordinal > start.ordinal]
    if target is not None and target.track_id == start.track_id:
        candidates = [lv for lv in candidates if lv.ordinal <= target.ordinal]
    if not candidates:
        return []
    # Prefer the nearest step that fits stated timeline (~1 level / year budget).
    budget_levels = 1
    if stated_months is not None:
        budget_levels = max(1, int(stated_months / 12.0 * 1.0 + 0.5))
    picks: List[LevelRecord] = []
    for lv in candidates:
        gap = lv.ordinal - start.ordinal
        if gap <= budget_levels:
            picks.append(lv)
    if not picks:
        picks = [candidates[0]]
    # Add one farther intermediate if available (toward long-term target).
    if len(picks) == 1 and len(candidates) > 1:
        mid = candidates[min(len(candidates) - 1, budget_levels)]
        if mid.level_id != picks[0].level_id:
            picks.append(mid)
    out: List[Dict[str, Any]] = []
    for lv in picks[:MAX_NEAR_TERM_TARGETS]:
        gap = max(1, lv.ordinal - start.ordinal)
        months = gap * _MONTHS_PER_LEVEL_ESTIMATE
        label = format_months_as_timeline_label(months, int(months * 1.25))
        out.append(
            {
                "title": lv.canonical_title,
                "timelineLabel": label,
                "catalogTrajectoryId": None,
                "rationale": "Closest grounded step within your stated timeline",
            }
        )
    return out


def _near_term_from_catalog(
    items: Sequence[TrajectorySearchItem],
    start: LevelRecord | None,
    stated_months: Optional[int],
) -> List[Dict[str, Any]]:
    if not items or start is None:
        return []
    scored: List[Tuple[int, Dict[str, Any]]] = []
    for item in items:
        doc = dict(item.document or {})
        tid = str(doc.get("target_level_id") or "")
        target_lv = get_level_by_id(tid) if tid else None
        if target_lv is None and item.target_title:
            target_lv = lookup_level(str(item.target_title))
        if target_lv is None:
            continue
        if target_lv.track_id != start.track_id:
            continue
        if target_lv.ordinal <= start.ordinal:
            continue
        lo, hi = _doc_duration_months(doc)
        if lo is None:
            lo = max(1, (target_lv.ordinal - start.ordinal) * _MONTHS_PER_LEVEL_ESTIMATE)
        if stated_months is not None and lo > stated_months * 1.25:
            # Prefer nearer steps when stated timeline is tight.
            if target_lv.ordinal - start.ordinal > 1:
                continue
        title = (
            (item.target_title or "").strip()
            or target_lv.canonical_title
        )
        label = format_months_as_timeline_label(lo, hi)
        scored.append(
            (
                target_lv.ordinal,
                {
                    "title": title,
                    "timelineLabel": label,
                    "catalogTrajectoryId": str(item.trajectory_id),
                    "rationale": "Catalog path target achievable sooner than the long-term goal",
                },
            )
        )
    scored.sort(key=lambda t: t[0])
    seen: set[str] = set()
    out: List[Dict[str, Any]] = []
    for _, row in scored:
        key = str(row["title"]).lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(row)
        if len(out) >= MAX_NEAR_TERM_TARGETS:
            break
    return out


def _normalize_title_for_comparison(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


def _titles_effectively_equal(a: str, b: str) -> bool:
    """Loose equality check used to stop a "nearer goal" suggestion from being
    the same role the profile is already targeting.

    This matters specifically for the case where the user already accepted a
    previous "Nearer Goal, Faster" suggestion (so ``profile.target_role`` is
    now that suggestion's own title, e.g. "Aspiring Fashion Designer / Design
    Student") and re-ran the reality check. Without this guard, asking the
    LLM to plan a trajectory FOR that same title tends to hand back that same
    title as its own first stage, and the UI ends up suggesting the user's
    current goal as a "nearer" step toward itself — an infinite loop.
    """
    na, nb = _normalize_title_for_comparison(a), _normalize_title_for_comparison(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
    return len(shorter) >= 6 and shorter in longer


def _near_term_from_generated_trajectory(
    items: Sequence[TrajectorySearchItem],
    target_role_text: str = "",
) -> List[Dict[str, Any]]:
    """Reuse stage 1 of the LLM-generated trajectory as a real nearer goal.

    When the target role has no taxonomy coverage, ``trajectory_catalog_fallback``
    already asked the LLM to draft a full stage-by-stage plan for this exact
    profile earlier in the same request (see ``bff_trajectory_catalog.py``'s
    ``_try_llm_catalog_fallback`` — its item flows into ``items`` here). Reuse
    that instead of firing a second LLM call or fabricating a same-field
    promotion with no connection to the actual goal.
    """
    for item in items:
        if not str(item.trajectory_id or "").startswith("traj_gen_"):
            continue
        doc = dict(item.document or {})
        stages = doc.get("stages") or []
        first = stages[0] if stages and isinstance(stages[0], dict) else None
        if not first:
            continue
        role = str(first.get("role_during_stage") or "").strip()
        if not role:
            continue
        if _titles_effectively_equal(role, target_role_text):
            # The stated target already IS this near-term entry point (see
            # docstring) -- there is nothing nearer to offer, so say so
            # honestly rather than suggesting the goal as a step toward
            # itself.
            continue
        milestones = first.get("milestones") or []
        months_candidates = [
            int(m["typical_timeline_months"])
            for m in milestones
            if isinstance(m, dict) and isinstance(m.get("typical_timeline_months"), (int, float))
        ]
        months = max(months_candidates) if months_candidates else _MONTHS_PER_LEVEL_ESTIMATE
        label = format_months_as_timeline_label(months, int(months * 1.25))
        return [
            {
                "title": role,
                "timelineLabel": label,
                "catalogTrajectoryId": str(item.trajectory_id),
                "rationale": "Early stage of an AI-generated trajectory grounded to your profile",
            }
        ]
    return []


def _drop_current_role_suggestions(
    rows: List[Dict[str, Any]], current_role: str
) -> List[Dict[str, Any]]:
    """Strip any "nearer" suggestion that's just the user's own current role.

    Confirmed live: a "data scientist -> ai engineer" profile got "Data
    Scientist" back as its own "Realistic Nearest Step" (the taxonomy/catalog
    ordinal filters that are supposed to prevent this apparently didn't catch
    every path a mis-resolved level could take), and selecting it via
    "Nearer Goal, Faster" then had nothing to generate a trajectory toward
    since the "goal" was the role the user is already in. Applied centrally
    so it can't leak back in from any one source (catalog / taxonomy /
    generated-trajectory) individually.
    """
    current_title = _normalize_title_for_comparison(current_role or "")
    if not current_title:
        return rows
    return [
        r
        for r in rows
        if _normalize_title_for_comparison(str(r.get("title") or "")) != current_title
    ]


def _build_suggested_near_term(
    profile: ProfileFields,
    roles: ResolvedRoles,
    items: Sequence[TrajectorySearchItem],
    stated_months: Optional[int],
) -> List[Dict[str, Any]]:
    if roles.target is None:
        # Target role doesn't resolve to any taxonomy track at all (e.g. an
        # unmodeled field). Both the catalog match (`_near_term_from_catalog`
        # only checks whether a retrieved item's target sits on the CURRENT
        # track — it has no way to confirm that item is actually related to
        # the real, unresolved target) and the same-track taxonomy fallback
        # would produce a same-field promotion with no real connection to
        # the stated goal. Prefer the LLM-generated trajectory's own first
        # stage instead — it's grounded to the actual target field.
        #
        # NOTE: this used to also require profile.movement_type ==
        # "switch_careers", but that field isn't reliably populated by the
        # frontend for every profile -- an unresolved target (e.g. "fashion
        # designer" from a Software Development Engineer) with movement_type
        # left unset/other fell through to the same-track catalog/taxonomy
        # logic below and suggested a same-field promotion (e.g. "Software
        # Development Engineer (Self-learner)") as the "nearer goal" for a
        # completely different field. Whether the target resolves to a
        # taxonomy track at all is the reliable signal here, not the
        # movement_type string.
        return _drop_current_role_suggestions(
            _near_term_from_generated_trajectory(items, profile.target_role or ""),
            profile.current_role or "",
        )

    catalog = _near_term_from_catalog(items, roles.start, stated_months)
    if roles.start is not None:
        tax = _near_term_from_taxonomy(roles.start, roles.target, stated_months)
    else:
        tax = []
    # Prefer catalog ids; fill from taxonomy.
    out: List[Dict[str, Any]] = []
    seen: set[str] = set()
    current_title_norm = _normalize_title_for_comparison(profile.current_role or "")
    for row in catalog + tax:
        key = str(row.get("title") or "").strip().lower()
        if not key or key in seen:
            continue
        # Skip if same as long-term target title.
        target_title = (profile.target_role or "").strip().lower()
        if target_title and key == target_title:
            continue
        # Skip if it's just the user's own current role (see
        # _drop_current_role_suggestions docstring for the confirmed repro).
        if current_title_norm and _normalize_title_for_comparison(key) == current_title_norm:
            continue
        if roles.target and key == roles.target.canonical_title.lower():
            # Keep only if there is no nearer option yet; otherwise skip full target.
            if out:
                continue
        seen.add(key)
        out.append(row)
        if len(out) >= MAX_NEAR_TERM_TARGETS:
            break
    if not out and roles.start is not None:
        if roles.target is not None and roles.target.track_id != roles.start.track_id:
            # Domain switch, target resolved: fall back to an entry point on
            # the target's own track, not a promotion in the unrelated
            # current track.
            out.extend(_near_term_entry_points_on_target_track(roles.target, stated_months)[:1])
        elif roles.target is None:
            # Domain switch, but the target role doesn't resolve to any
            # taxonomy track at all (e.g. an unmodeled field like a medical
            # specialty). A promotion in the current, unrelated field is not
            # "nearer" to that goal, so don't fabricate one here — leave
            # `out` empty; the caller falls back to an honest generic label
            # instead of a same-field promotion. (In practice the early
            # return above already handles this case, but this branch is
            # kept as a defensive fallback.)
            pass
        else:
            levels = _levels_on_track(roles.start.track_id)
            nxt = next((lv for lv in levels if lv.ordinal > roles.start.ordinal), None)
            if nxt is not None:
                out.append(
                    {
                        "title": nxt.canonical_title,
                        "timelineLabel": format_months_as_timeline_label(
                            _MONTHS_PER_LEVEL_ESTIMATE,
                            int(_MONTHS_PER_LEVEL_ESTIMATE * 1.5),
                        ),
                        "catalogTrajectoryId": None,
                        "rationale": "Next taxonomy level on your current track",
                    }
                )
    return _drop_current_role_suggestions(out, profile.current_role or "")


def _is_seniority_step_up(step: str, current: str) -> bool:
    """True when ``step`` is ``current`` at a higher seniority.

    ``_titles_effectively_equal`` is a substring test, so "Senior Data
    Scientist" reads as the same role as "Data Scientist" and a legitimate
    step up gets discarded as "the user's own current role" -- which is why
    the same-role reality check showed "Realistic Nearest Step: N/A" on
    every profile it fired on.

    The taxonomy ordinal cannot settle this: tracks without a separate senior
    rung (analytics_ic, product_management) resolve both titles to the *same*
    LevelRecord, and title_normalizer states outright that the ordinal is
    "a per-track allocation key, not a seniority". ``strip_seniority`` does
    carry the global 1-8 seniority band, and it separates the pair cleanly
    ("Senior X" -> 3, "Lead X" -> 4, bare "X" -> None).
    """
    from .taxonomy.title_normalizer import expand_acronyms, strip_seniority

    step_base, step_rank = strip_seniority(expand_acronyms(step or ""))
    cur_base, cur_rank = strip_seniority(expand_acronyms(current or ""))
    if not step_base or step_base != cur_base:
        # Different underlying roles. This helper only speaks to the
        # "same role, more senior" case; every other judgement stays with
        # the caller's existing checks.
        return False
    return (step_rank or 0) > (cur_rank or 0)


def _is_usable_nearer_step(
    title: str, target_role: str, current_role: str = ""
) -> bool:
    step = (title or "").strip()
    if not step or step.lower() in _PLACEHOLDER_NEAREST:
        return False
    target = (target_role or "").strip()
    if target and step.lower() == target.lower():
        return False
    # Also reject a "nearer step" that's just the user's own current role --
    # not a step at all. Confirmed live: "data scientist -> ai engineer" got
    # "Data Scientist" back as its "Realistic Nearest Step", and selecting it
    # via "Nearer Goal, Faster" had no actual gap left to generate a
    # trajectory toward. Loose/normalized compare, matching
    # _titles_effectively_equal's intent, since this guards the same class
    # of bug as the target-role check just above.
    #
    # ...but NOT when the step is the current role at a HIGHER seniority.
    # "Senior Data Scientist" offered to a Data Scientist is exactly what the
    # same-role reality check exists to surface, and the loose compare was
    # rejecting it. The original bug this check guards ("Data Scientist"
    # suggested to a Data Scientist) has equal seniority on both sides, so it
    # still fails here as it should.
    current = (current_role or "").strip()
    if (
        current
        and _titles_effectively_equal(step, current)
        and not _is_seniority_step_up(step, current)
    ):
        return False
    return True


def _goal_summary(profile: ProfileFields, selected_timeline: str) -> str:
    current = (profile.current_role or "Current role").strip()
    # profile.years_experience is a lossy representative int derived from the
    # user's actual experience *band* at the BFF->AI boundary (see
    # EXPERIENCE_BAND_YEARS in libs/types) — never the real figure the user
    # entered/selected, so it's never shown directly (e.g. the "0-2" band
    # collapses to 1). years_experience_band, when present, is the real band.
    band = (profile.raw_profile or {}).get("years_experience_band")
    if band:
        current = f"{current} ({band} yrs)"
    target = (profile.target_role or "target role").strip()
    if selected_timeline and selected_timeline != "Not specified":
        return f"{current} → {target} in {selected_timeline}"
    return f"{current} → {target}"


def assess_aspiration_realism(
    profile: ProfileFields,
    catalog_items: Sequence[TrajectorySearchItem] | None = None,
    *,
    settings: Settings | None = None,
) -> Dict[str, Any]:
    """Return a camelCase ``realityCheck`` dict for generate-paths."""
    cfg = settings or get_settings()
    items = list(catalog_items or [])
    # Current role and target role are effectively the same title (e.g.
    # "data scientist" -> "Data Scientist") -- confirmed live: this used to
    # sail through with a high realism score (no timeline/pace/domain gap to
    # penalize) and generate a trivial identical-titled roadmap instead of
    # ever surfacing the reality check. Forced below so the modal always
    # offers a genuine step up (or "N/A" when none exists) instead of a
    # roadmap toward a "goal" the user has already reached.
    same_role = _titles_effectively_equal(
        profile.current_role or "", profile.target_role or ""
    )
    roles = resolve_roles_for_profile(profile)
    movement = classify_movement(roles.start, roles.target)
    domain_switch = (
        roles.start is not None
        and roles.target is not None
        and roles.start.track_id != roles.target.track_id
    )
    reverse = _is_reverse_transition(roles.start, roles.target)

    stated_months = parse_timeline_to_months(profile.target_timeline)
    selected_timeline = (
        str(profile.target_timeline).strip()
        if profile.target_timeline and str(profile.target_timeline).strip()
        else "Not specified"
    )

    grounding = _pick_grounding_item(items, roles)
    catalog_min: Optional[int] = None
    catalog_max: Optional[int] = None
    ai_risk = ""
    if grounding is not None:
        catalog_min, catalog_max = _doc_duration_months(dict(grounding.document or {}))
        ai_risk = _catalog_ai_risk(dict(grounding.document or {}))

    target_unresolved = bool((profile.target_role or "").strip()) and roles.target is None
    # When NEITHER side resolves against the taxonomy (e.g. "Chartered
    # Accountant" -> "Neurosurgeon" -- our taxonomy only models 6 narrow
    # tech/product/analytics tracks), that is not "no information": it is
    # strong evidence the Riser has left every domain this platform maps
    # entirely. Treated as an ordinary, same-domain, zero-distance move (the
    # old behavior below) it scored MORE leniently than a target-only
    # unresolved case, which is backwards. Confirmed live: this combination
    # drove level_distance to 0 (-> pace_score 90) and left domain_score at
    # its neutral 100 (domain_switch requires both sides resolved to ever be
    # True), for a blended score of 53 -- nowhere near the 40-point trigger.
    both_unresolved = (
        roles.start is None
        and roles.target is None
        and bool((profile.target_role or "").strip())
    )

    if catalog_min is None:
        if target_unresolved and _looks_like_senior_leadership_title(profile.target_role):
            # Unresolved long-horizon titles (e.g. CEO) — assume multi-level span.
            # Gated to titles that actually read as executive/leadership leaps;
            # an unresolved but modest title (e.g. an LLM-generated near-term
            # stepping stone like "CA Student (Foundation/Intermediate)")
            # should NOT get this same flat multi-year assumption — see
            # _looks_like_senior_leadership_title's docstring.
            catalog_min, catalog_max = 120, 180
        else:
            est_lo, est_hi = _estimate_months_from_levels(
                roles.start,
                roles.target,
                domain_switch=domain_switch or reverse or both_unresolved,
            )
            catalog_min, catalog_max = est_lo, est_hi

    if roles.start is not None and roles.target is not None:
        level_distance = roles.target.ordinal - roles.start.ordinal
        if domain_switch:
            # Cross-track: use absolute ordinal gap as a rough complexity proxy.
            level_distance = abs(roles.target.ordinal - roles.start.ordinal) + 2
    elif target_unresolved:
        # Covers BOTH the target-only-unresolved case and the both-unresolved
        # case (target_unresolved only requires a stated target_role and a
        # None roles.target -- it doesn't care whether roles.start also
        # failed to resolve). Checked ahead of the old dedicated
        # "both None" branch below so a fully-unresolved pair gets the same
        # cautious treatment as a partially-unresolved one, not a more
        # lenient one.
        level_distance = 6
    elif roles.start is None and roles.target is None:
        # No target_role stated at all -- genuinely no aspiration signal to
        # penalize; this is not the reality-check-relevant case above.
        level_distance = 0
    else:
        level_distance = 3

    timeline_score = _timeline_fit_score(stated_months, catalog_min, catalog_max)
    pace_score = _level_pace_score(
        abs(level_distance) if not reverse else abs(level_distance),
        stated_months,
        float(cfg.aspiration_realism_max_levels_per_year),
    )
    domain_score = _domain_switch_score(
        (domain_switch or both_unresolved) and not reverse,
        stated_months,
        float(cfg.aspiration_realism_domain_switch_min_years),
    )
    if target_unresolved:
        # A flat 30-point penalty is enough to trigger the reality check ONLY
        # when the Riser ALSO stated an explicit timeline (it stacks with a
        # timeline_score/pace_score that reacts to that timeline) -- but when
        # no target_timeline was given at all, timeline_score and pace_score
        # both fall back to neutral-ish defaults (70/65, see
        # _timeline_fit_score/_level_pace_score's ``stated_months is None``
        # branches), and domain_score falls back to 100 unless
        # ``both_unresolved`` forces the cross-domain assumption above.
        # 0.45*70 + 0.35*65 + 0.20*100 - 30 = 44.25 -- ABOVE the default
        # trigger of 40, REGARDLESS of what the unresolved target's title
        # looks like. Confirmed live for two different shapes of this bug:
        # "SDE" -> "Chief Information Officer" (target-only unresolved) and
        # "Chartered Accountant" -> "Neurosurgeon" (both sides unresolved),
        # neither with a stated timeline -- gating the harsher penalty on
        # _looks_like_senior_leadership_title missed the second shape
        # entirely, since "Neurosurgeon" matches none of that regex's
        # executive-title alternatives despite being just as unverifiable a
        # jump. The absence of a stated timeline -- not the wording of the
        # title -- is what starves this scorer of signal, so that is what
        # the harsher penalty is keyed on instead.
        resolution_penalty = 50.0 if stated_months is None else 30.0
    else:
        resolution_penalty = 0.0

    blended = (
        0.45 * timeline_score
        + 0.35 * pace_score
        + 0.20 * domain_score
        - resolution_penalty
    )
    if reverse:
        blended = min(blended, 55.0)
    score = int(round(max(0.0, min(100.0, blended))))

    trigger = float(cfg.aspiration_realism_trigger_score)
    requires = score < trigger

    unrealistic_timeline = False
    if stated_months is not None and catalog_min is not None:
        unrealistic_timeline = stated_months < catalog_min * 0.5 or (
            abs(level_distance) > 0
            and stated_months / 12.0 > 0
            and abs(level_distance) / (stated_months / 12.0)
            > float(cfg.aspiration_realism_max_levels_per_year) * 2
        )

    domain_switch_unrealistic = (
        domain_switch
        and not reverse
        and stated_months is not None
        and (stated_months / 12.0)
        < float(cfg.aspiration_realism_domain_switch_min_years)
    )

    declining_ai = ai_risk in _HIGH_AI_RISK
    conflicting = _has_conflicting_goals(profile.career_ambition)
    skills_no_creds = _skills_without_credentials(profile, roles)

    edge = _pick_edge_scenario(
        score=score,
        trigger=trigger,
        reverse=reverse,
        unrealistic_timeline=unrealistic_timeline,
        domain_switch_unrealistic=domain_switch_unrealistic,
        target_unresolved=target_unresolved,
        declining_ai=declining_ai,
        conflicting=conflicting,
        skills_no_creds=skills_no_creds,
    )
    if not requires and edge in (
        "unrealistic_timeline",
        "unrealistic_domain_switch",
        None,
    ):
        # High score and no hard edge → clear soft timeline/domain tags.
        if edge in ("unrealistic_timeline", "unrealistic_domain_switch"):
            edge = None

    if same_role:
        # Overrides whatever the score/edge machinery above picked -- a
        # same-role "goal" isn't ambitious or grounded, it's not a goal at
        # all, so always surface the reality check here regardless of score.
        requires = True
        # `edge` stays None here. This branch used to emit the string
        # "same_role_no_forward_progress", which is NOT a member of the
        # `EdgeScenario` Literal (app/internal_trajectory_schemas.py:54-62),
        # so `GeneratePathsResponse.model_validate` rejected the payload and
        # /internal/trajectory/generate-paths returned 500 in production on
        # 2026-09-21 (revision lyftrr-ai-00037-dsp). No information is lost:
        # the case is carried to the client by `requiresRealityCheck=True`
        # plus the dedicated same-role headline set below. Do not reintroduce
        # a literal here that `EdgeScenario` does not declare --
        # tests/test_edge_scenario_values.py fails the build if you do.
        edge = None

    suggestions = _build_suggested_near_term(profile, roles, items, stated_months)
    nearest = suggestions[0] if suggestions else None
    unresolved_domain_switch = roles.target is None
    nearest_from_domain_switch = False
    if nearest:
        nearest_title = str(nearest["title"])
    elif unresolved_domain_switch and not same_role:
        # Target role doesn't resolve to any taxonomy track (e.g. an
        # unmodeled field). A "Senior <current role>" promotion is not a
        # step toward it, so don't claim one — be explicit that no
        # catalog-grounded stepping stone is available yet.
        #
        # Excluded for `same_role`: this branch treats an unresolved target as
        # "a different, unmodelled field", but when the target IS the current
        # role there is no other field to be wrong about, and "Senior <current
        # role>" is exactly the right step. Without this guard a same-role
        # profile whose title the taxonomy doesn't model (e.g. "Marketing
        # Manager") got N/A plus "no grounded stepping stone identified yet
        # for this field" — about a field it is already in.
        #
        # This used to repeat the target role's own title here (e.g.
        # "AI Engineer") while the caption below said "no grounded stepping
        # stone identified" -- confirmed live: a "data scientist -> ai
        # engineer" profile showed "ai engineer" as its "Realistic Nearest
        # Step" with that contradictory caption. There IS no nearer step in
        # this branch by definition, so say N/A rather than the target.
        nearest_title = "N/A"
        nearest_from_domain_switch = True
    else:
        nearest_title = heuristic_next_role_title(
            profile.current_role
            or (roles.start.canonical_title if roles.start else ""),
            profile.target_role
            or (roles.target.canonical_title if roles.target else ""),
        )
    nearest_timeline = (
        str(nearest["timelineLabel"])
        if nearest
        else format_months_as_timeline_label(_MONTHS_PER_LEVEL_ESTIMATE)
    )
    long_term_target = (
        profile.target_role
        or (roles.target.canonical_title if roles.target else "")
        or ""
    )
    # Deliberately no duration claim here: `nearest_timeline` is a generic
    # ordinal-gap heuristic (`gap * _MONTHS_PER_LEVEL_ESTIMATE`) that has no
    # idea a step involves years of schooling/licensing rather than an
    # ordinary promotion -- it produced "achievable in 1 year" for a
    # "fashion designer -> Intern in General Surgery" nearest step, which is
    # actively misleading. Still compute/keep `nearest_timeline` for the
    # `suggestions[].timelineLabel` field (used internally when a "Nearer
    # Goal, Faster" suggestion is adopted), just don't assert a specific
    # duration in the copy shown to the user.
    nearest_step_caption = "a more attainable next step from your current level"
    if not nearest and unresolved_domain_switch and not same_role:
        # Neither the generated trajectory nor anything else yielded a real
        # stepping stone for this field — say so plainly rather than
        # repeating the long-term target as if it were "nearer", or
        # fabricating an unrelated promotion in the current field.
        nearest_step_caption = "no grounded stepping stone identified yet for this field"
    elif not nearest_from_domain_switch and not _is_usable_nearer_step(
        nearest_title, long_term_target, profile.current_role or ""
    ):
        # The step-up candidate (catalog-derived or the heuristic
        # "Senior <current role>" fallback) collapsed back onto the target
        # title -- most often because current_role and target_role are the
        # same role to begin with (the `same_role` case forced above), so
        # there's no genuine nearer step to offer. Show N/A rather than
        # asserting a "step" that isn't actually nearer than the target.
        nearest_title = "N/A"
        nearest_step_caption = (
            "We couldn't find a realistic nearer-term step for this goal."
        )
        suggestions = []
    elif not suggestions and _is_usable_nearer_step(
        nearest_title, long_term_target, profile.current_role or ""
    ):
        suggestions = [
            {
                "title": nearest_title,
                "timelineLabel": nearest_timeline,
                "catalogTrajectoryId": None,
                "rationale": "Realistic nearest step from your current level",
            }
        ]

    if same_role and nearest_title != "N/A":
        # The client renders a fixed subtitle ("Your goal is ambitious, here's
        # what the data says") and never reads `headline` -- RealityCheckModal
        # has no reference to that field -- so this caption is the only slot on
        # that screen able to tell the user they are already in the role they
        # asked for. Keep the message in the caption, not the title:
        # `realisticNearestStep` doubles as the "Nearer Goal, Faster" target
        # and has to stay a bare role name.
        _current_label = (profile.current_role or "this role").strip()
        nearest_step_caption = (
            f"You're already a {_current_label} — this is the next step up"
        )

    typical_label = format_months_as_timeline_label(
        catalog_min or 36,
        catalog_max,
    )
    pct_label = _success_pct_band(stated_months, catalog_min)

    if same_role:
        headline = "You're already in this role — here's a possible next step"
    elif requires:
        headline = "Your goal is ambitious, here's what the data says"
    else:
        headline = "Your goal looks grounded — here's the data"

    result = {
        "aspirationRealismScore": score,
        "requiresRealityCheck": requires,
        "edgeScenario": edge,
        "headline": headline,
        "goalSummary": _goal_summary(profile, selected_timeline),
        "selectedTimelineLabel": selected_timeline,
        "typicalTimelineLabel": typical_label,
        "typicalTimelineCaption": "for the transition among comparable profiles",
        "achievedInTimelinePctLabel": pct_label,
        "achievedInTimelineCaption": "grounded estimate from comparable catalog timelines",
        "realisticNearestStep": nearest_title,
        "realisticNearestStepCaption": nearest_step_caption,
        "suggestedNearTermTargets": suggestions,
        "signals": {
            "levelDistance": int(level_distance),
            "movement": movement.value if isinstance(movement, Movement) else str(movement),
            "statedTimelineMonths": stated_months,
            "catalogTypicalMonthsMin": catalog_min,
            "catalogTypicalMonthsMax": catalog_max,
            "domainSwitch": bool(domain_switch),
        },
    }
    emit_json(
        log,
        logging.INFO,
        "bff.reality_check.scored",
        score=score,
        requires=requires,
        edge_scenario=edge,
        level_distance=level_distance,
        movement=result["signals"]["movement"],
        stated_timeline_months=stated_months,
        catalog_typical_months_min=catalog_min,
        near_term_count=len(suggestions),
    )
    return result
