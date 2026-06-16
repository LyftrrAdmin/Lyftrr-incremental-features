#!/usr/bin/env python3
"""Export ``skills`` table to ``taxonomy/v1/skills.json`` for AI service fallback."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_AI_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_AI_ROOT))

# Mirrors libs/constants/src/index.ts SKILLS when Postgres is empty.
_DEFAULT_SKILLS: list[dict[str, str | list[str]]] = [
    {"key": "sql", "label": "SQL", "category": "technical", "aliases": []},
    {"key": "python", "label": "Python", "category": "technical", "aliases": []},
    {"key": "javascript", "label": "JavaScript", "category": "technical", "aliases": []},
    {"key": "typescript", "label": "TypeScript", "category": "technical", "aliases": []},
    {"key": "react", "label": "React", "category": "technical", "aliases": []},
    {"key": "nodejs", "label": "Node.js", "category": "technical", "aliases": []},
    {"key": "java", "label": "Java", "category": "technical", "aliases": []},
    {"key": "golang", "label": "Go", "category": "technical", "aliases": []},
    {"key": "data_analysis", "label": "Data Analysis", "category": "technical", "aliases": []},
    {"key": "machine_learning", "label": "Machine Learning", "category": "technical", "aliases": []},
    {"key": "cloud_aws", "label": "AWS", "category": "technical", "aliases": []},
    {"key": "cloud_gcp", "label": "GCP", "category": "technical", "aliases": []},
    {"key": "devops", "label": "DevOps", "category": "technical", "aliases": []},
    {"key": "system_design", "label": "System Design", "category": "technical", "aliases": []},
    {"key": "api_design", "label": "API Design", "category": "technical", "aliases": []},
    {"key": "product_management", "label": "Product Management", "category": "leadership", "aliases": []},
    {"key": "project_management", "label": "Project Management", "category": "leadership", "aliases": []},
    {"key": "team_leadership", "label": "Team Leadership", "category": "leadership", "aliases": []},
    {"key": "strategic_thinking", "label": "Strategic Thinking", "category": "leadership", "aliases": []},
    {"key": "decision_making", "label": "Decision Making", "category": "leadership", "aliases": []},
    {"key": "stakeholder_mgmt", "label": "Stakeholder Management", "category": "leadership", "aliases": []},
    {"key": "change_management", "label": "Change Management", "category": "leadership", "aliases": []},
    {"key": "fintech", "label": "Fintech", "category": "domain", "aliases": []},
    {"key": "healthtech", "label": "Healthtech", "category": "domain", "aliases": []},
    {"key": "edtech", "label": "EdTech", "category": "domain", "aliases": []},
    {"key": "ecommerce", "label": "E-Commerce", "category": "domain", "aliases": []},
    {"key": "saas", "label": "SaaS", "category": "domain", "aliases": []},
    {"key": "b2b_sales", "label": "B2B Sales", "category": "domain", "aliases": []},
    {"key": "marketing", "label": "Digital Marketing", "category": "domain", "aliases": []},
    {"key": "growth_hacking", "label": "Growth Hacking", "category": "domain", "aliases": []},
    {"key": "ux_design", "label": "UX Design", "category": "domain", "aliases": []},
    {"key": "business_dev", "label": "Business Development", "category": "domain", "aliases": []},
    {"key": "fundraising", "label": "Fundraising", "category": "domain", "aliases": []},
    {"key": "communication", "label": "Communication", "category": "soft", "aliases": []},
    {"key": "public_speaking", "label": "Public Speaking", "category": "soft", "aliases": []},
    {"key": "negotiation", "label": "Negotiation", "category": "soft", "aliases": []},
    {"key": "critical_thinking", "label": "Critical Thinking", "category": "soft", "aliases": []},
    {"key": "problem_solving", "label": "Problem Solving", "category": "soft", "aliases": []},
    {"key": "time_management", "label": "Time Management", "category": "soft", "aliases": []},
    {"key": "adaptability", "label": "Adaptability", "category": "soft", "aliases": []},
    {"key": "emotional_intelligence", "label": "Emotional Intelligence", "category": "soft", "aliases": []},
    {"key": "networking", "label": "Networking", "category": "soft", "aliases": []},
    {"key": "mentoring", "label": "Mentoring", "category": "soft", "aliases": []},
    {"key": "writing", "label": "Business Writing", "category": "soft", "aliases": []},
    {"key": "analytics_thinking", "label": "Analytical Thinking", "category": "soft", "aliases": []},
    {"key": "creativity", "label": "Creativity", "category": "soft", "aliases": []},
    {"key": "collaboration", "label": "Collaboration", "category": "soft", "aliases": []},
    {"key": "resilience", "label": "Resilience", "category": "soft", "aliases": []},
]


async def _export_from_postgres() -> dict | None:
    from app.db import get_pool

    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT key, label, category, aliases
            FROM skills
            WHERE is_active = true
            ORDER BY sort_order, label
            """
        )
    if not rows:
        return None
    return {
        "version": "postgres-export",
        "skills": [
            {
                "key": str(r["key"]),
                "label": str(r["label"]),
                "category": str(r["category"] or "technical"),
                "aliases": list(r["aliases"] or []),
            }
            for r in rows
        ],
    }


def _default_payload() -> dict:
    return {"version": "constants-fallback", "skills": _DEFAULT_SKILLS}


async def main() -> int:
    out_path = _AI_ROOT / "taxonomy" / "v1" / "skills.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload: dict | None = None
    try:
        payload = await _export_from_postgres()
    except Exception as exc:
        print(f"postgres export failed ({exc!s}); using constants fallback", file=sys.stderr)
    if payload is None:
        payload = _default_payload()
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(payload['skills'])} skills to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
