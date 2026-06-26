"""Structured salary facts extracted from web search."""

from __future__ import annotations

from pydantic import BaseModel, Field


class SalaryTierFacts(BaseModel):
    min_inr: int = Field(..., ge=0)
    max_inr: int = Field(..., ge=0)
    median_inr: int = Field(..., ge=0)


class RoleSalaryFacts(BaseModel):
    role_title: str = ""
    tier_1: SalaryTierFacts | None = None
    tier_2: SalaryTierFacts | None = None


class GroundedSalaryFacts(BaseModel):
    start_role: RoleSalaryFacts | None = None
    target_role: RoleSalaryFacts | None = None
    source_urls: list[str] = Field(default_factory=list)
    data_confidence_score: float = Field(default=0.72, ge=0.0, le=1.0)
    search_query_count: int = 0
