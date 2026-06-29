"""Merge grounded salary facts into trajectory catalog documents."""

from __future__ import annotations

from typing import Any

from .schemas import GroundedSalaryFacts, RoleSalaryFacts, SalaryTierFacts


def _tier_to_json(tier: SalaryTierFacts) -> dict[str, int]:
    return {
        "min": tier.min_inr,
        "max": tier.max_inr,
        "median": tier.median_inr,
    }


def _apply_role(role: dict[str, Any], facts: RoleSalaryFacts | None) -> None:
    if facts is None:
        return
    sr = role.setdefault("salary_range_inr", {})
    if not isinstance(sr, dict):
        sr = {}
        role["salary_range_inr"] = sr
    if facts.tier_1 is not None:
        sr["tier_1"] = _tier_to_json(facts.tier_1)
    if facts.tier_2 is not None:
        sr["tier_2"] = _tier_to_json(facts.tier_2)
    if facts.role_title:
        role.setdefault("title", facts.role_title)


def merge_grounded_salary_into_document(
    doc: dict[str, Any],
    facts: GroundedSalaryFacts,
) -> dict[str, Any]:
    """Overlay search-backed salaries and attribution onto a trajectory document."""
    out = dict(doc)
    sr = out.get("start_role")
    tr = out.get("target_role")
    if isinstance(sr, dict):
        _apply_role(sr, facts.start_role)
    if isinstance(tr, dict):
        _apply_role(tr, facts.target_role)

    attribution = list(out.get("source_attribution") or [])
    if not isinstance(attribution, list):
        attribution = []
    for url in facts.source_urls:
        label = f"Web search: {url}"
        if label not in attribution:
            attribution.append(label)
    out["source_attribution"] = attribution
    out["data_confidence_score"] = max(
        float(out.get("data_confidence_score") or 0.35),
        facts.data_confidence_score,
    )
    return out


def grounded_salary_prompt_block(facts: GroundedSalaryFacts) -> str:
    """Human-readable block injected into LLM generation prompts."""
    lines = [
        "Use ONLY these web-search-backed salary figures for start_role and target_role salary_range_inr.",
        "Do not invent different INR values.",
    ]
    if facts.start_role:
        lines.append(f"Start role salaries (INR annual): {facts.start_role.model_dump()}")
    if facts.target_role:
        lines.append(f"Target role salaries (INR annual): {facts.target_role.model_dump()}")
    if facts.source_urls:
        lines.append("Sources: " + ", ".join(facts.source_urls[:8]))
    return "\n".join(lines)
