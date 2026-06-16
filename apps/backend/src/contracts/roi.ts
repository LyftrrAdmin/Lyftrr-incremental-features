import { z } from 'zod';
import { planSlugSchema } from './trajectory';

// Value sources shown on the W22 ROI Detail View. The taxonomy is fixed even
// though only `milestone` is data-backed today — `session` and `stage` are
// scaffolded at 0 pending the value formula sign-off from Santosh (P2-BE-07),
// so the frontend can render the full 3-source layout without a contract change
// when those land.
export const roiSourceSchema = z.enum(['milestone', 'session', 'stage']);
export type RoiSource = z.infer<typeof roiSourceSchema>;

// One bar in "Value Breakdown by Source".
export const roiBreakdownItemSchema = z.object({
  source: roiSourceSchema,
  label: z.string(),
  valueInr: z.number().int().nonnegative(),
});

// One row in the "Value History" timeline. The list is limited to value events
// from the last 90 days (P2-BE-07), newest first.
export const roiHistoryItemSchema = z.object({
  id: z.string(),
  date: z.string(), // ISO — the value event's timestamp
  label: z.string(),
  source: roiSourceSchema,
  valueInr: z.number().int().nonnegative(),
});

// Current period vs the one before it (ticket AC). Not in the W22 mock yet —
// driven by the ticket. `deltaPct` is null when the previous period was 0
// (percentage growth from zero is undefined).
export const roiPeriodComparisonSchema = z
  .object({
    currentInr: z.number().int().nonnegative(),
    previousInr: z.number().int().nonnegative(),
    deltaInr: z.number().int(),
    deltaPct: z.number().nullable(),
  })
  .nullable();

export const roiResponseSchema = z.object({
  plan: planSlugSchema,
  currency: z.literal('INR'),
  // discover → only `totalValueInr` is real; breakdown/history/comparison and
  // the contribution splits are redacted server-side.
  isGated: z.boolean(),

  // Top stats bar. `totalValueInr` is real for all tiers.
  totalValueInr: z.number().int().nonnegative(),
  thisMonthInr: z.number().int().nonnegative(), // rolling 30-day value
  milestoneContributionInr: z.number().int().nonnegative(), // REAL
  sessionsContributionInr: z.number().int().nonnegative(), // 0 — no value source yet
  stageContributionInr: z.number().int().nonnegative(), // 0 — deferred pending formula

  breakdown: z.array(roiBreakdownItemSchema),
  history: z.array(roiHistoryItemSchema), // last 90 days, newest first
  periodComparison: roiPeriodComparisonSchema,
});

export type RoiResponse = z.infer<typeof roiResponseSchema>;
export type RoiBreakdownItem = z.infer<typeof roiBreakdownItemSchema>;
export type RoiHistoryItem = z.infer<typeof roiHistoryItemSchema>;
