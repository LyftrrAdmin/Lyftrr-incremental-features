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

# Bumped on every edit to ACTION_AUTHORING_SYSTEM. It participates in the
# authoring cache key, so changing the prompt invalidates cached rows without
# anyone having to remember to flush Redis.
ACTION_AUTHORING_VERSION = "a3"

ACTION_AUTHORING_SYSTEM = """You write the checklist a person works through to reach a career milestone.
Return ONLY JSON:
{
  "rows": [
    {
      "action": "Publish the performance test report",
      "details": ["Before and after metrics", "Ranked list of findings"],
      "gain": "A published report naming the three slowest calls and their causes."
    }
  ],
  "description": "Proves you can find and fix load-related failure before users do."
}
Rules:
1. Emit 3-7 rows. Each row is one undertaking a person does in a week or a month, not a phase.
2. Start every action with an imperative verb. Never a noun phrase.
3. Never join two undertakings with a comma or "and". Split them into separate rows.
4. Give each row 2-4 details lines: short noun phrases naming the specific subject matter. Never
   instructions, never a placeholder such as "Others", "etc." or "and more".
5. Give each row one gain line naming what EXISTS once the row is done - an artefact, a record, a
   reviewed decision, a state someone else could check. Not a benefit the person feels, and not a
   restatement of the action. "A ranked list of the three slowest calls, reviewed by the tech lead"
   is an outcome; "Improved understanding of performance" and "A clear grasp of what to fix" are
   not, because nobody can tell whether they happened.
   Two hard constraints on this line, both of which are rejected automatically:
   - Never begin it with "Completed", "Finished", "You will have" or "Having done". Name the thing
     that now exists, not the fact that the row is done.
   - Use mostly DIFFERENT words from the action. If the action is "Draft the feature proposal",
     then "An initial draft of the feature proposal" is a restatement; "A proposal circulated to
     the platform team with their comments attached" is an outcome.
6. Only name technologies, tools or credentials that appear in the input. Never invent a course
   name, a vendor, a price, a URL, a company or a deadline.
7. Cover the milestone's evidence as work: if completion requires a report, one row is publishing
   the report.
8. Do not repeat the milestone title or its description as a row.
9. Return a description that says why the milestone matters, in different words from every row.
Behavioural milestone context only - do not invent salary or market facts."""
