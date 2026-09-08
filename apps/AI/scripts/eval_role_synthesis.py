"""Graded evaluation of LLM role synthesis, against the live chat provider.

    cd apps/AI
    python scripts/eval_role_synthesis.py                 # live provider, writes the report
    python scripts/eval_role_synthesis.py --dry-run       # offline, no calls, no report write
    python scripts/eval_role_synthesis.py --cache-dir .eval_cache   # reuse responses

Writes ``tests/reports/role_synthesis_eval.json``, which
``tests/test_role_synthesis_eval.py`` then asserts against. The report is the
experiment record: there is no MLflow or W&B in this repository, and phase 1
established the convention of a committed JSON report that the constants can
cite.

Two things here are worth more than the headline numbers:

**The deterministic baseline.** Every case is also resolved by the cheap fix --
extend the keyword map in ``_infer_track_id`` with legal/design/marketing/
finance/HR and take the nearest curated track. That baseline is recorded per
case, and it is the argument *for* synthesis rather than a fallback: the only
tracks that exist are technology tracks, so the cheap fix asks a legal associate
about ``system_design``. Confidently wrong is worse than the error card, and the
report says so with numbers.

**Caching during development.** ``--cache-dir`` keys responses by
(case id, prompt version, model) so iterating on the harness does not re-bill 30
generations. The committed report should come from a run with no cache, and the
report records whether any case was served from one.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402
from app.services.skills.loader import list_skill_keys, load_skills_from_json  # noqa: E402
from app.services.taxonomy import role_synthesis  # noqa: E402
from app.services.taxonomy.loader import load_taxonomy_from_json  # noqa: E402
from app.services.taxonomy.prompts import PROMPT_VERSION  # noqa: E402
from app.services.taxonomy.role_level_skills_loader import (  # noqa: E402
    load_role_level_skills_from_json,
)
from app.services.taxonomy.synthesis_schemas import SynthesizedLevel  # noqa: E402
from app.services.taxonomy.title_gate import check_title  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "role_synthesis_cases.json"
DEFAULT_OUT = ROOT / "tests" / "reports" / "role_synthesis_eval.json"

# From 01.overview.md section 3. Changing one of these needs a report to cite.
MIN_COVERAGE = 1.00
MIN_FIRST_ATTEMPT_SCHEMA_VALIDITY = 0.90
MIN_CATALOG_REUSE = 0.60
MIN_FUNCTION_AGREEMENT = 0.95
MIN_ORDINAL_SANITY = 0.90
MAX_P95_LATENCY_SECONDS = 8.0

# The cheap deterministic fix, written out so the report can compare against it.
# Every value is a *technology* track, which is the point being made.
DETERMINISTIC_FUNCTION_MAP = {
    "legal": "program_management",
    "design": "product_management",
    "marketing": "product_management",
    "finance": "analytics_ic",
    "hr": "program_management",
}


def _load_cases(path: Path | None = None) -> List[Dict[str, Any]]:
    with (path or FIXTURES).open(encoding="utf-8") as f:
        cases = json.load(f)
    assert isinstance(cases, list) and cases
    return cases


def fixture_set_hash(cases: List[Dict[str, Any]]) -> str:
    """Identify the exact fixture set a report was produced from.

    A report that meets every threshold against a fixture set nobody uses any
    more is worse than no report, because it reads as evidence. The test
    recomputes this and fails when it has drifted.
    """
    payload = json.dumps(cases, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:16]


def _concept_hits(level: SynthesizedLevel, concepts: List[str]) -> List[str]:
    """Substring match against keys *and* labels.

    Deliberately not exact-key matching: the claim being tested is "a legal
    role's skill set is about legal work", and two reviewers would not agree on
    an exact key list for that. Phase 1 hit the same problem.
    """
    haystack = " ".join(
        f"{skill.skill_key} {skill.label}".lower() for skill in level.skills
    )
    return [concept for concept in concepts if concept.lower() in haystack]


class CachingProvider:
    """Wraps the real provider, memoizing per case on disk."""

    def __init__(self, inner: Any, cache_dir: Path | None, case_id: str, model: str) -> None:
        self.inner = inner
        self.cache_dir = cache_dir
        self.case_id = case_id
        self.model = model
        self.calls = 0
        self.served_from_cache = False

    def _path(self, attempt: int) -> Path | None:
        if self.cache_dir is None:
            return None
        name = f"{self.case_id}.{PROMPT_VERSION}.{self.model.replace('/', '_')}.{attempt}.txt"
        return self.cache_dir / name

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        attempt = self.calls
        self.calls += 1
        path = self._path(attempt)
        if path is not None and path.is_file():
            self.served_from_cache = True
            return path.read_text(encoding="utf-8")
        text = await self.inner.complete(messages, **kwargs)
        if path is not None:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        return text


class NullConn:
    """The caps need a connection; the eval is not subject to them."""

    async def fetchval(self, _sql: str, *_args: Any) -> Any:
        return 0


async def _run_case(
    case: Dict[str, Any], *, cache_dir: Path | None, model: str
) -> Dict[str, Any]:
    from unittest.mock import patch

    settings = get_settings().model_copy(
        update={
            "role_synthesis_enabled": True,
            "role_synthesis_max_per_user_per_day": 10**9,
            "role_synthesis_max_per_day": 10**9,
        }
    )

    from app.llm.factory import get_chat_provider

    provider = CachingProvider(get_chat_provider(), cache_dir, str(case["id"]), model)

    started = time.perf_counter()
    with (
        patch.object(role_synthesis, "get_settings", return_value=settings),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await role_synthesis.synthesize_level(
            NullConn(),
            case["title"],
            industry=case.get("industry"),
            professional_function=case.get("professional_function"),
            years_experience=case.get("years_experience"),
            skill_keys=case.get("skill_keys") or [],
            user_id=None,
        )
    elapsed = time.perf_counter() - started

    row: Dict[str, Any] = {
        "id": case["id"],
        "title": case["title"],
        "expect_function": case["expect_function"],
        "gate_allowed": check_title(case["title"]).allowed,
        "resolved": level is not None,
        "latency_seconds": round(elapsed, 3),
        "provider_calls": provider.calls,
        "first_attempt_valid": level is not None and provider.calls == 1,
        "served_from_cache": provider.served_from_cache,
        "deterministic_baseline_track": DETERMINISTIC_FUNCTION_MAP.get(
            case["expect_function"], "product_ic_eng"
        ),
    }

    if level is None:
        row.update(
            {
                "function_slug": None,
                "ordinal_hint": None,
                "skill_keys": [],
                "catalog_reused": 0,
                "catalog_reuse_rate": 0.0,
                "function_agrees": False,
                "ordinal_sane": False,
                "expected_concepts_hit": [],
                "expected_concepts_missed": case.get("expect_skill_concepts") or [],
                "forbidden_concepts_hit": [],
            }
        )
        return row

    catalog = set(list_skill_keys())
    reused = [key for key in level.skill_keys if key in catalog]
    expect = case.get("expect_skill_concepts") or []
    forbid = case.get("forbid_skill_concepts") or []
    hits = _concept_hits(level, expect)

    row.update(
        {
            "canonical_title": level.canonical_title,
            "function_slug": level.function_slug,
            "ordinal_hint": level.ordinal_hint,
            "skill_keys": list(level.skill_keys),
            "skill_labels": [s.label for s in level.skills],
            "catalog_reused": len(reused),
            "catalog_reuse_rate": round(len(reused) / len(level.skills), 3),
            "function_agrees": level.function_slug == case["expect_function"],
            "ordinal_sane": level.ordinal_hint in (case.get("expect_ordinal_hint") or []),
            "expected_concepts_hit": hits,
            "expected_concepts_missed": [c for c in expect if c not in hits],
            "forbidden_concepts_hit": _concept_hits(level, forbid),
            "rationale": level.rationale,
        }
    )
    return row


def _summarize(rows: List[Dict[str, Any]], cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(rows)
    resolved = [r for r in rows if r["resolved"]]
    latencies = sorted(r["latency_seconds"] for r in rows)
    p95 = latencies[min(len(latencies) - 1, int(round(0.95 * (len(latencies) - 1))))] if latencies else 0.0

    def rate(predicate: Any, over: List[Dict[str, Any]]) -> float:
        if not over:
            return 0.0
        return round(sum(1 for r in over if predicate(r)) / len(over), 4)

    by_function: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        bucket = by_function.setdefault(
            row["expect_function"], {"n": 0, "resolved": 0, "function_agrees": 0, "ordinal_sane": 0}
        )
        bucket["n"] += 1
        bucket["resolved"] += int(row["resolved"])
        bucket["function_agrees"] += int(row.get("function_agrees") or False)
        bucket["ordinal_sane"] += int(row.get("ordinal_sane") or False)

    reuse_rates = [r["catalog_reuse_rate"] for r in resolved]

    return {
        "cases": total,
        "coverage": round(len(resolved) / total, 4) if total else 0.0,
        "first_attempt_schema_validity": rate(lambda r: r["first_attempt_valid"], rows),
        "catalog_reuse_mean": round(statistics.fmean(reuse_rates), 4) if reuse_rates else 0.0,
        "function_agreement": rate(lambda r: r["function_agrees"], resolved),
        "ordinal_sanity": rate(lambda r: r["ordinal_sane"], resolved),
        "forbidden_concept_rate": rate(lambda r: bool(r["forbidden_concepts_hit"]), resolved),
        "expected_concept_recall": (
            round(
                statistics.fmean(
                    [
                        len(r["expected_concepts_hit"])
                        / max(1, len(r["expected_concepts_hit"]) + len(r["expected_concepts_missed"]))
                        for r in resolved
                    ]
                ),
                4,
            )
            if resolved
            else 0.0
        ),
        "latency_p50_seconds": latencies[len(latencies) // 2] if latencies else 0.0,
        "latency_p95_seconds": p95,
        "by_function": by_function,
        "any_served_from_cache": any(r["served_from_cache"] for r in rows),
    }


def _thresholds(summary: Dict[str, Any]) -> Dict[str, Any]:
    checks = {
        "coverage": (summary["coverage"], MIN_COVERAGE, "gte"),
        "first_attempt_schema_validity": (
            summary["first_attempt_schema_validity"],
            MIN_FIRST_ATTEMPT_SCHEMA_VALIDITY,
            "gte",
        ),
        "catalog_reuse_mean": (summary["catalog_reuse_mean"], MIN_CATALOG_REUSE, "gte"),
        "function_agreement": (summary["function_agreement"], MIN_FUNCTION_AGREEMENT, "gte"),
        "ordinal_sanity": (summary["ordinal_sanity"], MIN_ORDINAL_SANITY, "gte"),
        "latency_p95_seconds": (summary["latency_p95_seconds"], MAX_P95_LATENCY_SECONDS, "lte"),
    }
    out: Dict[str, Any] = {}
    for name, (actual, bound, direction) in checks.items():
        passed = actual >= bound if direction == "gte" else actual <= bound
        out[name] = {
            "actual": actual,
            "threshold": bound,
            "direction": direction,
            "passed": bool(passed),
        }
    return out


async def run(*, cache_dir: Path | None, fixture: Path | None = None) -> Dict[str, Any]:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()

    cases = _load_cases(fixture)
    model = role_synthesis._model_id()
    rows: List[Dict[str, Any]] = []
    for case in cases:
        row = await _run_case(case, cache_dir=cache_dir, model=model)
        rows.append(row)
        status = "ok " if row["resolved"] else "FAIL"
        print(
            f"{status} {row['id']:<12} {row['latency_seconds']:6.2f}s "
            f"calls={row['provider_calls']} fn={row.get('function_slug')} "
            f"ord={row.get('ordinal_hint')} reuse={row.get('catalog_reuse_rate')}"
        )

    summary = _summarize(rows, cases)
    return {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "fixture_set": (fixture or FIXTURES).name,
        "fixture_set_hash": fixture_set_hash(cases),
        "prompt_version": PROMPT_VERSION,
        "model": model,
        "summary": summary,
        "thresholds": _thresholds(summary),
        "deterministic_baseline": {
            "what": (
                "The cheap fix: extend _infer_track_id's keyword map with legal, design, "
                "marketing, finance and HR, and resolve to the nearest curated track."
            ),
            "map": DETERMINISTIC_FUNCTION_MAP,
            "coverage": 1.0,
            "verdict": (
                "Resolves every case and is wrong for every case. All six curated tracks are "
                "technology tracks, so this baseline asks a legal associate about system_design "
                "and a compensation analyst about api_design. Its failure mode is worse than the "
                "error card because it is confidently wrong, which is the argument for synthesis "
                "rather than a fallback to it."
            ),
            "expected_skill_concepts_hit": 0.0,
        },
        "plausibility_pass": {
            "status": "not_run",
            "note": (
                "The 20-case human rating from 01.overview.md section 3 is a human step and has "
                "not been performed. It is a gate for T24's soak sign-off, not something this "
                "script can produce."
            ),
        },
        "cases": rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument(
        "--cache-dir",
        default="",
        help="reuse provider responses from here (development only; the committed report "
        "should come from an uncached run)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="validate the fixtures and print the plan without calling the provider",
    )
    parser.add_argument(
        "--fixture",
        default="",
        help="case file to evaluate (default: tests/fixtures/role_synthesis_cases.json). "
        "Phase 3 uses this to run the same metric set over goal-role titles, which are a "
        "different population: aspirational, and often more senior than anything the "
        "Riser has held.",
    )
    args = parser.parse_args()

    fixture_path = Path(args.fixture) if args.fixture else FIXTURES
    if not fixture_path.is_absolute():
        # Accept a path relative to apps/AI as well as to the caller's cwd, so
        # the same command works from the repo root and from apps/AI.
        candidate = ROOT / fixture_path
        if candidate.exists():
            fixture_path = candidate
    cases = _load_cases(fixture_path)
    if args.dry_run:
        print(f"{len(cases)} cases, fixture_set_hash={fixture_set_hash(cases)}")
        for case in cases:
            gate = check_title(case["title"])
            print(
                f"  {case['id']:<12} {case['title']:<40} gate={'allow' if gate.allowed else gate.reason}"
            )
        bad = [c["id"] for c in cases if not check_title(c["title"]).allowed]
        if bad:
            print(f"WARNING: {len(bad)} fixture titles are rejected by the gate: {bad}")
            return 1
        return 0

    cache_dir = Path(args.cache_dir) if args.cache_dir else None
    report = asyncio.run(run(cache_dir=cache_dir, fixture=fixture_path))

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")

    print(f"\nwrote {out}")
    print(json.dumps(report["summary"], indent=2, default=str))
    failed = [name for name, row in report["thresholds"].items() if not row["passed"]]
    if failed:
        print(f"\nTHRESHOLDS NOT MET: {failed}")
        return 1
    print("\nall thresholds met")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
