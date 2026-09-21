"""Pydantic contract for an LLM-synthesized role level.

Every rule here is fail-closed on purpose. A synthesized level becomes a *shared*
taxonomy row that drives the questionnaire, the BARS anchors, the scoring and the
roadmap for every future user who types the same title, so a wrong skill set is
worse than no skill set. There is deliberately no repair step and no fallback:
validation failure means the synthesis is discarded and the user sees today's
error card, which is at least honest.

The numeric bounds are not arbitrary -- they mirror the database so a validated
object cannot violate a constraint downstream:

* ``min_proficiency`` 0..3 matches ``role_level_skills.min_proficiency``'s CHECK
  (``infra/sql/008_role_level_skills.sql`` line 10);
* ``importance`` matches that table's CHECK over ``('core', 'nice_to_have')``;
* ``seniority_rank`` 1..8 is the SAME global band that ``role_levels.
  seniority_rank`` carries for curated levels, so a synthesized level is
  comparable with a curated one without any conversion. Prompt v1 called this
  field ``ordinal_hint`` on a 1-5 scale whose top bucket was open-ended
  ("principal or above"); ``raw_response`` rows written under v1 are still
  replayable through the deprecated alias, and their 1..5 values are valid band
  values. See docs/role-seniority-and-exec-levels-spec.md section 4.
"""

from __future__ import annotations

import re
from typing import List, Literal

from pydantic import (
    AliasChoices,
    BaseModel,
    Field,
    field_validator,
    model_validator,
)

SKILL_KEY_RE = re.compile(r"^[a-z0-9_]{2,48}$")
FUNCTION_SLUG_RE = re.compile(r"^[a-z][a-z0-9_]{1,30}$")

MIN_SKILLS = 5
MAX_SKILLS = 8
MIN_CORE_SKILLS = 3
MAX_TITLE_LEN = 80
MAX_LABEL_LEN = 60
MAX_INDUSTRY_LEN = 60
MAX_RATIONALE_LEN = 300
#: Top of the global seniority band (1 entry .. 8 C-level). Shared with the
#: curated taxonomy and with migration 016; see prompts.ROLE_SYNTHESIS_SYSTEM.
SENIORITY_BAND_MAX = 8


class SynthesizedSkill(BaseModel):
    """One expected skill for a synthesized level."""

    skill_key: str
    label: str = Field(max_length=MAX_LABEL_LEN)
    importance: Literal["core", "nice_to_have"]
    min_proficiency: int

    @field_validator("skill_key")
    @classmethod
    def _key_shape(cls, value: str) -> str:
        key = (value or "").strip()
        if not SKILL_KEY_RE.match(key):
            raise ValueError(
                f"skill_key {value!r} must match {SKILL_KEY_RE.pattern} "
                "(lowercase snake_case, 2-48 chars)"
            )
        return key

    @field_validator("min_proficiency")
    @classmethod
    def _proficiency_range(cls, value: int) -> int:
        # Not clamped. role_level_skills CHECKs 0..3, and a model that returned 4
        # misunderstood the scale -- so the rest of its answer is suspect too.
        if not 0 <= value <= 3:
            raise ValueError(f"min_proficiency {value} outside 0..3")
        return value

    @field_validator("label")
    @classmethod
    def _label_present(cls, value: str) -> str:
        label = (value or "").strip()
        if not label:
            raise ValueError("label must not be empty")
        return label


class SynthesizedLevel(BaseModel):
    """A whole synthesized level, as returned by the model and validated here."""

    canonical_title: str
    function_slug: str
    industry: str = Field(default="", max_length=MAX_INDUSTRY_LEN)
    #: Seniority on the global 1-8 band. ``ordinal_hint`` is accepted as a
    #: deprecated INPUT alias so a v1 ``raw_response`` still parses; it is never
    #: emitted, and nothing converts between the two -- one scale, one field.
    seniority_rank: int = Field(
        validation_alias=AliasChoices("seniority_rank", "ordinal_hint")
    )
    skills: List[SynthesizedSkill]
    rationale: str = Field(default="", max_length=MAX_RATIONALE_LEN)

    @field_validator("canonical_title")
    @classmethod
    def _title_shape(cls, value: str) -> str:
        title = " ".join((value or "").split())
        if not title:
            raise ValueError("canonical_title must not be empty")
        if len(title) > MAX_TITLE_LEN:
            raise ValueError(f"canonical_title longer than {MAX_TITLE_LEN} chars")
        return title

    @field_validator("function_slug")
    @classmethod
    def _slug_shape(cls, value: str) -> str:
        slug = (value or "").strip().lower()
        if not FUNCTION_SLUG_RE.match(slug):
            raise ValueError(
                f"function_slug {value!r} must match {FUNCTION_SLUG_RE.pattern}"
            )
        return slug

    @field_validator("seniority_rank")
    @classmethod
    def _seniority_range(cls, value: int) -> int:
        # Not clamped, for the reason min_proficiency is not clamped: a model
        # that answered 9 misread the band, so the rest of its answer is suspect.
        if not 1 <= value <= SENIORITY_BAND_MAX:
            raise ValueError(
                f"seniority_rank {value} outside 1..{SENIORITY_BAND_MAX}"
            )
        return value

    @model_validator(mode="after")
    def _skill_set_rules(self) -> "SynthesizedLevel":
        count = len(self.skills)
        if not MIN_SKILLS <= count <= MAX_SKILLS:
            raise ValueError(
                f"expected {MIN_SKILLS}-{MAX_SKILLS} skills, got {count}"
            )

        keys = [skill.skill_key for skill in self.skills]
        duplicates = sorted({key for key in keys if keys.count(key) > 1})
        if duplicates:
            raise ValueError(f"duplicate skill_key: {', '.join(duplicates)}")

        core = sum(1 for skill in self.skills if skill.importance == "core")
        if core < MIN_CORE_SKILLS:
            # A level assessed on one core skill and six nice-to-haves produces a
            # questionnaire that cannot distinguish anybody.
            raise ValueError(f"expected at least {MIN_CORE_SKILLS} core skills, got {core}")

        return self

    @property
    def skill_keys(self) -> tuple[str, ...]:
        return tuple(skill.skill_key for skill in self.skills)
