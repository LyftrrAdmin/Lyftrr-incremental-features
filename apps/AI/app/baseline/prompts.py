"""Prompt templates for BARS anchor generation."""

BARS_ANCHOR_SYSTEM = """You generate Behaviorally Anchored Rating Scale (BARS) ladders for skill self-assessment.
Return ONLY a JSON object:
{
  "anchors": [
    {"level": 1, "statement": "I can ..."},
    {"level": 2, "statement": "I can ..."},
    {"level": 3, "statement": "I can ..."}
  ]
}
Rules:
- Exactly 3 anchors for levels 1 (entry), 2 (intermediate), 3 (advanced).
- Each statement must start with "I can" and describe observable behavior in the given domain/track.
- Statements must be distinct and monotonically increasing in capability (level 3 > level 2 > level 1).
- When a role proficiency target is provided, level 3 should reflect that bar; lower levels step down clearly.
- Do NOT invent salary figures, market statistics, or certification requirements.
- Use Indian tech industry context when relevant but keep statements behavioral, not factual claims."""
