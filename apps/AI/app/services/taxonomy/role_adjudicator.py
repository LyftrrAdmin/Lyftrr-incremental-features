"""Pick among candidate levels the deterministic tiers could not separate.

Reached only via ``role_resolution.adjudication_request_for``, which returns
``None`` for anything the tiers settled confidently -- 8 of 10 titles on the
measured sample. The model may answer ONLY with a level_id from the supplied
shortlist, or null. A free-text answer would put an arbitrary string where a
level_id belongs, which is exactly how an unresolvable ``nearer_role`` reached
the Reality Check modal in the realism work.

The shortlist deliberately does NOT say which candidate the deterministic tiers
preferred (``deterministic_level_id`` never enters the prompt). Showing it
would launder the existing guess rather than test it.

The candidate ``score`` is also deliberately withheld from the prompt. It is on
the skills-coverage 0-100 scale for a candidate the ranking itself surfaced,
but for an INJECTED candidate -- the guaranteed inclusion of
``deterministic_level_id`` that ``adjudication_request_for`` performs when the
ranking would otherwise omit it -- the score comes from a different
evidentiary basis: it skipped the synthetic-track and discriminating-overlap
filters and can be YoE-bonus-only. The two numbers are not comparable, but
nothing in the request tells the model that; showing both as plain
"score: 36.3" fields would let it read the injected candidate's (often lower)
number as evidence against the very answer this whole detour exists to test
fairly. Track and seniority rank carry the ordering signal a human would want
instead, without smuggling in a number that means two different things
depending on which candidate it is attached to.
"""

from __future__ import annotations

import logging
from typing import List, Optional, Tuple

from pydantic import BaseModel, ConfigDict, ValidationError, field_validator

from ...llm.factory import get_chat_provider
from ...observability import emit_json
from ..json_extract import extract_json_object
from ..llm_schema_reflect import (
    complete_with_schema_reflection,
    format_validation_errors,
)
from .role_resolution import AdjudicationRequest

log = logging.getLogger("app.taxonomy.role_adjudicator")

#: Part of the cache key (Task 3), so a prompt change invalidates by
#: construction rather than by a manual purge.
PROMPT_VERSION = "v1"

MAX_REASON_CHARS = 200

_SYSTEM = """You map a job title to one role level from a fixed list.

You are given a person's title and 2-5 CANDIDATE LEVELS that an automated resolver could not tell
apart. Decide which candidate best describes the work this person actually does.

Return ONLY this JSON object and nothing else:
{"level_id": "<one of the candidate level_id values>" or null,
 "confidence": "low"|"medium"|"high",
 "reason": "<one short sentence>"}

Rules:
- "level_id" MUST be one of the candidate level_id values, copied exactly. Do not invent a level_id, do
  not return a job title, and do not return a level that is not on the list.
- "level_id" must be null when none of the candidates genuinely describes this person. Null is a real
  answer, not a failure -- a wrong level is worse than no level, because everything downstream is scored
  against it.
- Weigh the seniority rank and the core skills of each candidate against the person's stated title and
  any skills or years of experience given. A title containing a seniority word is weak evidence; the
  actual scope and nature of the work is strong evidence.
- "confidence" is "high" only when one candidate clearly fits and the others clearly do not.
- "reason" is one short sentence for a human reading logs. Nothing depends on it."""


class AdjudicationVerdict(BaseModel):
    model_config = ConfigDict(extra="ignore")

    level_id: Optional[str] = None
    confidence: str
    reason: str = ""

    @field_validator("level_id")
    @classmethod
    def _blank_is_null(cls, v: Optional[str]) -> Optional[str]:
        text = str(v or "").strip()
        return text or None

    @field_validator("confidence")
    @classmethod
    def _confidence_vocab(cls, v: str) -> str:
        val = str(v or "").strip().lower()
        if val not in ("low", "medium", "high"):
            raise ValueError("must be one of: low, medium, high")
        return val

    @field_validator("reason")
    @classmethod
    def _truncate_reason(cls, v: str) -> str:
        return str(v or "").strip()[:MAX_REASON_CHARS]


def parse_adjudication_verdict(
    text: str,
    *,
    allowed_level_ids: frozenset[str],
) -> Tuple[bool, Optional[AdjudicationVerdict], List[str]]:
    """``parse_and_validate`` for ``complete_with_schema_reflection``."""
    try:
        raw = extract_json_object(text)
    except Exception as exc:  # malformed / no JSON at all
        return False, None, [f"response was not a JSON object: {exc}"]
    try:
        verdict = AdjudicationVerdict.model_validate(raw)
    except ValidationError as exc:
        return False, None, format_validation_errors(exc)
    if verdict.level_id is not None and verdict.level_id not in allowed_level_ids:
        return (
            False,
            None,
            [
                f'"level_id" must be one of {sorted(allowed_level_ids)} or null; '
                f'got "{verdict.level_id}"'
            ],
        )
    return True, verdict, []


def _render_request(req: AdjudicationRequest) -> str:
    lines = [f"TITLE: {req.title}", "", "CANDIDATE LEVELS:"]
    for c in req.candidates:
        skills = ", ".join(c.core_skills) or "(none recorded)"
        rank = "unknown" if c.seniority_rank is None else str(c.seniority_rank)
        # Deliberately no score field here -- see the module docstring.
        lines.append(
            f'- level_id: "{c.level_id}" | title: {c.canonical_title} | track: {c.track_id} '
            f"| seniority rank: {rank} | core skills: {skills}"
        )
    return "\n".join(lines)


async def adjudicate(req: AdjudicationRequest) -> Optional[AdjudicationVerdict]:
    """Ask the model to pick. ``None`` when no provider is configured.

    Raises ``SchemaReflectionExhausted`` when the model cannot produce a valid
    answer; the caller floors to the deterministic pick.
    """
    chat = get_chat_provider()
    if chat is None:
        return None

    allowed = frozenset(c.level_id for c in req.candidates)
    messages = [
        {"role": "system", "content": _SYSTEM},
        {"role": "user", "content": _render_request(req) + "\n\nReturn the JSON verdict."},
    ]
    verdict, meta = await complete_with_schema_reflection(
        chat,
        messages,
        lambda text: parse_adjudication_verdict(text, allowed_level_ids=allowed),
        event_prefix="taxonomy.adjudicate",
    )
    emit_json(
        log,
        logging.INFO,
        "taxonomy.adjudicated",
        title=req.title[:80],
        reason=req.reason,
        chose=verdict.level_id,
        deterministic=req.deterministic_level_id,
        agreed=(verdict.level_id == req.deterministic_level_id),
        attempts=getattr(meta, "attempts", None),
    )
    return verdict
