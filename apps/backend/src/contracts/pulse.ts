import { z } from 'zod';

// Wire shape from the AI service's POST /internal/pulse/generate|refresh.
// safeParse'd before we trust it — same convention as every other AI
// response in this codebase (see trajectorySummarySchema).
export const aiPulseInsightSchema = z.object({
  insightType: z.string(),
  triggeringEventId: z.string(),
  content: z.object({
    title: z.string(),
    description: z.string(),
    rationale: z.string(),
    ctaUrl: z.string(),
    ctaLabel: z.string(),
  }),
});

export const aiPulseGenerateResponseSchema = z.object({
  insights: z.array(aiPulseInsightSchema),
});

export type AiPulseInsight = z.infer<typeof aiPulseInsightSchema>;

export const PULSE_ENERGY_OPTIONS = [
  'Fired up',
  'Steady',
  'Struggling',
  'Rethinking It',
] as const;

export const pulseCheckinRequestSchema = z.object({
  energy: z.enum(PULSE_ENERGY_OPTIONS),
  lifeChange: z.string().trim().min(1).max(120),
  blockers: z.string().trim().max(1000).optional().default(''),
});

export const pulseCheckinResponseSchema = z.object({
  id: z.string().uuid(),
  energy: z.enum(PULSE_ENERGY_OPTIONS),
  lifeChange: z.string().nullable(),
  blockers: z.string().nullable(),
  createdAt: z.string(),
});

export type PulseCheckinRequest = z.infer<typeof pulseCheckinRequestSchema>;
export type PulseCheckinResponse = z.infer<typeof pulseCheckinResponseSchema>;
