import { z } from 'zod';

// Whitelisted tags describing the Lifter's coaching manner during the session.
// Kept as a closed set so they stay aggregatable (and safe to render) rather than
// free text. Riser-authored only (see RESULT_TAGS below for a different axis —
// the career outcome the Riser got out of the mentorship, not how it felt).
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

// Career-outcome tags a Riser can attach to feedback about their Lifter. Distinct
// from OUTCOME_TAGS above (which is about coaching manner, not results).
export const RESULT_TAGS = [
  'got_job_offer',
  'gained_clarity',
  'got_unstuck',
  'built_confidence',
  'improved_skills',
  'expanded_network',
] as const;

// Request body for POST /sessions/:id/feedback (riser→lifter, public-eligible).
export const submitRiserFeedbackRequestSchema = z
  .object({
    rating:       z.number().int().min(1).max(5),
    comment:      z.string().trim().max(2000).optional(),
    outcome_tags: z.array(z.enum(OUTCOME_TAGS)).max(OUTCOME_TAGS.length).optional(),
    result_tags:  z.array(z.enum(RESULT_TAGS)).max(RESULT_TAGS.length).optional(),
  })
  .strict();

// Request body for POST /sessions/:id/lifter-feedback (lifter→riser, private).
export const submitLifterFeedbackRequestSchema = z
  .object({
    rating:           z.number().int().min(1).max(5),
    comment:          z.string().trim().max(2000).optional(),
    mentee_prepared:  z.boolean(),
  })
  .strict();

// One feedback entry as shown publicly on a Lifter profile, or privately to the
// two session participants. Author name + title only — no other PII (mirrors
// sessionOtherPartySchema's restraint). `mentee_prepared` is only ever present on
// lifter-authored rows (never on the public list, which is riser-authored only).
export const feedbackViewSchema = z.object({
  id:              z.string().uuid(),
  session_id:      z.string().uuid(),
  rating:          z.number().int().min(1).max(5),
  comment:         z.string().nullable(),
  outcome_tags:    z.array(z.string()),
  result_tags:     z.array(z.string()),
  mentee_prepared: z.boolean().nullable(),
  author_name:     z.string(),
  author_title:    z.string(),
  session_date:    z.string(),                    // ISO — the session's own date, not created_at
  created_at:      z.string(),                    // ISO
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

// Closed set of reasons a Riser can report an issue with a session, while it's
// still within the escrow window (POST /sessions/:id/report-issue). Mirrors the
// taxonomy already designed for this in the (previously dead-end) dispute UI.
export const REPORT_ISSUE_REASONS = [
  'mentor_no_show',
  'technical_issues',
  'session_quality',
  'payment_billing',
  'other',
] as const;

export const reportIssueRequestSchema = z
  .object({
    reason:      z.enum(REPORT_ISSUE_REASONS),
    description: z.string().trim().max(2000).optional(),
  })
  .strict();

export type SubmitRiserFeedbackRequest  = z.infer<typeof submitRiserFeedbackRequestSchema>;
export type SubmitLifterFeedbackRequest = z.infer<typeof submitLifterFeedbackRequestSchema>;
export type FeedbackView                = z.infer<typeof feedbackViewSchema>;
export type SessionFeedbackPair         = z.infer<typeof sessionFeedbackPairSchema>;
export type LifterReviewsQuery          = z.infer<typeof lifterReviewsQuerySchema>;
export type LifterReviewsResponse       = z.infer<typeof lifterReviewsResponseSchema>;
export type ReportIssueRequest          = z.infer<typeof reportIssueRequestSchema>;
