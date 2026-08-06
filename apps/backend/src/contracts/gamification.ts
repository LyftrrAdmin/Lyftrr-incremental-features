import { z } from 'zod';

export const gamificationEventRequestSchema = z.object({
  event_type: z.enum(['milestone_complete', 'stage_complete']),
  entity_id: z.string().min(1).max(100),
});

export type GamificationEventRequest = z.infer<typeof gamificationEventRequestSchema>;
