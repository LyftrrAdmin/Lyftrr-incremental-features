import { z } from 'zod';
import { DAYS_OF_WEEK } from './availability';

export const EXPERIENCE_BANDS = ['0-2', '3-5', '6-10', '10-15', '15+'] as const;

// Mirrors service_offerings.category (serviceOfferingCategoryEnum) — kept as a
// plain string union here rather than importing the DB enum, matching how
// EXPERIENCE_BANDS/industry are already handled in this contract.
export const SERVICE_OFFERING_CATEGORIES = [
  'resume_review',
  'mock_interview',
  'career_guidance',
  'skill_coaching',
  'networking',
  'portfolio_review',
  'salary_negotiation',
  'other',
] as const;

/** Treat blank / whitespace-only query strings as "not provided" rather than a 400. */
const blankToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

/** Normalize an array-or-scalar query param into a deduped, trimmed string array —
 *  accepts both repeated (?x=a&x=b) and comma-separated (?x=a,b) forms, same
 *  convention as `listSessionsQuerySchema.status` in contracts/sessions.ts. A
 *  single scalar value (still the common case for an unchanged caller) becomes a
 *  one-element array, so existing single-value callers keep working unmodified.
 *  Resolves to undefined for "not provided" / all-blank, matching the previous
 *  blankToUndefined semantics for these fields. */
const toTrimmedStringArray = (v: unknown): string[] | undefined => {
  if (v === undefined) return undefined;
  const values = (Array.isArray(v) ? v : [v])
    .flatMap((s) => String(s).split(','))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return values.length > 0 ? [...new Set(values)] : undefined;
};

export const liftersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  // Multi-select (connect-lifter/page.tsx's Industry checkbox group) — any Lifter
  // matching at least one selected industry. Accepts repeated or comma-separated
  // values; a bare single value still works (backward compatible).
  industry: z.preprocess(
    toTrimmedStringArray,
    z.array(z.string().trim().min(1).max(100)).optional(),
  ),
  // Multi-select (connect-lifter/page.tsx's Experience checkbox group) — any
  // Lifter in at least one selected band. Same repeated/comma/single-value
  // acceptance as `industry` above.
  experience: z.preprocess(
    toTrimmedStringArray,
    z.array(z.enum(EXPERIENCE_BANDS)).optional(),
  ),
  // Narrows to Lifters with an active, approved offering in this category —
  // used by the declined-session recovery link ("Explore other lifters" in
  // the same category as the offering that got declined).
  category: z.enum(SERVICE_OFFERING_CATEGORIES).optional(),
  price_min: z.coerce.number().int().min(0).optional(),
  price_max: z.coerce.number().int().min(0).optional(),
  // Free-text keyword search (FR-003). Tokenized on whitespace; each token must
  // match name, role, company, or an expertise tag (token-AND). This is the
  // deterministic literal-text filter — AI relevance ranking is a separate layer.
  // A blank/whitespace-only value is ignored (cleared search box), not rejected.
  q: z.preprocess(
    blankToUndefined,
    z.string().trim().min(1).max(100).optional(),
  ),
  // 'relevance' (default): ranked by match score against the Riser's needed skills,
  // rating as tiebreaker. 'rating_desc'/'rating_asc': the Figma "Sort By Rating"
  // filter's two directions — an explicit opt-in, never silently removed.
  // 'rating' accepted as a legacy alias for 'rating_desc' (DRIFT-022's original
  // shipped value, before ascending support existed) — normalized on the way out
  // so downstream code only ever sees the 3 real values.
  sort: z
    .enum(['relevance', 'rating', 'rating_desc', 'rating_asc'])
    .default('relevance')
    .transform((v) => (v === 'rating' ? 'rating_desc' : v)),
  // Multi-select (connect-lifter/page.tsx's Language checkbox group) — any Lifter
  // whose profile.languages (real onboarding-collected json string[], not free
  // text) includes at least one selected language. Same repeated/comma/single-
  // value acceptance as industry/experience above.
  language: z.preprocess(
    toTrimmedStringArray,
    z.array(z.string().trim().min(1).max(50)).optional(),
  ),
  // Multi-select day-of-week (connect-lifter/page.tsx's Availability checkbox
  // group) — any Lifter with at least one recurring availability window
  // (availability_windows) on one of the selected days. Approximate: doesn't
  // subtract blackout exceptions or already-booked sessions — that precise
  // open-slot computation is availability.service.ts's computeOpenSlots, run
  // per-Lifter on the booking page, too expensive to run per-candidate over a
  // paginated Browse query. This is a coarse discovery filter ("do they
  // generally take sessions on this day"), not a promise of an open slot on
  // any specific date.
  availability: z.preprocess(
    toTrimmedStringArray,
    z.array(z.enum(DAYS_OF_WEEK)).optional(),
  ),
});

export const lifterPriceSchema = z.object({
  min_inr: z.number().int().nonnegative(),
  max_inr: z.number().int().nonnegative(),
});

export const lifterCardSchema = z.object({
  lifter_id: z.string().uuid(),
  name: z.string(),
  title: z.string(),
  bio: z.string().nullable(),
  years_experience: z.enum(EXPERIENCE_BANDS).nullable(),
  expertise_tags: z.array(z.string()),
  rating: z.number().min(1).max(5).nullable(),
  review_count: z.number().int().nonnegative(),
  price: lifterPriceSchema.nullable(),
  photo_url: z.string().nullable(),
  bookable: z.boolean(),
  match_score: z.number().int().min(0).max(100).nullable(),
});

export const liftersResponseSchema = z.object({
  lifters: z.array(lifterCardSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
});

export type LiftersQuery = z.infer<typeof liftersQuerySchema>;
export type LifterCard = z.infer<typeof lifterCardSchema>;
export type LiftersResponse = z.infer<typeof liftersResponseSchema>;

// ─── Lifter full profile ──────────────────────────────────────────────────────

export const certificationSchema = z.object({
  name: z.string(),
  issuer: z.string().optional(),
  year: z.number().int().optional(),
});

export const serviceOfferingSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  category: z.string(),
  duration_minutes: z.number().int(),
  price_inr: z.number().int(),
  description: z.string(),
  delivery_format: z.string(),
});

export const lifterProfileSchema = z.object({
  lifter_id: z.string().uuid(),
  name: z.string(),
  photo_url: z.string().nullable(),
  title: z.string(),
  bio: z.string().nullable(),
  linkedin_url: z.string().nullable(),
  industry: z.string().nullable(),
  years_experience: z.enum(EXPERIENCE_BANDS).nullable(),
  expertise_tags: z.array(z.string()),
  key_achievements: z.string().nullable(),
  certifications: z.array(certificationSchema),
  verified: z.boolean(),
  session_count: z.number().int().nonnegative(),
  rating: z.number().min(1).max(5).nullable(),
  review_count: z.number().int().nonnegative(),
  bookable: z.boolean(),
  // D182: true when the viewing Riser and this Lifter are the same account
  // (a "both" user viewing their own Lifter profile) — distinct from
  // `bookable`, which is purely plan-eligibility and knows nothing about who
  // is asking. The frontend uses this to hide/disable Book Session before the
  // backend's own `cannot_book_self` check ever has to fire.
  is_own_profile: z.boolean(),
  offerings: z.array(serviceOfferingSchema),
  // TI-REPUTATION: composite reliability + feedback score, distinct from
  // `rating` above (which is feedback-only). Null + 'insufficient_data' below
  // the admin-configured minimum session count, never a fabricated number.
  reputation_score: z.number().int().min(0).max(100).nullable(),
  reputation_status: z.enum(['insufficient_data', 'scored']),
  // Skill/journey match detail for the viewing Riser — null when the Riser has
  // no stated skills, or this Lifter covers none of them (no real signal).
  match: z
    .object({
      score: z.number().int().min(0).max(100),
      covered_skills: z.array(z.string()),
      needed_count: z.number().int().nonnegative(),
      journey_fit: z.number(),
      lifter_current_title: z.string().nullable(),
    })
    .nullable(),
});

export type LifterProfile = z.infer<typeof lifterProfileSchema>;
