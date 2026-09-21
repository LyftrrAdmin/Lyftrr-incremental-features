"""Pydantic contracts for internal trajectory BFF routes (Node worker)."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


FOCUS_ACTION_COUNT = 3
MAX_ACTION_TEXT_LEN = 200
MAX_CHANGE_SUMMARY_LINES = 5
MAX_CHANGE_SUMMARY_LINE_LEN = 160
MAX_CHANGE_SUMMARY_RATIONALE_LEN = 200

ChangeSummaryCategory = Literal[
    "skill_gap",
    "milestone",
    "stage",
    "salary",
    "timeline",
    "skills",
    "other",
]
FocusSource = Literal["llm", "deterministic_fallback"]


class ProfileSnapshot(BaseModel):
    current_role: str = ""
    target_role: str = ""
    years_experience: int = 0
    skills: List[str] = Field(default_factory=list)
    industry: str = ""
    career_ambition: Optional[str] = None
    target_timeline: Optional[str] = None
    resolved_current_level_id: Optional[str] = None
    resolved_target_level_id: Optional[str] = None
    role_resolution_input_hash: Optional[str] = None
    professional_function: str = ""
    movement_type: Optional[str] = None
    salary_dip_comfort: Optional[str] = None
    # Canonical skill_key → BARS 0–3 from user_skills
    skill_proficiency: Dict[str, int] = Field(default_factory=dict)


class GeneratePathsRequest(BaseModel):
    profile: ProfileSnapshot
    # Optional internal model-picker override (e.g. "gemini-3.5-flash",
    # "gemini-2.5-flash" — see llm/model_registry.py). Omitted/None uses
    # the default configured model; unrelated to normal end-user requests.
    model: Optional[str] = None


EdgeScenario = Literal[
    "unrealistic_timeline",
    "unrealistic_domain_switch",
    "reverse_transition",
    "declining_ai_disrupted_field",
    "conflicting_goals",
    "non_standard_target_role",
    "skills_without_credentials",
]


class SuggestedNearTermTarget(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str
    timeline_label: str = Field(..., alias="timelineLabel")
    catalog_trajectory_id: Optional[str] = Field(
        default=None,
        alias="catalogTrajectoryId",
    )
    rationale: str = ""


class RealityCheckSignals(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    level_distance: int = Field(..., alias="levelDistance")
    movement: str
    stated_timeline_months: Optional[int] = Field(
        default=None,
        alias="statedTimelineMonths",
    )
    catalog_typical_months_min: Optional[int] = Field(
        default=None,
        alias="catalogTypicalMonthsMin",
    )
    catalog_typical_months_max: Optional[int] = Field(
        default=None,
        alias="catalogTypicalMonthsMax",
    )
    domain_switch: bool = Field(..., alias="domainSwitch")


class RealityCheckResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    aspiration_realism_score: int = Field(
        ...,
        alias="aspirationRealismScore",
        ge=0,
        le=100,
    )
    requires_reality_check: bool = Field(..., alias="requiresRealityCheck")
    edge_scenario: Optional[EdgeScenario] = Field(default=None, alias="edgeScenario")
    headline: str
    goal_summary: str = Field(..., alias="goalSummary")
    selected_timeline_label: str = Field(..., alias="selectedTimelineLabel")
    typical_timeline_label: str = Field(..., alias="typicalTimelineLabel")
    typical_timeline_caption: str = Field(..., alias="typicalTimelineCaption")
    achieved_in_timeline_pct_label: str = Field(
        ...,
        alias="achievedInTimelinePctLabel",
    )
    achieved_in_timeline_caption: str = Field(
        ...,
        alias="achievedInTimelineCaption",
    )
    realistic_nearest_step: str = Field(..., alias="realisticNearestStep")
    realistic_nearest_step_caption: str = Field(
        ...,
        alias="realisticNearestStepCaption",
    )
    suggested_near_term_targets: List[SuggestedNearTermTarget] = Field(
        default_factory=list,
        alias="suggestedNearTermTargets",
    )
    # Which role the path cards were actually scored and ordered against. When
    # the reality check fires with a usable nearer step, the cards are matched
    # against THAT role rather than the stated ask (spec Sec 7.3); the stated
    # ask is kept as long-term context and stays on the page. Declared here
    # because pydantic drops undeclared keys -- without these three the
    # re-target would be inferable only from the numbers, which is exactly the
    # failure mode this pass exists to end.
    retargeted_to_nearer_goal: bool = Field(
        default=False,
        alias="retargetedToNearerGoal",
    )
    stated_target: Optional[str] = Field(default=None, alias="statedTarget")
    effective_target: Optional[str] = Field(default=None, alias="effectiveTarget")
    effective_target_level_id: Optional[str] = Field(
        default=None,
        alias="effectiveTargetLevelId",
    )
    signals: RealityCheckSignals


class GeneratePathsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    paths: List[Dict[str, Any]]
    reality_check: RealityCheckResponse = Field(..., alias="realityCheck")


class TrajectorySummaryRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(..., alias="catalogTrajectoryId")
    profile: Optional[ProfileSnapshot] = None


class TrajectorySummaryHeader(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str
    subtitle: str = ""
    transition_type: str = Field(default="", alias="transitionType")
    track_label: str = Field(default="", alias="trackLabel")
    stage_count: int = Field(default=0, alias="stageCount", ge=0)
    typical_timeline_label: str = Field(..., alias="typicalTimelineLabel")
    difficulty: str = ""
    provenance: str = "curated"


class CareerOutlookNode(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    kind: Literal["current", "stage"]
    label: str
    role_title: str = Field(..., alias="roleTitle")
    timeline_label: Optional[str] = Field(default=None, alias="timelineLabel")
    milestone_count: Optional[int] = Field(default=None, alias="milestoneCount")
    salary_lpa_label: Optional[str] = Field(default=None, alias="salaryLpaLabel")


class CareerOutlookSection(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    caption: str
    nodes: List[CareerOutlookNode] = Field(default_factory=list)


class CommitmentSection(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    learning_investment_label: str = Field(..., alias="learningInvestmentLabel")
    learning_investment_caption: str = Field(
        ...,
        alias="learningInvestmentCaption",
    )
    learning_investment_source: str = Field(
        default="heuristic",
        alias="learningInvestmentSource",
    )
    average_timeline_label: str = Field(..., alias="averageTimelineLabel")
    average_timeline_caption: str = Field(..., alias="averageTimelineCaption")
    weekly_effort_label: str = Field(..., alias="weeklyEffortLabel")
    weekly_effort_caption: str = Field(..., alias="weeklyEffortCaption")
    weekly_effort_source: str = Field(default="heuristic", alias="weeklyEffortSource")
    success_rate_label: str = Field(..., alias="successRateLabel")
    success_rate_caption: str = Field(..., alias="successRateCaption")
    footer_note: str = Field(..., alias="footerNote")


class SkillYouWillBuild(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str
    category: str = ""


class AiImpactBlock(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    level: str
    summary: str
    detail: str = ""


class ThingsToKnowSection(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    bullets: List[str] = Field(default_factory=list)
    ai_impact: AiImpactBlock = Field(..., alias="aiImpact")


class DecisionPointSummary(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    after_stage: int = Field(..., alias="afterStage", ge=1)
    badge: str = "Coming Later"
    summary: str = ""


class TrajectorySummaryResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(..., alias="catalogTrajectoryId")
    header: TrajectorySummaryHeader
    career_outlook: CareerOutlookSection = Field(..., alias="careerOutlook")
    commitment: CommitmentSection
    skills_you_will_build: List[SkillYouWillBuild] = Field(
        default_factory=list,
        alias="skillsYouWillBuild",
    )
    things_to_know: ThingsToKnowSection = Field(..., alias="thingsToKnow")
    decision_points: List[DecisionPointSummary] = Field(
        default_factory=list,
        alias="decisionPoints",
    )


class GenerateMilestonesRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(
        ...,
        alias="catalogTrajectoryId",
        description="career_trajectories.trajectory_id from the selected path card",
    )
    profile: ProfileSnapshot
    # Optional internal model-picker override (e.g. "gemini-3.5-flash",
    # "gemini-2.5-flash" — see llm/model_registry.py). Omitted/None uses
    # the default configured model; unrelated to normal end-user requests.
    model: Optional[str] = None


class RefineTrajectoryRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    profile: ProfileSnapshot
    refinement_request: Dict[str, Any] = Field(alias="refinementRequest")
    current_trajectory: Dict[str, Any] = Field(alias="currentTrajectory")
    # Optional internal model-picker override (e.g. "gemini-3.5-flash",
    # "gemini-2.5-flash" — see llm/model_registry.py). Omitted/None uses
    # the default configured model; unrelated to normal end-user requests.
    model: Optional[str] = None


class ThisWeekAction(BaseModel):
    action: str = Field(..., max_length=MAX_ACTION_TEXT_LEN)
    stage_name: str = Field(..., alias="stageName", max_length=200)
    stage_number: int = Field(..., alias="stageNumber", ge=1)

    model_config = ConfigDict(populate_by_name=True)


class PaceContext(BaseModel):
    """Progress signals supplied by the Node worker for focus ranking."""

    model_config = ConfigDict(populate_by_name=True)

    current_stage_number: Optional[int] = Field(
        default=None,
        alias="currentStageNumber",
        ge=1,
    )
    trajectory_progress_pct: float = Field(
        default=0.0,
        alias="trajectoryProgressPct",
        ge=0.0,
        le=100.0,
    )
    sessions_count: int = Field(default=0, alias="sessionsCount", ge=0)
    est_completion_months: Optional[int] = Field(
        default=None,
        alias="estCompletionMonths",
        ge=0,
    )


class CurateFocusRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    profile: ProfileSnapshot
    stages: List[Dict[str, Any]] = Field(default_factory=list)
    details_cache: Dict[str, Any] = Field(default_factory=dict, alias="detailsCache")
    pace: Optional[PaceContext] = None


class CurateFocusResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    this_week_actions: List[ThisWeekAction] = Field(
        ...,
        alias="thisWeekActions",
        min_length=FOCUS_ACTION_COUNT,
        max_length=FOCUS_ACTION_COUNT,
    )
    this_month_actions: List[ThisWeekAction] = Field(
        ...,
        alias="thisMonthActions",
        min_length=FOCUS_ACTION_COUNT,
        max_length=FOCUS_ACTION_COUNT,
    )
    focus_source: FocusSource = Field(..., alias="focusSource")


class ChangeSummaryLine(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    line: str = Field(..., max_length=MAX_CHANGE_SUMMARY_LINE_LEN)
    rationale: str = Field(default="", max_length=MAX_CHANGE_SUMMARY_RATIONALE_LEN)
    category: ChangeSummaryCategory = "other"
    fact_ids: List[str] = Field(default_factory=list, alias="factIds")


class RefineTrajectoryResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stages: List[Dict[str, Any]]
    details_cache: Dict[str, Any] = Field(default_factory=dict, alias="detailsCache")
    change_summary: List[ChangeSummaryLine] = Field(..., alias="changeSummary")
    significant: bool = True


class ScopedRecalcScope(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stage_number: Optional[int] = Field(default=None, alias="stageNumber", ge=1)
    stage_name: Optional[str] = Field(default=None, alias="stageName", max_length=200)

    @model_validator(mode="after")
    def _require_scope(self) -> "ScopedRecalcScope":
        if self.stage_number is None and not (self.stage_name or "").strip():
            raise ValueError("scope requires stageNumber or stageName")
        return self


ScopedRecalcTrigger = Literal[
    "milestone_done",
    "skill_acquired",
    "session_completed",
    "manual",
]


class ScopedRecalcEventContext(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    milestone_name: Optional[str] = Field(default=None, alias="milestoneName")
    skill_name: Optional[str] = Field(default=None, alias="skillName")
    session_id: Optional[str] = Field(default=None, alias="sessionId")


class ScopedRecalcRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    profile: ProfileSnapshot
    scope: ScopedRecalcScope
    trigger: ScopedRecalcTrigger = "manual"
    current_trajectory: Dict[str, Any] = Field(alias="currentTrajectory")
    event_context: Optional[ScopedRecalcEventContext] = Field(
        default=None,
        alias="eventContext",
    )


class ScopedRecalcResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stage: Dict[str, Any]
    details_cache_patch: Dict[str, Any] = Field(
        default_factory=dict,
        alias="detailsCachePatch",
    )


class StageDelta(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stage_number: int = Field(..., alias="stageNumber", ge=1)
    stage_name: str = Field(..., alias="stageName", max_length=200)
    milestones_completed: int = Field(default=0, alias="milestonesCompleted", ge=0)
    milestones_added: int = Field(default=0, alias="milestonesAdded", ge=0)


class DriftContext(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    since_generated_at: Optional[str] = Field(default=None, alias="sinceGeneratedAt")
    sessions_since_last_run: int = Field(
        default=0,
        alias="sessionsSinceLastRun",
        ge=0,
    )
    milestones_completed: List[str] = Field(
        default_factory=list,
        alias="milestonesCompleted",
    )
    skills_acquired: List[str] = Field(default_factory=list, alias="skillsAcquired")
    stage_deltas: List[StageDelta] = Field(default_factory=list, alias="stageDeltas")
    trajectory_progress_pct: float = Field(
        default=0.0,
        alias="trajectoryProgressPct",
        ge=0.0,
        le=100.0,
    )
    current_stage_number: Optional[int] = Field(
        default=None,
        alias="currentStageNumber",
        ge=1,
    )


class DriftRegenRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(..., alias="catalogTrajectoryId")
    profile: ProfileSnapshot
    drift_context: DriftContext = Field(alias="driftContext")
    current_trajectory: Dict[str, Any] = Field(alias="currentTrajectory")


class DriftRegenResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stages: List[Dict[str, Any]]
    details_cache: Dict[str, Any] = Field(alias="detailsCache")
    change_summary: List[ChangeSummaryLine] = Field(..., alias="changeSummary")
    significant: bool = True


class EnrichDerivationsRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(..., alias="catalogTrajectoryId")
    stages: List[Dict[str, Any]] = Field(default_factory=list)
    details_cache: Dict[str, Any] = Field(default_factory=dict, alias="detailsCache")


class EnrichDerivationsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    stages: List[Dict[str, Any]]
    details_cache: Dict[str, Any] = Field(default_factory=dict, alias="detailsCache")


class StructuredServiceError(BaseModel):
    error_code: str = Field(..., alias="errorCode")
    retryable: bool
    message: str

    model_config = ConfigDict(populate_by_name=True)
