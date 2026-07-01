import { z } from 'zod';

// Whitelisted outcome tags a participant can attach to their feedback. Kept as a
// closed set so they stay aggregatable (and safe to render) rather than free text.
export const OUTCOME_TAGS = [
  'helpful',
  'knowledgeable',
  'well_prepared',
  'clear_communication',
  'actionable_advice',
  'great_listener',
  'on_time',
  'would_recommend',
] as const;

// Request body for both POST /sessions/:id/feedback (riser→lifter) and
// POST /sessions/:id/lifter-feedback (lifter→riser). The star rating is required;
// comment + tags are optional (the UI marks feedback text "optional").
export const submitFeedbackRequestSchema = z
  .object({
    rating:       z.number().int().min(1).max(5),
    comment:      z.string().trim().max(2000).optional(),
    outcome_tags: z.array(z.enum(OUTCOME_TAGS)).max(OUTCOME_TAGS.length).optional(),
  })
  .strict();

// One feedback entry as shown publicly on a Lifter profile. Author name + title
// only — no other PII (mirrors sessionOtherPartySchema's restraint).
export const feedbackViewSchema = z.object({
  id:           z.string().uuid(),
  session_id:   z.string().uuid(),
  rating:       z.number().int().min(1).max(5),
  comment:      z.string().nullable(),
  outcome_tags: z.array(z.string()),
  author_name:  z.string(),
  author_title: z.string(),
  created_at:   z.string(),                       // ISO
});

// GET /api/sessions/:id/feedback — both sides of a session's feedback, relative
// to the caller. `given` is what the caller left about the other party; `received`
// is what the other party left about the caller. Either may be null (not yet left).
export const sessionFeedbackPairSchema = z.object({
  session_id: z.string().uuid(),
  given:      feedbackViewSchema.nullable(),
  received:   feedbackViewSchema.nullable(),
});

// Query for GET /api/lifters/:id/reviews (newest first, paginated).
export const lifterReviewsQuerySchema = z.object({
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// Paginated envelope for the public reviews list (mirrors listSessionsResponseSchema).
export const lifterReviewsResponseSchema = z.object({
  reviews:     z.array(feedbackViewSchema),
  total:       z.number().int().nonnegative(),
  page:        z.number().int().min(1),
  limit:       z.number().int().min(1),
  total_pages: z.number().int().nonnegative(),
});

export type SubmitFeedbackRequest  = z.infer<typeof submitFeedbackRequestSchema>;
export type FeedbackView           = z.infer<typeof feedbackViewSchema>;
export type SessionFeedbackPair    = z.infer<typeof sessionFeedbackPairSchema>;
export type LifterReviewsQuery     = z.infer<typeof lifterReviewsQuerySchema>;
export type LifterReviewsResponse  = z.infer<typeof lifterReviewsResponseSchema>;
