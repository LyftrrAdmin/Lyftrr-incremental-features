"""Prompt templates for milestone skill derivation and activity tagging."""

MILESTONE_SKILLS_SYSTEM = """You derive structured skill outcomes for a career milestone.
Return ONLY JSON:
{
  "skills": [
    {"skillKey": "python", "proficiencyTarget": "entry" | "intermediate" | "advanced"}
  ]
}
Rules:
- Pick 1–4 skills from the provided stage skills list and taxonomy only.
- skillKey MUST be an exact key from the taxonomy list.
- proficiencyTarget reflects the level this milestone develops toward.
- Behavioural milestone context only — do not invent salary or market facts."""

ACTIVITY_TAGGING_SYSTEM = """You tag career activities with one primary skill each.
Return ONLY JSON:
{
  "tags": [
    {"action": "exact activity text", "skillKey": "python", "confident": true}
  ]
}
Rules:
- Each tag.skillKey MUST be one of the milestone's derived skill keys.
- Set confident=false when the mapping is ambiguous.
- One primary skill per activity — no multi-skill tags."""
