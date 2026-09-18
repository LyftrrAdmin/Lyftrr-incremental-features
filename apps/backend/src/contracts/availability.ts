import { z } from 'zod';

export const DAYS_OF_WEEK = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
] as const;

export const AVAILABILITY_EXCEPTION_TYPES = ['blackout', 'extra'] as const;

/** 24h "HH:MM". Stored as pg `time`; we normalise the trailing :SS off on read. */
const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM (24h)');

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD');

// ─── Recurring weekly window ──────────────────────────────────────────────────

export const availabilityWindowInputSchema = z
  .object({
    day_of_week: z.enum(DAYS_OF_WEEK),
    start_time:  timeStringSchema,
    end_time:    timeStringSchema,
  })
  .refine((w) => w.start_time < w.end_time, {
    message: 'start_time must be before end_time',
    path: ['end_time'],
  });

// ─── One-off exception (blackout / extra) ─────────────────────────────────────

export const availabilityExceptionInputSchema = z
  .object({
    date:       dateStringSchema,
    type:       z.enum(AVAILABILITY_EXCEPTION_TYPES).default('blackout'),
    start_time: timeStringSchema.optional(),
    end_time:   timeStringSchema.optional(),
  })
  .refine((e) => (e.start_time === undefined) === (e.end_time === undefined), {
    message: 'start_time and end_time must be provided together (or both omitted for a full-day exception)',
    path: ['end_time'],
  })
  .refine((e) => e.start_time === undefined || e.end_time === undefined || e.start_time < e.end_time, {
    message: 'start_time must be before end_time',
    path: ['end_time'],
  });

// ─── PUT request: full declarative replace of windows + exceptions ────────────

export const putAvailabilityRequestSchema = z
  .object({
    windows:    z.array(availabilityWindowInputSchema).max(50),
    exceptions: z.array(availabilityExceptionInputSchema).max(200).optional().default([]),
  })
  .strict();

// ─── GET query: date range for open-slot computation ──────────────────────────

export const getAvailabilityQuerySchema = z
  .object({
    from: dateStringSchema.optional(),
    to:   dateStringSchema.optional(),
    // Set by the reschedule picker so the session being moved doesn't shadow
    // its own currently-booked slot as unavailable.
    exclude_session_id: z.string().uuid().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'from must be on or before to',
    path: ['to'],
  });

// ─── Response ─────────────────────────────────────────────────────────────────

export const availabilityWindowSchema = z.object({
  id:          z.string().uuid(),
  day_of_week: z.enum(DAYS_OF_WEEK),
  start_time:  timeStringSchema,
  end_time:    timeStringSchema,
});

export const availabilityExceptionSchema = z.object({
  id:         z.string().uuid(),
  date:       dateStringSchema,
  type:       z.enum(AVAILABILITY_EXCEPTION_TYPES),
  start_time: timeStringSchema.nullable(),
  end_time:   timeStringSchema.nullable(),
});

// A concrete bookable slot is a true UTC instant range. The lifter-local label is
// derived client-side by formatting start_utc in the response's `timezone`.
export const openSlotSchema = z.object({
  date:      dateStringSchema, // lifter-local calendar date, for grouping/labels
  start_utc: z.string().datetime(),
  end_utc:   z.string().datetime(),
});

export const availabilityResponseSchema = z.object({
  timezone:              z.string(),
  max_sessions_per_week: z.number().int().positive(),
  windows:               z.array(availabilityWindowSchema),
  exceptions:            z.array(availabilityExceptionSchema),
  open_slots:            z.array(openSlotSchema),
});

export type AvailabilityWindowInput   = z.infer<typeof availabilityWindowInputSchema>;
export type AvailabilityExceptionInput = z.infer<typeof availabilityExceptionInputSchema>;
export type PutAvailabilityRequest    = z.infer<typeof putAvailabilityRequestSchema>;
export type GetAvailabilityQuery      = z.infer<typeof getAvailabilityQuerySchema>;
export type AvailabilityWindow        = z.infer<typeof availabilityWindowSchema>;
export type AvailabilityExceptionView = z.infer<typeof availabilityExceptionSchema>;
export type OpenSlot                  = z.infer<typeof openSlotSchema>;
export type AvailabilityResponse      = z.infer<typeof availabilityResponseSchema>;
