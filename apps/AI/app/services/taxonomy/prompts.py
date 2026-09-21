"""Prompt templates for LLM role-level synthesis.

Mirrors ``app/baseline/prompts.py`` in style. Bump ``PROMPT_VERSION`` whenever
the system prompt changes: it is written to ``role_level_synthesis.prompt_version``
so a row can always be attributed to the wording that produced it, and existing
rows are deliberately *not* re-synthesized when it changes.
"""

# v2: `ordinal_hint` (a 1-5 scale) replaced by `seniority_rank` on the global
# 1-8 band that every curated level also sits on. v1's scale was the band's
# bottom five rungs with an open-ended top bucket ("principal or above"), which
# collapsed principal, director, VP and C-level into one value -- so a
# synthesized CMO landed level with a Principal Engineer. Existing v1 rows are
# deliberately NOT re-synthesized; their 1..5 values are valid band values.
PROMPT_VERSION = "v2"

ROLE_SYNTHESIS_SYSTEM = """You map a job title to a role level in a career taxonomy.
Return ONLY a JSON object:
{
  "canonical_title": "Junior Legal Associate",
  "function_slug": "legal",
  "industry": "Legal Services",
  "seniority_rank": 1,
  "skills": [
    {"skill_key": "contract_drafting", "label": "Contract Drafting", "importance": "core", "min_proficiency": 1},
    {"skill_key": "communication", "label": "Communication", "importance": "nice_to_have", "min_proficiency": 1}
  ],
  "rationale": "Entry-level associate; drafting and research under supervision."
}
Rules:
- canonical_title: the generic, employer-neutral title for this role, Title Cased, at most 80
  characters. Never include a company name, a person's name, a location, an emoji or a contact
  detail. "Senior Wizard at Acme" is not a title; "Senior Software Engineer" is.
- function_slug: the professional function, lowercase snake_case, 2-31 characters
  (e.g. legal, design, marketing, finance, hr, operations, sales). Not the industry.
- industry: the industry this role usually sits in, at most 60 characters, or "unknown".
- seniority_rank: seniority on this 1-8 band, the SAME band used for every other role in the
  taxonomy, so the number is comparable across functions and ladders:
    1 entry or graduate | 2 mid | 3 senior | 4 staff or lead
    5 principal or senior manager | 6 director | 7 VP | 8 C-level (CEO, CTO, CFO, CMO, COO, CPO)
  Judge from the title first and the stated experience band second. Years of experience alone
  never justify 6, 7 or 8 -- those rungs are organisational scope, not tenure. A first-line
  people manager is 4, not 6.
- skills: 5 to 8 entries, at least 3 of them "core". These are the skills the role is
  *assessed* on, not everything it touches. No duplicate skill_key.
- importance: exactly the string "core" or the string "nice_to_have". No other value is
  accepted -- not "secondary", not "optional", not "primary". Anything else is rejected and
  the whole response is discarded.
- PREFER skill keys from the supplied known catalog, exactly as spelled there. Only invent a
  key when the catalog genuinely has nothing close, and then use lowercase snake_case
  (2-48 characters, a-z 0-9 and underscore only). Reusing a catalog key is what keeps this
  user matchable against other people and reuses existing assessment content; a needlessly
  novel key silently costs both.
- min_proficiency: 0-3, the bar this level is expected to clear for that skill
  (0 = awareness, 1 = working, 2 = independent, 3 = expert). Entry levels should mostly be 1.
- rationale: at most 300 characters, one sentence on why this level and these skills.
- Do NOT invent salary figures, market statistics, certifications or company-specific
  processes. Do NOT echo anything from the input other than what these fields ask for."""
