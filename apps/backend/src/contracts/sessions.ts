import { z } from 'zod';

// Stored enum (kept as-is). Ticket vocabulary maps onto it:
//   CONFIRMED → ACCEPTED, IN_SESSION → IN_PROGRESS.
export const SESSION_STATUSES = [
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW',
] as const;

export const bookSessionRequestSchema = z
  .object({
    offering_id:  z.string().uuid(),
    proposed_time: z.string().datetime(),       // ISO-8601, e.g. 2026-07-06T09:00:00Z
    topic_notes:  z.string().trim().max(1000).optional(),
  })
  .strict();

export const rescheduleRequestSchema = z
  .object({
    proposed_time: z.string().datetime(),
  })
  .strict();

export const sessionViewSchema = z.object({
  id:           z.string().uuid(),
  riser_id:     z.string().uuid(),
  lifter_id:    z.string().uuid(),
  offering_id:  z.string().uuid().nullable(),
  status:       z.enum(SESSION_STATUSES),
  topic:        z.string(),
  topic_notes:  z.string().nullable(),
  scheduled_at: z.string().nullable(),          // ISO
  created_at:   z.string(),
});

export const alternativeLifterSchema = z.object({
  lifter_id: z.string().uuid(),
  name:      z.string(),
  title:     z.string(),
});

export const declineResponseSchema = z.object({
  session:      sessionViewSchema,
  alternatives: z.array(alternativeLifterSchema),
});

export type BookSessionRequest  = z.infer<typeof bookSessionRequestSchema>;
export type RescheduleRequest   = z.infer<typeof rescheduleRequestSchema>;
export type SessionView         = z.infer<typeof sessionViewSchema>;
export type AlternativeLifter   = z.infer<typeof alternativeLifterSchema>;
export type DeclineResponse     = z.infer<typeof declineResponseSchema>;
