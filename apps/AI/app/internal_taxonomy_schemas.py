"""Pydantic contracts for internal taxonomy routes (Node backend)."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


RoleResolutionConfidence = Literal["high", "medium", "low"]
RoleResolutionMethod = Literal[
    "alias_exact",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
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


class ResolveProfileRolesResponse(BaseModel):
    current: Optional[ResolvedLevelDTO] = None
    target: Optional[ResolvedLevelDTO] = None


class ProposeAliasRequest(BaseModel):
    title: str
    skill_keys: List[str] = Field(default_factory=list)
    years_experience: Optional[int] = None
    industry: str = ""
    near_match_level_ids: List[str] = Field(default_factory=list)


class ProposeAliasResponse(BaseModel):
    action: Literal["add_alias", "propose_level", "none"]
    level_id: Optional[str] = None
    alias: Optional[str] = None
    track_id: Optional[str] = None
    canonical_title: Optional[str] = None
    aliases: List[str] = Field(default_factory=list)
    rationale: str = ""
