#!/usr/bin/env python3
"""Smoke-test the trajectory generation flow + AI Impact card against a running AI service.

    python scripts/smoke_ai_impact_flow.py [--base http://127.0.0.1:8000]

Reads LYFTRR_INTERNAL_API_KEY from apps/AI/.env. Steps:
  1. GET  /health
  2. POST /internal/trajectory/generate-paths   -> pick first path's catalogTrajectoryId
  3. POST /internal/trajectory/summary          -> print thingsToKnow.aiImpact (the AI Impact card)
  4. POST /internal/trajectory/generate-milestones -> print stage titles
"""
from __future__ import annotations

import argparse, json, sys, time, urllib.request, urllib.error
from pathlib import Path

AI_ROOT = Path(__file__).resolve().parents[1]

PROFILE = {
    "current_role": "Data Analyst",
    "target_role": "Data Scientist",
    "years_experience": 3,
    "skills": ["SQL", "Python", "Power BI", "Statistics", "Excel"],
    "industry": "Technology",
    "career_ambition": "Move into a data science role building ML models",
    "target_timeline": "12 months",
    "professional_function": "Data & Analytics",
}


def read_key() -> str:
    for line in (AI_ROOT / ".env").read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("LYFTRR_INTERNAL_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    sys.exit("LYFTRR_INTERNAL_API_KEY not found in apps/AI/.env")


def call(base: str, method: str, path: str, key: str, body=None, timeout=180):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    req.add_header("X-Internal-Api-Key", key)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            out = json.loads(r.read().decode())
            print(f"[{method} {path}] {r.status} in {time.time()-t0:.1f}s")
            return out
    except urllib.error.HTTPError as e:
        print(f"[{method} {path}] HTTP {e.code} in {time.time()-t0:.1f}s\n{e.read().decode()[:2000]}")
        sys.exit(1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8000")
    ap.add_argument("--full", action="store_true", help="dump full JSON responses")
    a = ap.parse_args()
    key = read_key()

    print(json.dumps(call(a.base, "GET", "/health", key)))

    paths = call(a.base, "POST", "/internal/trajectory/generate-paths", key, {"profile": PROFILE})
    if a.full:
        print(json.dumps(paths, indent=2))
    print(f"  paths returned: {len(paths['paths'])}")
    for p in paths["paths"]:
        print(f"   - {p.get('catalogTrajectoryId')} | {p.get('title') or p.get('headline')} | {p.get('transitionType','')}")
    rc = paths["realityCheck"]
    print(f"  realityCheck: requires={rc['requiresRealityCheck']} edge={rc.get('edgeScenario')} headline={rc['headline']!r}")
    if not paths["paths"]:
        sys.exit("no paths returned — is the catalog seeded? (python seed_trajectories.py)")
    tid = paths["paths"][0]["catalogTrajectoryId"]

    summary = call(a.base, "POST", "/internal/trajectory/summary", key,
                   {"catalogTrajectoryId": tid, "profile": PROFILE})
    if a.full:
        print(json.dumps(summary, indent=2))
    ai = summary.get("thingsToKnow", {}).get("aiImpact")
    print("  === AI IMPACT CARD ===")
    print(json.dumps(ai, indent=2))
    print("  ======================")

    ms = call(a.base, "POST", "/internal/trajectory/generate-milestones", key,
              {"catalogTrajectoryId": tid, "profile": PROFILE})
    if a.full:
        print(json.dumps(ms, indent=2))
    stages = ms.get("stages", [])
    print(f"  stages: {len(stages)}")
    for s in stages:
        print(f"   - {s.get('title') or s.get('roleTitle') or s.get('name')}")
    print("\nOK")


if __name__ == "__main__":
    main()
