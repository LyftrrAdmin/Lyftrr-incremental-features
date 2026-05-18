"""Normalize career search queries so abbreviations match catalog text (SDE-1 vs sde1, etc.).

Used at query time by ``trajectory_retrieval.fetch_trajectory_search`` (FTS string + ILIKE
patterns). Indexing of catalog text is ``trajectory_persist.build_search_blob`` —
see ``../../docs/trajectory-lexical-retrieval.md``.
"""

from __future__ import annotations

import re
from typing import List, Tuple

# Extra FTS tokens / ILIKE hints when users say modern role titles (aligned with typical catalogs).
_MODERN_ENGINEERING_TITLES = (
    "Software Engineer SWE SDE Developer IC implementation shipping product "
    "Senior Software Engineer Staff Engineer Principal Engineer"
)

# SDE-1 / sd1 / etc. — shared by retrieval expansion + RAG level hints
IC_LEVEL_ONE_RE = re.compile(
    r"\b(?:"
    r"sde\s*[- ]?\s*1|sd\s*[- ]?\s*1|sd\s*e\s*[- ]?\s*1|"
    r"sde1|sd1|sd\s*e\s*1"
    r")\b",
    re.I,
)


def augment_query_for_retrieval(q: str) -> Tuple[str, List[str]]:
    """
    Returns:
      - fts_query: passed to websearch_to_tsquery (includes synonym tokens).
      - ilike_patterns: distinct LIKE patterns (with %); ANY-match on titles / aliases.
    """
    base = (q or "").strip()
    if not base:
        return "", []

    lower = base.lower()
    extra_fts_tokens: List[str] = []
    patterns: List[str] = [f"%{base}%"]

    # --- IC level shorthand (hyphen/spacing variants rarely match plain ILIKE) ---
    if IC_LEVEL_ONE_RE.search(lower):
        extra_fts_tokens.extend(
            [
                "SDE-1",
                "SDE I",
                "SDE1",
                "Software Engineer I",
                "Junior Software Engineer",
                "Junior Engineer",
                "Software Developer",
                "Entry Level",
                "New Grad",
                "L3",
                "IC",
            ]
        )
        patterns.extend(
            [
                "%SDE-1%",
                "%SDE I%",
                "%SDE_1%",
                "%Software Engineer I%",
                "%Junior%",
                "%Software Developer%",
            ]
        )

    _lvl2 = re.compile(r"\b(?:sd\s*e?\s*2|sde\s*[- ]?\s*2|sde2|sd2)\b", re.I)
    if _lvl2.search(lower):
        extra_fts_tokens.extend(
            ["SDE-2", "SDE II", "Senior Software Engineer", "Software Engineer III", "SDE 2"]
        )
        patterns.extend(["%SDE-2%", "%SDE II%", "%Senior Software Engineer%", "%Senior Developer%"])

    _lvl3 = re.compile(
        r"\b(?:sd\s*e?\s*3|sde\s*[- ]?\s*3|sde3|sd3|sde\s*[- ]?\s*iii)\b",
        re.I,
    )
    if _lvl3.search(lower):
        extra_fts_tokens.extend(
            ["SDE-3", "SDE III", "Staff Engineer", "Principal Engineer", "Senior Staff"]
        )
        patterns.extend(["%Staff Engineer%", "%Principal Engineer%", "%SDE-3%", "%SDE III%"])

    # --- Band labels: Software Engineer (L1), SWE L2, IC4-style wording ---
    if re.search(r"\(\s*l\s*[123]\s*\)|\bswe\s*l\s*[123]\b|\blevel\s*[123]\b|\blic\s*[1234]\b", lower):
        extra_fts_tokens.extend(
            ["Software Engineer I", "Software Engineer II", "SDE-1", "SDE-2", "Senior Software Engineer"]
        )
        patterns.extend(["%Software Engineer I%", "%Software Engineer II%", "%SDE-1%", "%SDE-2%"])

    # --- Modern / startup-friendly titles → bridge to catalog SWE / SDE language ---
    if re.search(
        r"\b(?:product\s+engineer|founding\s+engineer|core\s+engineer|platform\s+engineer|"
        r"application\s+engineer|backend\s+engineer|frontend\s+engineer|full[\s-]?stack\s+engineer|"
        r"api\s+engineer|devops\s+engineer|infrastructure\s+engineer|systems\s+engineer|"
        r"data\s+platform\s+engineer|engineering\s+specialist)\b",
        lower,
    ):
        extra_fts_tokens.append(_MODERN_ENGINEERING_TITLES)
        patterns.extend(
            [
                "%Software Engineer%",
                "%Software Developer%",
                "%SDE-%",
            ]
        )

    # --- Role family synonyms (helps "developer" vs "engineer") ---
    if re.search(r"\bdeveloper\b", lower) and not re.search(r"\bengineer\b", lower):
        extra_fts_tokens.append("software engineer engineer SWE SDE")
    if re.search(r"\bengineer\b", lower) and not re.search(r"\bdeveloper\b", lower):
        extra_fts_tokens.append("software developer programmer")

    if re.search(r"\bjunior\b|\bentry\b|\bjr\.?\b", lower):
        extra_fts_tokens.extend(["Junior", "SDE-1", "Associate", "Intern"])
        patterns.extend(["%Junior%", "%SDE-1%", "%Associate%"])

    # --- EM / manager shorthand ---
    if re.search(r"\bem\b|\beng\.?\s*managers?\b", lower):
        extra_fts_tokens.extend(["Engineering Manager", "engineering manager EM"])
        patterns.extend(["%Engineering Manager%", "%engineering manager%"])

    fts_query = base
    if extra_fts_tokens:
        fts_query = f"{base} {' '.join(extra_fts_tokens)}"

    # Dedupe patterns while preserving order (Postgres ILIKE ANY)
    seen: set[str] = set()
    uniq_patterns: List[str] = []
    for p in patterns:
        if p not in seen:
            seen.add(p)
            uniq_patterns.append(p)

    return fts_query.strip(), uniq_patterns


def rag_level_hints(raw_q: str) -> tuple[bool, bool]:
    """
    Returns:
      mentions_junior_ic — SDE1 / sd1-style shorthand OR explicit junior/entry wording.
      targets_management — moving toward EM / engineering management (not Tech Lead ambiguity).
    """
    q = (raw_q or "").strip()
    if not q:
        return False, False

    lower = q.lower()

    junior_ic = bool(IC_LEVEL_ONE_RE.search(lower)) or bool(
        re.search(r"\bjunior\b|\bentry[\s-]level\b|\bjr\.?\s+engineer\b|\bassociate\s+software\b", lower)
    )

    targets_management = bool(
        re.search(
            r"\b(?:engineering\s+)?manager\b|\btowards?\s+management\b|"
            r"\bic[\s-]to[\s-]management\b|\bmanagement\s+track\b|\bpeople\s+management\b|"
            r"\bbecome\s+(?:an?\s+)?(?:engineering\s+)?manager\b",
            lower,
        )
    )

    return junior_ic, targets_management


def normalize_rag_query_fingerprint(q: str) -> str:
    """
    Stable key for deduplicating on-demand RAG catalog rows: same normalized text → one DB record.
    Lowercase, collapse internal whitespace; no semantic paraphrase matching.
    """
    return " ".join((q or "").lower().split()).strip()
