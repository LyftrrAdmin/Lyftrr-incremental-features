"""Pydantic contracts for internal taxonomy routes (Node backend)."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


RoleResolutionConfidence = Literal["high", "medium", "low"]
RoleResolutionMethod = Literal[
    "alias_exact",
    "alias_exact_normalized",
    "fuzzy_alias",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
    # Must be here as well as in services/taxonomy/types.py: this is the union
    # Pydantic validates the response against, so omitting it turns a working
    # synthesis into a 500 at the boundary.
    "llm_synthesized",
    "unresolved",
]


class ResolvedLevelDTO(BaseModel):
    level_id: str
    track_id: str
    ordinal: int
    canonical_title: str
    confidence: RoleResolutionConfidence
    method: RoleResolutionMethod
    score: float


class ResolveProfileRolesRequest(BaseModel):
    current_role: str = ""
    target_role: str = ""
    skill_keys: List[str] = Field(default_factory=list)
    skill_proficiency: dict[str, int] = Field(default_factory=dict)
    years_experience: Optional[int] = None
    resolve_target: bool = True
    industry: str = ""
    professional_function: str = ""
    #: Opt in to the async synthesis stage for the *current* leg only. Defaults
    #: to False so a caller that has not been updated fails safe -- and it is
    #: only half the gate: settings.role_synthesis_enabled must also be true.
    allow_synthesis: bool = False
    #: Opt in to the async synthesis stage for the *target* leg. A separate flag
    #: rather than a widening of ``allow_synthesis``, which is documented above as
    #: current-leg-only: repurposing it would silently switch target synthesis on
    #: for every existing caller, including any not reviewed for the extra
    #: latency. Also only half the gate -- settings.role_synthesis_target_enabled
    #: must be true as well.
    allow_target_synthesis: bool = False
    #: Used for the per-user cap and for attribution on the provenance row.
    #: Never logged, never echoed to the client, never put in a prompt.
    user_id: Optional[str] = None


class ResolveProfileRolesResponse(BaseModel):
    current: Optional[ResolvedLevelDTO] = None
    #: The *trajectory* target. Unchanged semantics, and deliberately ``None``
    #: for an aspirational title: the Reality Check scores the user's goal
    #: against this, so a synthesized level here would score the goal against a
    #: level the user already holds.
    target: Optional[ResolvedLevelDTO] = None
    #: The target level the *baseline questionnaire* asks about. Populated by the
    #: phase-3 target synthesis stage, and read by nothing else. Never copied
    #: into ``target`` -- that is invariant I1, and it is a test, not a comment.
    questionnaire_target: Optional[ResolvedLevelDTO] = None


class ProposeAliasRequest(BaseModel):
    title: str
    skill_keys: List[str] = Field(default_factory=list)
    years_experience: Optional[int] = None
    industry: str = ""
    near_match_level_ids: List[str] = Field(default_factory=list)


class ApplyAliasRequest(BaseModel):
    level_id: str
    alias: str
    source: Literal["editorial_queue", "manual"] = "editorial_queue"
    proposal_id: Optional[int] = None


class ApplyAliasResponse(BaseModel):
    applied: bool
    alias_key: str
    level_id: str
    collided_with: Optional[str] = None
    reason: str = ""


class ProposeAliasResponse(BaseModel):
    action: Literal["add_alias", "propose_level", "none"]
    level_id: Optional[str] = None
    alias: Optional[str] = None
    track_id: Optional[str] = None
    canonical_title: Optional[str] = None
    aliases: List[str] = Field(default_factory=list)
    rationale: str = ""
