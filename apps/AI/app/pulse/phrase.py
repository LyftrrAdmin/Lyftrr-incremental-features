"""Optional LLM phrasing of Pulse insight content; falls back to templates."""

from __future__ import annotations

import logging
from typing import Any, Dict, List

from ..llm.factory import get_chat_provider
from ..services.json_extract import extract_json_object
from ..services.llm_availability import llm_available

log = logging.getLogger("app.pulse.phrase")

_PHRASE_SYSTEM = """You lightly polish career insight card copy for a mentoring product.
Return ONLY JSON:
{
  "insights": [
    {
      "insightType": "exact type from input",
      "triggeringEventId": "exact id from input",
      "content": {
        "title": "short title",
        "description": "1-2 sentences",
        "rationale": "why this insight was shown",
        "ctaUrl": "exact url from input",
        "ctaLabel": "short button label"
      }
    }
  ]
}
Rules:
- Keep the same insightType, triggeringEventId, ctaUrl for each item.
- Preserve meaning; do not invent facts, salaries, or credentials.
- Keep tone natural and concise. No emojis.
"""


async def phrase_insights(insights: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Try LLM phrasing; on any failure return the input content unchanged."""
    if not insights:
        return insights
    if not llm_available():
        return insights

    try:
        chat = get_chat_provider()
        lines = ["Polish these insights:"]
        for item in insights:
            content = item.get("content") or {}
            lines.append(
                f"- type={item.get('insightType')} event={item.get('triggeringEventId')} "
                f"title={content.get('title')} description={content.get('description')} "
                f"rationale={content.get('rationale')} ctaUrl={content.get('ctaUrl')} "
                f"ctaLabel={content.get('ctaLabel')}"
            )
        text = await chat.complete(
            [
                {"role": "system", "content": _PHRASE_SYSTEM},
                {"role": "user", "content": "\n".join(lines)},
            ],
            temperature=0.3,
        )
        raw = extract_json_object(text)
        phrased = raw.get("insights") if isinstance(raw, dict) else None
        if not isinstance(phrased, list) or len(phrased) != len(insights):
            return insights

        by_event = {
            str(p.get("triggeringEventId")): p
            for p in phrased
            if isinstance(p, dict)
        }
        out: List[Dict[str, Any]] = []
        for original in insights:
            event_id = str(original.get("triggeringEventId") or "")
            alt = by_event.get(event_id)
            if not alt:
                out.append(original)
                continue
            alt_content = alt.get("content")
            if not isinstance(alt_content, dict):
                out.append(original)
                continue
            merged_content = {
                "title": str(alt_content.get("title") or original["content"]["title"]),
                "description": str(
                    alt_content.get("description") or original["content"]["description"]
                ),
                "rationale": str(
                    alt_content.get("rationale") or original["content"]["rationale"]
                ),
                "ctaUrl": str(original["content"]["ctaUrl"]),
                "ctaLabel": str(
                    alt_content.get("ctaLabel") or original["content"]["ctaLabel"]
                ),
            }
            out.append(
                {
                    "insightType": original["insightType"],
                    "triggeringEventId": original["triggeringEventId"],
                    "content": merged_content,
                }
            )
        return out
    except Exception:
        log.exception("pulse.phrase_failed")
        return insights
