import { z } from 'zod';
import { milestoneStatusSchema } from './trajectory';

export const roadmapStageStatusSchema = z.enum([
  'completed',
  'active',
  'pending',
]);

export const roadmapMilestoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  completionCriteria: z.string(),
  status: milestoneStatusSchema,
  completionPercent: z.number().int().min(0).max(100),
  careerValueInr: z.number().int().nonnegative(),
  completedAt: z.string().nullable(),
});

export const roadmapStageSkillSchema = z.object({
  name: z.string(),
});

/** Per-stage skills to acquire: acquired → have, pending → need. */
export const roadmapStageSkillGapsSchema = z.object({
  have: z.array(roadmapStageSkillSchema),
  need: z.array(roadmapStageSkillSchema),
});

export const roadmapStageBlockerSchema = z.object({
  blocker: z.string(),
  severity: z.string(),
  whyItHappens: z.string(),
  howToOvercome: z.string(),
});

export const roadmapStageSchema = z.object({
  id: z.string(),
  number: z.number().int().positive(),
  name: z.string(),
  timelineLabel: z.string(),
  status: roadmapStageStatusSchema,
  stageCompletionPct: z.number().int().min(0).max(100),
  milestones: z.array(roadmapMilestoneSchema),
  skillGaps: roadmapStageSkillGapsSchema,
  blockers: z.array(roadmapStageBlockerSchema),
});

export const roadmapSummarySchema = z.object({
  totalValueUnlockedInr: z.number().int().nonnegative(),
  thisMonthInr: z.number().int().nonnegative(), // rolling 30-day value
  milestonesComplete: z.number().int().nonnegative(),
  milestonesTotal: z.number().int().nonnegative(),
  currentStageNumber: z.number().int().positive(),
  currentStageName: z.string(),
  progressPct: z.number().int().min(0).max(100),
  timeToNextStageLabel: z.string(),
});

export const roadmapResponseSchema = z.object({
  pathName: z.string(),
  generatedAt: z.string().nullable(),
  isGated: z.boolean(),
  summary: roadmapSummarySchema,
  stages: z.array(roadmapStageSchema),
});

export type RoadmapResponse = z.infer<typeof roadmapResponseSchema>;
export type RoadmapStage = z.infer<typeof roadmapStageSchema>;
export type RoadmapMilestone = z.infer<typeof roadmapMilestoneSchema>;
