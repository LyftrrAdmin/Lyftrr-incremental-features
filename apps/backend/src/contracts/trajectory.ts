import { z } from 'zod';

export const planSlugSchema = z.enum(['discover', 'rise', 'accelerate']);
export type PlanSlug = z.infer<typeof planSlugSchema>;

export const effortLevelSchema = z.enum(['low', 'medium', 'high', 'very_high']);

export const milestoneStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'review_pending',
  'done',
  'already_known',
  'not_relevant',
]);

export const skillStatusSchema = z.enum(['pending', 'acquired']);

export const activityStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'done',
]);

/** Body for PATCH /milestones/:id — evidence/ratings only meaningful when status is 'done'. */
export const patchMilestoneRequestSchema = z
  .object({
    status: milestoneStatusSchema,
    evidenceLink: z.string().trim().url().max(2000).optional(),
    evidenceNote: z.string().trim().max(1000).optional(),
    skillRatings: z
      .array(
        z.object({
          // Real catalog key (trajectory_activities.skill_key → skills.key),
          // not the stage-level skill-gap display name — this is what lets a
          // self-rating actually roll up into user_skills.proficiency.
          skillKey: z.string().trim().min(1).max(200),
          // Optional display/audit label; no longer the identifier used to
          // resolve which skill this rating applies to.
          skillName: z.string().trim().min(1).max(200).optional(),
          rating: z.number().int().min(1).max(4),
        }),
      )
      .max(20)
      .optional(),
  })
  .strict();
export type PatchMilestoneRequest = z.infer<typeof patchMilestoneRequestSchema>;

export const trajectoryPathOptionSchema = z.object({
  id: z.string(),
  generationId: z.string(),
  pathName: z.string(),
  matchScorePct: z.number().int().min(0).max(100),
  isBestMatch: z.boolean(),
  roiIndicator: z.string(),
  salaryLpa: z.string(),
  timelineLabel: z.string(),
  skillGapCount: z.number().int().nonnegative(),
  effortLevel: effortLevelSchema,
  whyThisPath: z.string().optional(),
  /** ``career_trajectories.trajectory_id`` when this path came from catalog retrieval; omit when absent. */
  catalogTrajectoryId: z.string().optional(),
  /** Generated requested path vs expert-reviewed catalog neighbor. */
  source: z.enum(['curated', 'ai']).optional(),
  isSelected: z.boolean(),
});

// Mirrors AI PR #120's `realityCheck` object on POST /internal/trajectory/generate-paths
// (apps/AI/ — not yet merged; see _command-center's plan doc for context). A property of
// the whole generation batch, not any single path — the AI service decides whether the
// user's stated goal/timeline is realistic vs catalog data; we only render its verdict.
export const realityCheckEdgeScenarioSchema = z.enum([
  'unrealistic_timeline',
  'unrealistic_domain_switch',
  'reverse_transition',
  'declining_ai_disrupted_field',
  'conflicting_goals',
  'non_standard_target_role',
  'skills_without_credentials',
]);

export const realityCheckSuggestedTargetSchema = z.object({
  title: z.string(),
  timelineLabel: z.string(),
  catalogTrajectoryId: z.string().nullable().optional(),
  rationale: z.string(),
});

export const realityCheckSignalsSchema = z.object({
  levelDistance: z.number().int(),
  movement: z.string(),
  statedTimelineMonths: z.number().int().nullable().optional(),
  catalogTypicalMonthsMin: z.number().int().nullable().optional(),
  catalogTypicalMonthsMax: z.number().int().nullable().optional(),
  domainSwitch: z.boolean(),
});

export const realityCheckSchema = z.object({
  aspirationRealismScore: z.number().int().min(0).max(100),
  requiresRealityCheck: z.boolean(),
  edgeScenario: realityCheckEdgeScenarioSchema.nullable().optional(),
  headline: z.string(),
  goalSummary: z.string(),
  selectedTimelineLabel: z.string(),
  typicalTimelineLabel: z.string(),
  typicalTimelineCaption: z.string(),
  achievedInTimelinePctLabel: z.string(),
  achievedInTimelineCaption: z.string(),
  realisticNearestStep: z.string(),
  realisticNearestStepCaption: z.string(),
  suggestedNearTermTargets: z.array(realityCheckSuggestedTargetSchema).max(3).default([]),
  signals: realityCheckSignalsSchema,
});
export type RealityCheck = z.infer<typeof realityCheckSchema>;

// ── Trajectory summary (AI PR — /internal/trajectory/summary) ────────────────
// Validated the same way as realityCheck above: the AI service is a separate
// team's code, so its response gets safeParse'd before we trust it — a
// malformed/unexpected shape degrades to "summary unavailable", never to
// fabricated content.

export const trajectorySummaryHeaderSchema = z.object({
  title: z.string(),
  subtitle: z.string().default(''),
  transitionType: z.string().default(''),
  trackLabel: z.string().default(''),
  stageCount: z.number().int().min(0).default(0),
  typicalTimelineLabel: z.string(),
  difficulty: z.string().default(''),
  provenance: z.string().default('curated'),
});

export const trajectorySummaryCareerOutlookNodeSchema = z.object({
  kind: z.enum(['current', 'stage']),
  label: z.string(),
  roleTitle: z.string(),
  timelineLabel: z.string().nullable().optional(),
  milestoneCount: z.number().int().nullable().optional(),
  salaryLpaLabel: z.string().nullable().optional(),
});

export const trajectorySummaryCareerOutlookSchema = z.object({
  caption: z.string(),
  nodes: z.array(trajectorySummaryCareerOutlookNodeSchema).default([]),
});

export const trajectorySummaryCommitmentSchema = z.object({
  learningInvestmentLabel: z.string(),
  learningInvestmentCaption: z.string(),
  learningInvestmentSource: z.string().default('heuristic'),
  averageTimelineLabel: z.string(),
  averageTimelineCaption: z.string(),
  weeklyEffortLabel: z.string(),
  weeklyEffortCaption: z.string(),
  weeklyEffortSource: z.string().default('heuristic'),
  successRateLabel: z.string(),
  successRateCaption: z.string(),
  footerNote: z.string(),
});

export const trajectorySummarySkillSchema = z.object({
  name: z.string(),
  category: z.string().default(''),
});

export const trajectorySummaryAiImpactSchema = z.object({
  level: z.string(),
  summary: z.string(),
  detail: z.string().default(''),
});

export const trajectorySummaryThingsToKnowSchema = z.object({
  bullets: z.array(z.string()).default([]),
  aiImpact: trajectorySummaryAiImpactSchema,
});

export const trajectorySummaryDecisionPointSchema = z.object({
  afterStage: z.number().int().min(1),
  badge: z.string().default('Coming Later'),
  summary: z.string().default(''),
});

export const trajectorySummarySchema = z.object({
  catalogTrajectoryId: z.string(),
  header: trajectorySummaryHeaderSchema,
  careerOutlook: trajectorySummaryCareerOutlookSchema,
  commitment: trajectorySummaryCommitmentSchema,
  skillsYouWillBuild: z.array(trajectorySummarySkillSchema).default([]),
  thingsToKnow: trajectorySummaryThingsToKnowSchema,
  decisionPoints: z.array(trajectorySummaryDecisionPointSchema).default([]),
});
export type TrajectorySummary = z.infer<typeof trajectorySummarySchema>;

export const realityCheckChoiceSchema = z.enum([
  'nearer_goal',
  'recommended_path',
  'keep_original',
]);

export const resolveRealityCheckRequestSchema = z
  .object({
    generationId: z.string().min(1),
    choice: realityCheckChoiceSchema,
  })
  .strict();

export const trajectoryPathsResponseSchema = z.object({
  generationId: z.string().nullable(),
  status: z.enum(['generating', 'ready', 'failed']),
  paths: z.array(trajectoryPathOptionSchema),
  realityCheck: realityCheckSchema.nullable().optional(),
  /** Our own tracking (not part of the AI payload) — null/absent means not yet acknowledged. */
  realityCheckAcknowledgedAt: z.string().nullable().optional(),
});

export const generateTrajectoryResponseSchema = z.object({
  jobId: z.string(),
  generationId: z.string(),
  estimatedSeconds: z.number().int().positive(),
});

export const refinementStatusSchema = z.object({
  canRefine: z.boolean(),
  /** Unlimited (Accelerate) — when true, ignore refinementsRemaining/refinementsTotal's
   * values below and render "Unlimited"; they carry no meaningful count in this case. */
  isUnlimited: z.boolean(),
  refinementsRemaining: z.number().int().nonnegative(),
  refinementsTotal: z.number().int().nonnegative(),
  cooldownDays: z.number().int().nonnegative(),
  nextRefineAt: z.union([z.string(), z.null()]),
  isFirstRefinement: z.boolean(),
});

export type RefinementStatus = z.infer<typeof refinementStatusSchema>;

export const refineTrajectoryRequestSchema = z
  .object({
    freeTextRequest: z.string().optional(),
    timelineMonths: z.number().int().positive().optional(),
    weeklyHours: z.number().int().positive().optional(),
    stages: z
      .array(z.object({ id: z.string(), name: z.string() }))
      .optional(),
    skillPriorities: z
      .array(
        z.object({
          skill: z.string(),
          priority: z.enum(['priority', 'normal']),
        }),
      )
      .optional(),
    resetToOriginal: z.boolean().optional(),
  })
  .strict();

export const changeCareerGoalRequestSchema = z
  .object({
    targetRole: z.string().trim().min(1).max(200),
  })
  .strict();

export const refineTrajectoryAcceptedSchema = z.object({
  jobId: z.string(),
  estimatedSeconds: z.number().int().positive(),
  nextScreen: z.enum(['dashboard', 'rise']),
  refinementStatus: refinementStatusSchema,
});

export const refineResetResponseSchema = z.object({
  reset: z.literal(true),
  trajectoryId: z.string(),
});

export const cooldownErrorSchema = z.object({
  error: z.literal('COOLDOWN_ACTIVE'),
  nextRefineAt: z.string(),
});

const sseGenQueued = z.object({
  type: z.literal('queued'),
  jobId: z.string(),
  generationId: z.string(),
  estimatedSeconds: z.number().int(),
});

const sseGenProgress = z.object({
  type: z.literal('progress'),
  jobId: z.string(),
  generationId: z.string(),
  message: z.string(),
  pct: z.number().int().min(0).max(100),
});

const sseGenRetrying = z.object({
  type: z.literal('retrying'),
  jobId: z.string(),
  generationId: z.string(),
  message: z.string(),
});

const sseGenPathsReady = z.object({
  type: z.literal('paths_ready'),
  jobId: z.string(),
  generationId: z.string(),
  paths: z.array(trajectoryPathOptionSchema),
  realityCheck: realityCheckSchema.nullable().optional(),
});

const sseGenComplete = z.object({
  type: z.literal('complete'),
  jobId: z.string(),
  generationId: z.string(),
  trajectoryId: z.string(),
});

const sseGenFailed = z.object({
  type: z.literal('failed'),
  jobId: z.string(),
  generationId: z.string(),
  errorCode: z.string(),
  retryable: z.boolean(),
});

const sseGenEscalated = z.object({
  type: z.literal('escalated'),
  jobId: z.string(),
  generationId: z.string(),
  message: z.string(),
});

export const trajectoryGenerationSseSchema = z.discriminatedUnion('type', [
  sseGenQueued,
  sseGenProgress,
  sseGenRetrying,
  sseGenPathsReady,
  sseGenComplete,
  sseGenFailed,
  sseGenEscalated,
]);

export type TrajectoryGenerationSse = z.infer<
  typeof trajectoryGenerationSseSchema
>;

const sseMilestoneUpdated = z.object({
  type: z.literal('milestone_updated'),
  milestoneId: z.string(),
  stageId: z.string(),
  status: milestoneStatusSchema,
  stageCompletionPct: z.number().int().min(0).max(100),
  trajectoryProgressPct: z.number().int().min(0).max(100),
});

const sseSkillUpdated = z.object({
  type: z.literal('skill_updated'),
  stageId: z.string(),
  skill: z.string(),
  status: skillStatusSchema,
});

const sseStatsUpdated = z.object({
  type: z.literal('stats_updated'),
  stats: z.object({
    totalSkills: z.number().int().nonnegative(),
    skillsAcquired: z.number().int().nonnegative(),
    totalMilestones: z.number().int().nonnegative(),
    milestonesDone: z.number().int().nonnegative(),
    estCompletionMonths: z.number().int().nonnegative(),
  }),
});

// Mirrors the dashboard ROI card (dashRoiSummarySchema) so the frontend can
// patch the card directly. sessions/stage value is 0 today (pending formula
// sign-off), so milestoneContributionInr == totalValueInr for now.
const sseRoiUpdated = z.object({
  type: z.literal('roi_updated'),
  totalValueInr: z.number().int().nonnegative(),
  thisMonthInr: z.number().int().nonnegative(),
  milestoneContributionInr: z.number().int().nonnegative(),
  sessionsContributionInr: z.number().int().nonnegative(),
});

const sseFocusUpdated = z.object({
  type: z.literal('focus_updated'),
  thisWeekActions: z.array(
    z.object({
      action: z.string(),
      stageName: z.string(),
      stageNumber: z.number().int().positive(),
    }),
  ),
});

export const trajectoryUpdatesSseSchema = z.discriminatedUnion('type', [
  sseMilestoneUpdated,
  sseSkillUpdated,
  sseStatsUpdated,
  sseRoiUpdated,
  sseFocusUpdated,
]);

export type TrajectoryUpdatesSse = z.infer<typeof trajectoryUpdatesSseSchema>;
