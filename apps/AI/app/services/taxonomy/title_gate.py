"""Decide whether a user-authored title may become a shared taxonomy row.

Role titles are free text. They already reach LLM prompts today
(``trajectory_generation.py`` puts the raw current role in its prompt), so LLM
egress of a title is not a new exposure. Synthesis introduces exactly one new
one: **a title becomes a row every other user can resolve against.** That is
what this gate protects, and why it runs *before* any LLM call rather than
after -- a rejected title costs nothing.

Every outcome is a skip, never an exception, and never a repair. A user whose
title is rejected sees today's honest error card, which is the correct outcome
for "Senior Wizard at [Employer]". A title wrongly *accepted* becomes permanent
and shared, so where the two errors are in tension this errs toward rejecting.

The same gate is applied to the model's own ``canonical_title`` (T8 step 3), so
an employer name that slips the input gate still cannot become a shared row's
display text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .loader import normalize_role_token

MIN_LENGTH = 2
MAX_LENGTH = 80
MAX_TOKENS = 8
MAX_DIGIT_SHARE = 0.40

# Letters, digits, spaces and - / . & ( ) only. Anything else is a signal that
# this is not a job title: emoji, a handle, punctuation from a pasted signature.
_ALLOWED_RE = re.compile(r"^[A-Za-z0-9 \-/.&()]+$")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+")
_URL_RE = re.compile(r"(https?://|www\.)", re.IGNORECASE)

# Reason strings are part of this module's contract: each is emitted as the
# `reason` field of a taxonomy.synthesis.skipped event, so they must stay
# distinct and stable enough to aggregate on.
REASON_EMPTY = "title_empty"
REASON_TOO_SHORT = "title_too_short"
REASON_TOO_LONG = "title_too_long"
REASON_NORMALIZES_TO_NOTHING = "title_normalizes_to_nothing"
REASON_TOO_MANY_TOKENS = "title_too_many_tokens"
REASON_CONTACT_DETAIL = "title_contains_contact_detail"
REASON_DISALLOWED_CHARS = "title_disallowed_characters"
REASON_DIGIT_HEAVY = "title_digit_heavy"


@dataclass(frozen=True)
class TitleGateResult:
    allowed: bool
    reason: str | None = None
    normalized_key: str = ""
    cleaned: str = ""

    def __bool__(self) -> bool:
        return self.allowed


def _allow(cleaned: str, key: str) -> TitleGateResult:
    return TitleGateResult(allowed=True, reason=None, normalized_key=key, cleaned=cleaned)


def _reject(reason: str, cleaned: str = "", key: str = "") -> TitleGateResult:
    return TitleGateResult(allowed=False, reason=reason, normalized_key=key, cleaned=cleaned)


def check_title(raw: str | None) -> TitleGateResult:
    """Return whether ``raw`` may be synthesized, and why not if it may not.

    Order matters for the reason a caller reports, not for correctness: the
    contact-detail check runs before the character-class check so an email
    address is reported as an email rather than as a stray ``@``, which is the
    difference between a countable abuse signal and a shrug.
    """
    cleaned = " ".join((raw or "").split())
    if not cleaned:
        return _reject(REASON_EMPTY)

    if len(cleaned) > MAX_LENGTH:
        return _reject(REASON_TOO_LONG, cleaned)

    # Before the character class: an address or a link is a distinct, countable
    # thing, not merely a disallowed character.
    if "@" in cleaned or _EMAIL_RE.search(cleaned) or _URL_RE.search(cleaned):
        return _reject(REASON_CONTACT_DETAIL, cleaned)

    if not _ALLOWED_RE.match(cleaned):
        return _reject(REASON_DISALLOWED_CHARS, cleaned)

    if len(cleaned) < MIN_LENGTH:
        return _reject(REASON_TOO_SHORT, cleaned)

    tokens = cleaned.split(" ")
    if len(tokens) > MAX_TOKENS:
        return _reject(REASON_TOO_MANY_TOKENS, cleaned)

    letters_and_digits = [ch for ch in cleaned if ch.isalnum()]
    if letters_and_digits:
        digit_share = sum(1 for ch in letters_and_digits if ch.isdigit()) / len(
            letters_and_digits
        )
        if digit_share > MAX_DIGIT_SHARE:
            return _reject(REASON_DIGIT_HEAVY, cleaned)

    # Last, because it is the check whose failure is least self-explanatory: a
    # title of only allowed punctuation ("- / .") reaches here.
    key = normalize_role_token(cleaned)
    if not key:
        return _reject(REASON_NORMALIZES_TO_NOTHING, cleaned)

    return _allow(cleaned, key)
