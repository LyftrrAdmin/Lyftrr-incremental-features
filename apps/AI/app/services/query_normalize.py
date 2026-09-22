"""Normalize career search queries using taxonomy alias expansion.

Used at query time by ``trajectory_retrieval.fetch_trajectory_search`` (FTS string + ILIKE
patterns). Indexing of catalog text is ``trajectory_persist.build_search_blob`` —
see ``../../docs/trajectory-lexical-retrieval.md``.
"""

from __future__ import annotations

import re
from typing import List, Tuple

from .taxonomy.loader import expand_aliases_for_text, lookup_level

# SDE-1 / sd1 — used by rag_level_hints fallback when taxonomy does not resolve roles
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

    fts_tokens, patterns = expand_aliases_for_text(base)
    if not patterns:
        patterns = [f"%{base}%"]
    else:
        seen: set[str] = set()
        ordered = [f"%{base}%"]
        seen.add(ordered[0])
        for p in patterns:
            if p not in seen:
                seen.add(p)
                ordered.append(p)
        patterns = ordered

    fts_query = base
    if fts_tokens:
        fts_query = f"{base} {' '.join(dict.fromkeys(fts_tokens))}"

    return fts_query.strip(), patterns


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

    start_lv = lookup_level(q)
    target_lv = None
    for token in re.split(r"\b(?:to|towards?|into|→)\b", lower, maxsplit=1):
        if token.strip():
            hit = lookup_level(token.strip())
            if hit is not None:
                if start_lv is None:
                    start_lv = hit
                else:
                    target_lv = hit
                    break

    if start_lv is not None and target_lv is not None:
        junior_ic = start_lv.seniority_rank is not None and start_lv.seniority_rank <= 1
        targets_management = (
            target_lv.ladder_kind == "management" and start_lv.ladder_kind != "management"
        )
        return junior_ic, targets_management

    junior_ic = bool(IC_LEVEL_ONE_RE.search(lower)) or bool(
        re.search(
            r"\bjunior\b|\bentry[\s-]level\b|\bjr\.?\s+engineer\b|\bassociate\s+software\b",
            lower,
        )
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
