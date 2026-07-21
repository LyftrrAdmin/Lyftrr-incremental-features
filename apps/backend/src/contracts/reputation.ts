import { z } from 'zod';

export const reliabilityRoleSchema = z.enum(['riser', 'lifter']);

export const reputationScoreResponseSchema = z.object({
  score:            z.number().int().min(0).max(100).nullable(),
  status:           z.enum(['insufficient_data', 'scored']),
  sessions_counted: z.number().int().nonnegative(),
});

export const reputationConfigResponseSchema = z.object({
  id:                     z.string().uuid(),
  no_show_penalty:        z.number().int().nonnegative(),
  late_join_penalty:      z.number().int().nonnegative(),
  cancellation_penalty:   z.number().int().nonnegative(),
  reliability_weight_pct: z.number().int().min(0).max(100),
  min_sessions_for_score: z.number().int().positive(),
  updated_at:             z.string(),
});

export const reputationConfigRequestSchema = z
  .object({
    no_show_penalty:        z.number().int().nonnegative(),
    late_join_penalty:      z.number().int().nonnegative(),
    cancellation_penalty:   z.number().int().nonnegative(),
    reliability_weight_pct: z.number().int().min(0).max(100),
    min_sessions_for_score: z.number().int().positive(),
  })
  .strict();

export type ReliabilityRole             = z.infer<typeof reliabilityRoleSchema>;
export type ReputationScoreResponse     = z.infer<typeof reputationScoreResponseSchema>;
export type ReputationConfigResponse    = z.infer<typeof reputationConfigResponseSchema>;
export type ReputationConfigRequest     = z.infer<typeof reputationConfigRequestSchema>;
