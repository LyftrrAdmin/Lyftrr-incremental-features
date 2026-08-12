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
