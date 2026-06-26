"""Build web search queries for Indian salary grounding."""

from __future__ import annotations


def salary_search_queries(
    start_role: str,
    target_role: str,
    *,
    industry: str = "",
) -> list[str]:
    """Return deduplicated salary-focused queries."""
    ind = (industry or "technology").strip()
    start = (start_role or "professional").strip()
    target = (target_role or "senior professional").strip()
    raw = [
        f"{start} salary India LPA {ind} 2025 2026",
        f"{target} salary India LPA Bangalore Mumbai {ind}",
        f"{start} to {target} salary range India INR",
    ]
    seen: set[str] = set()
    out: list[str] = []
    for q in raw:
        key = q.lower()
        if key not in seen:
            seen.add(key)
            out.append(q)
    return out
