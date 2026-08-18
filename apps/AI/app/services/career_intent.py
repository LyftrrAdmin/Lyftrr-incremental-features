"""Apply user-stated career-move and salary-dip preferences to catalog retrieval."""

from __future__ import annotations

from typing import Iterable, List, Optional, Protocol

from .movement_classify import Movement

SHORT_TERM_DIP_MONTHS_MAX = 12


class CatalogDocumentItem(Protocol):
    trajectory_id: str
    document: dict | None


def apply_stated_career_move(
    inferred: Movement,
    movement_type: Optional[str],
) -> Movement:
    stated = (movement_type or "").strip()
    if stated == "grow_in_track":
        return Movement.VERTICAL
    if stated == "switch_careers":
        return Movement.HORIZONTAL
    if stated == "exploring":
        return Movement.UNKNOWN
    return inferred


def _roi_dip(item: CatalogDocumentItem) -> dict:
    doc = item.document or {}
    roi = doc.get("roi_summary") if isinstance(doc, dict) else {}
    if not isinstance(roi, dict):
        return {}
    risk = roi.get("salary_dip_risk")
    return risk if isinstance(risk, dict) else {}


def path_has_salary_dip(item: CatalogDocumentItem) -> bool:
    return bool(_roi_dip(item).get("has_dip"))


def _dip_duration_months(item: CatalogDocumentItem) -> Optional[int]:
    raw = _roi_dip(item).get("dip_duration_months")
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def filter_catalog_by_salary_dip(
    candidates: Iterable[CatalogDocumentItem],
    salary_dip_comfort: Optional[str],
) -> List[CatalogDocumentItem]:
    items = list(candidates)
    comfort = (salary_dip_comfort or "").strip()
    if not comfort or comfort == "comfortable":
        return items
    if comfort == "not_at_all":
        return [item for item in items if not path_has_salary_dip(item)]
    if comfort == "short_term":
        kept: List[CatalogDocumentItem] = []
        for item in items:
            if not path_has_salary_dip(item):
                kept.append(item)
                continue
            months = _dip_duration_months(item)
            if months is not None and months <= SHORT_TERM_DIP_MONTHS_MAX:
                kept.append(item)
        return kept
    return items
