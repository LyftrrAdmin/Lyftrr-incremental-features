"""Structural before/after fact extraction for grounded What Changed summaries."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set

from ..internal_trajectory_schemas import ChangeSummaryCategory

_TIMELINE_WEEKS_RE = re.compile(
    r"(?P<num>\d+(?:\.\d+)?)\s*(?P<unit>weeks?|months?|w|m)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ChangeFact:
    id: str
    category: ChangeSummaryCategory
    payload: Dict[str, Any]

    def human_line(self) -> str:
        cat = self.category
        p = self.payload
        if cat == "skill_gap":
            name = str(p.get("name") or self.id)
            op = str(p.get("op") or "changed")
            if op == "added":
                return f"New skill gap added: {name}"
            if op == "removed":
                return f"Skill gap removed: {name}"
            return f"Skill gap updated: {name}"
        if cat == "milestone":
            return str(p.get("summary") or "Milestone set changed")
        if cat == "stage":
            return str(p.get("summary") or "Stage structure changed")
        if cat == "salary":
            return str(p.get("summary") or "Salary outlook updated")
        if cat == "timeline":
            return str(p.get("summary") or "Timeline updated")
        if cat == "skills":
            return str(p.get("summary") or "Skills updated")
        return str(p.get("summary") or self.id)


def _skill_gap_names(details: Dict[str, Any]) -> Set[str]:
    raw = details.get("skillGaps") or []
    names: Set[str] = set()
    if not isinstance(raw, list):
        return names
    for item in raw:
        if isinstance(item, str) and item.strip():
            names.add(item.strip().lower())
        elif isinstance(item, dict):
            name = str(item.get("name") or item.get("skill") or "").strip()
            if name:
                names.add(name.lower())
    return names


def _milestone_names(stages: List[Dict[str, Any]]) -> Set[str]:
    names: Set[str] = set()
    for st in stages:
        if not isinstance(st, dict):
            continue
        for m in st.get("milestones") or []:
            if isinstance(m, dict):
                name = str(m.get("name") or "").strip().lower()
                if name:
                    names.add(name)
    return names


def _stage_signature(stages: List[Dict[str, Any]]) -> tuple[int, tuple[str, ...]]:
    titles: List[str] = []
    for st in stages:
        if isinstance(st, dict):
            titles.append(str(st.get("name") or "").strip().lower())
    return len(titles), tuple(titles)


def _timeline_label(stages: List[Dict[str, Any]]) -> str:
    for st in stages:
        if isinstance(st, dict):
            label = str(st.get("timelineLabel") or st.get("timeline_label") or "").strip()
            if label:
                return label
    return ""


def _timeline_to_weeks(label: str) -> Optional[float]:
    match = _TIMELINE_WEEKS_RE.search(label or "")
    if not match:
        return None
    num = float(match.group("num"))
    unit = match.group("unit").lower()
    if unit.startswith("m"):
        return num * 4.0
    return num


def _year_by_year_band(details: Dict[str, Any]) -> str:
    raw = details.get("yearByYear") or []
    if not isinstance(raw, list) or not raw:
        return ""
    first = raw[0]
    if isinstance(first, dict):
        for key in ("salaryLpa", "salary", "band", "range"):
            if first.get(key) is not None:
                return str(first.get(key)).strip()
    return str(first)[:80]


def _stage_skill_names(stages: List[Dict[str, Any]]) -> Set[str]:
    names: Set[str] = set()
    for st in stages:
        if not isinstance(st, dict):
            continue
        for sk in st.get("skills") or []:
            if isinstance(sk, dict):
                name = str(sk.get("name") or "").strip().lower()
                if name:
                    names.add(name)
            elif isinstance(sk, str) and sk.strip():
                names.add(sk.strip().lower())
    return names


def extract_trajectory_change_facts(
    before: Dict[str, Any],
    after: Dict[str, Any],
) -> List[ChangeFact]:
    """Compute grounded structural facts between two trajectory payloads."""
    before_stages = before.get("stages") if isinstance(before.get("stages"), list) else []
    after_stages = after.get("stages") if isinstance(after.get("stages"), list) else []
    before_details = (
        before.get("detailsCache") if isinstance(before.get("detailsCache"), dict) else {}
    )
    after_details = (
        after.get("detailsCache") if isinstance(after.get("detailsCache"), dict) else {}
    )

    facts: List[ChangeFact] = []

    before_gaps = _skill_gap_names(before_details)
    after_gaps = _skill_gap_names(after_details)
    for name in sorted(after_gaps - before_gaps):
        facts.append(
            ChangeFact(
                id=f"skill_gap:{name}",
                category="skill_gap",
                payload={"name": name, "op": "added"},
            )
        )
    for name in sorted(before_gaps - after_gaps):
        facts.append(
            ChangeFact(
                id=f"skill_gap_removed:{name}",
                category="skill_gap",
                payload={"name": name, "op": "removed"},
            )
        )

    before_ms = _milestone_names(before_stages)
    after_ms = _milestone_names(after_stages)
    added_ms = after_ms - before_ms
    removed_ms = before_ms - after_ms
    if added_ms or removed_ms:
        facts.append(
            ChangeFact(
                id="milestone:set_changed",
                category="milestone",
                payload={
                    "summary": (
                        f"Milestones changed (+{len(added_ms)} / -{len(removed_ms)})"
                    ),
                    "added": sorted(added_ms)[:8],
                    "removed": sorted(removed_ms)[:8],
                },
            )
        )

    before_sig = _stage_signature(before_stages)
    after_sig = _stage_signature(after_stages)
    if before_sig != after_sig:
        facts.append(
            ChangeFact(
                id="stage:structure_changed",
                category="stage",
                payload={
                    "summary": (
                        f"Stages changed from {before_sig[0]} to {after_sig[0]}"
                    ),
                    "before_count": before_sig[0],
                    "after_count": after_sig[0],
                },
            )
        )

    before_band = _year_by_year_band(before_details)
    after_band = _year_by_year_band(after_details)
    if before_band != after_band and (before_band or after_band):
        facts.append(
            ChangeFact(
                id="salary:band_changed",
                category="salary",
                payload={
                    "summary": "Salary outlook updated in year-by-year plan",
                    "before": before_band,
                    "after": after_band,
                },
            )
        )

    before_tl = _timeline_label(before_stages)
    after_tl = _timeline_label(after_stages)
    if before_tl != after_tl and (before_tl or after_tl):
        bw = _timeline_to_weeks(before_tl)
        aw = _timeline_to_weeks(after_tl)
        if bw is not None and aw is not None and abs(aw - bw) >= 4.0:
            facts.append(
                ChangeFact(
                    id="timeline:duration_changed",
                    category="timeline",
                    payload={
                        "summary": f"Timeline shifted from {before_tl} to {after_tl}",
                        "before": before_tl,
                        "after": after_tl,
                    },
                )
            )
        elif bw is None or aw is None:
            facts.append(
                ChangeFact(
                    id="timeline:label_changed",
                    category="timeline",
                    payload={
                        "summary": f"Timeline label changed to {after_tl or before_tl}",
                        "before": before_tl,
                        "after": after_tl,
                    },
                )
            )

    before_skills = _stage_skill_names(before_stages)
    after_skills = _stage_skill_names(after_stages)
    skill_added = after_skills - before_skills
    skill_removed = before_skills - after_skills
    if skill_added or skill_removed:
        facts.append(
            ChangeFact(
                id="skills:set_changed",
                category="skills",
                payload={
                    "summary": (
                        f"Stage skills changed (+{len(skill_added)} / -{len(skill_removed)})"
                    ),
                    "added": sorted(skill_added)[:8],
                    "removed": sorted(skill_removed)[:8],
                },
            )
        )

    return facts
