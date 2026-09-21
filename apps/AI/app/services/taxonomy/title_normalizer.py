"""Free-text role-title normalization for role resolution.

Deliberately separate from :func:`loader.normalize_role_token`, which strips
*every* non-alphanumeric character ("SDE-1" -> "sde1"). That is the right shape
for an exact-match index key but the wrong one here: acronym expansion and
``token_set_ratio`` both need word boundaries to survive.

Everything here is a pure function with no module state and no import from
``loader`` — ``loader`` already carries a circular-import workaround for
``role_resolution``, and a second cycle would be worse.
"""

from __future__ import annotations

import re
from typing import Dict, List, Tuple

__all__ = [
    "normalize_title",
    "expand_acronyms",
    "strip_seniority",
    "ACRONYMS",
    "SENIORITY_ORDINALS",
]

_NON_ALNUM = re.compile(r"[^a-z0-9]+")

# Whole-token replacements, applied after lowercasing. Kept deliberately small:
# every entry is a claim about what users mean, not a guess.
ACRONYMS: Dict[str, str] = {
    "sde": "software development engineer",
    "swe": "software engineer",
    "sdet": "software development engineer in test",
    "mts": "member of technical staff",
    "em": "engineering manager",
    "tpm": "technical program manager",
    "sre": "site reliability engineer",
    "ds": "data scientist",
    "ba": "business analyst",
}

# Seniority phrase -> a rung on the GLOBAL seniority band, the same 1-8 band
# that `role_levels.seniority_rank` carries:
#
#   1 entry/graduate | 2 mid | 3 senior | 4 staff/lead
#   5 principal/senior manager | 6 director | 7 VP | 8 C-level
#
# These values used to be track-relative ordinals, read by
# role_resolution._level_in_track_by_ordinal against `role_levels.ordinal` --
# which is a per-track allocation key, not a seniority. They now feed
# _level_in_track_by_seniority, which picks the level with the NEAREST
# seniority_rank, so a track need not occupy every rung.
SENIORITY_ORDINALS: Dict[str, int] = {
    "i": 1,
    "1": 1,
    "junior": 1,
    "jr": 1,
    "associate": 1,
    "entry": 1,
    "entry level": 1,
    "new grad": 1,
    "l3": 1,
    "ii": 2,
    "2": 2,
    "senior": 3,
    "sr": 3,
    "iii": 4,
    "3": 4,
    "staff": 4,
    "lead": 4,
    "iv": 5,
    "4": 5,
    "principal": 5,
    "distinguished": 5,
    "v": 5,
    "5": 5,
    "director": 6,
    "vp": 7,
    "vice president": 7,
    "svp": 7,
    "chief": 8,
}

# Longest phrase first so "entry level" wins over the bare "entry" sitting at
# the same position.
_SENIORITY_PHRASES: List[Tuple[Tuple[str, ...], int]] = sorted(
    ((tuple(phrase.split()), ordinal) for phrase, ordinal in SENIORITY_ORDINALS.items()),
    key=lambda item: len(item[0]),
    reverse=True,
)
_MAX_PHRASE_LEN = max(len(tokens) for tokens, _ in _SENIORITY_PHRASES)


def normalize_title(value: str | None) -> str:
    """Lowercase, punctuation -> space, whitespace collapsed.

    "SDE-1" -> "sde 1"; "Tech Lead (IC)" -> "tech lead ic".
    """
    if not value:
        return ""
    return _NON_ALNUM.sub(" ", value.lower()).strip()


def expand_acronyms(value: str | None) -> str:
    """Replace known acronym tokens with their expansions.

    Operates on whole tokens only, so "ds" expands but "ads" does not. Input is
    normalized first, so callers may pass a raw title.
    """
    norm = normalize_title(value)
    if not norm:
        return ""
    return " ".join(ACRONYMS.get(tok, tok) for tok in norm.split())


def strip_seniority(value: str | None) -> Tuple[str, int | None]:
    """Remove the first seniority marker and return ``(base_title, ordinal)``.

    Scans left to right and, at each position, prefers the longest phrase that
    matches — so "Entry Level Engineer" yields ordinal 1 once, not twice. Only
    one marker is removed: "Senior Staff Engineer" -> ("staff engineer", 2),
    which still hits the "Staff Engineer" alias downstream.

    The base title is what fuzzy matching runs on. Matching raw titles instead
    would collapse "Software Engineer I" and "Software Engineer II", which
    differ by a single character and defeat every string metric.
    """
    norm = normalize_title(value)
    if not norm:
        return "", None

    tokens = norm.split()
    for i in range(len(tokens)):
        for span in range(min(_MAX_PHRASE_LEN, len(tokens) - i), 0, -1):
            window = tuple(tokens[i : i + span])
            for phrase, ordinal in _SENIORITY_PHRASES:
                if len(phrase) == span and phrase == window:
                    base = tokens[:i] + tokens[i + span :]
                    return " ".join(base), ordinal
    return norm, None
