#!/usr/bin/env python3
"""Smoke-test grounded salary extraction (requires search + LLM env)."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_AI_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_AI_ROOT))

from app.grounding.salary_facts import gather_grounded_salary_facts


async def main() -> None:
    facts = await gather_grounded_salary_facts(
        "Software Engineer II",
        "Staff Engineer",
        industry="Technology",
    )
    if facts is None:
        print("Grounded salary facts unavailable (search disabled or no results)")
        sys.exit(1)
    print(json.dumps(facts.model_dump(), indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(main())
