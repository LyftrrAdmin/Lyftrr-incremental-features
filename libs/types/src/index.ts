import { z } from 'zod';
import {
  SESSION_VALUE_MIN_INR,
  SESSION_VALUE_MAX_INR,
  LIFTER_EXPERTISE_MIN_AREAS,
  LIFTER_EXPERTISE_MAX_AREAS,
  SERVICE_OFFERING_DURATION_OPTIONS_MINUTES,
  SERVICE_OFFERING_HELPING_TAGS_MAX,
  SERVICE_OFFERING_TITLE_MAX_LENGTH,
  SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH,
  LIFTER_AVAILABILITY_BLOCKS_MAX,
  LIFTER_MAX_SESSIONS_PER_WEEK_MIN,
  LIFTER_MAX_SESSIONS_PER_WEEK_MAX,
  LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH,
  RISER_CAREER_AMBITION_MAX_LENGTH,
} from '@lyftrr/constants';

// ─── Enums ───────────────────────────────────────────────────────────────────

export const UserTypeSchema = z.enum(['riser', 'lifter', 'both']);
export type UserType = z.infer<typeof UserTypeSchema>;

export const SessionStatusSchema = z.enum([
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW',
  'PENDING_RISER_CONFIRMATION',
]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ConsentPurposeSchema = z.enum(['onboarding', 'marketing', 'analytics']);
export type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export const VerificationStatusSchema = z.enum(['pending', 'approved', 'rejected']);
export type VerificationStatusState = z.infer<typeof VerificationStatusSchema>;

// ─── Experience Band ───────────────────────────────────────────────────────────
// Canonical experience representation across frontend/backend/DB. The AI contract
// stays numeric — bands are converted to a representative int only at the BFF
// boundary (see EXPERIENCE_BAND_YEARS + trajectory.service loadProfileSnapshot).

export const EXPERIENCE_BANDS = ['0-2', '3-5', '6-10', '10-15', '15+'] as const;
export const ExperienceBandSchema = z.enum(EXPERIENCE_BANDS);
export type ExperienceBand = z.infer<typeof ExperienceBandSchema>;

/** Band → representative integer years, used only at the BFF→AI boundary. */
export const EXPERIENCE_BAND_YEARS: Record<ExperienceBand, number> = {
  '0-2': 1,
  '3-5': 4,
  '6-10': 8,
  '10-15': 12,
  '15+': 17,
};

// ─── User ────────────────────────────────────────────────────────────────────

export const UserSchema = z.object({
  id:             z.string().uuid(),
  clerkId:        z.string(),
  email:          z.string().email(),
  name:           z.string().min(1),
  avatarUrl:      z.string().url().nullable(),
  userType:       UserTypeSchema,
  orgId:          z.string().uuid().nullable(),
  enterpriseTier: z.string().nullable(),
  createdAt:      z.string().datetime(),
  updatedAt:      z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

// ─── Profile ─────────────────────────────────────────────────────────────────

export const ProfileSchema = z.object({
  userId:          z.string().uuid(),
  bio:             z.string().nullable(),
  linkedinUrl:     z.string().url().nullable(),
  currentRole:     z.string().nullable(),
  currentCompany:  z.string().nullable(),
  yearsExperience: ExperienceBandSchema.nullable(),
  industry:        z.string().nullable(),
  skills:          z.array(z.string()).default([]),
  goals:           z.array(z.string()).default([]),
});
export type Profile = z.infer<typeof ProfileSchema>;

// ─── Session ─────────────────────────────────────────────────────────────────

export const SessionSchema = z.object({
  id:          z.string().uuid(),
  riserId:     z.string().uuid(),
  lifterId:    z.string().uuid(),
  status:      SessionStatusSchema,
  topic:       z.string().min(1),
  scheduledAt: z.string().datetime().nullable(),
  videoRoomId: z.string().nullable(),
  createdAt:   z.string().datetime(),
});
export type SessionRecord = z.infer<typeof SessionSchema>;

// ─── Consent ─────────────────────────────────────────────────────────────────

export const ConsentRecordSchema = z.object({
  id:                   z.string().uuid(),
  userId:               z.string().uuid(),
  purpose:              ConsentPurposeSchema,
  consentGiven:         z.boolean(),
  privacyNoticeVersion: z.string(),
  timestamp:            z.string().datetime(),
  withdrawnAt:          z.string().datetime().nullable(),
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;

// ─── Verification ────────────────────────────────────────────────────────────

export const VerificationStatusRecordSchema = z.object({
  userId:     z.string().uuid(),
  status:     VerificationStatusSchema,
  score:      z.number().nullable(),
  reviewedAt: z.string().datetime().nullable(),
});
export type VerificationStatusRecord = z.infer<typeof VerificationStatusRecordSchema>;

// ─── API Response Wrapper ────────────────────────────────────────────────────

export const ApiSuccessSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
  });

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code:    z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiSuccess<T> = { success: true; data: T };
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Onboarding: Path Enum ────────────────────────────────────────────────────

export const onboardingPathEnum = z.enum([
  'riser',
  'lifter',
  'both_riser_phase',
  'both_lifter_phase',
]);
export type OnboardingPath = z.infer<typeof onboardingPathEnum>;

// ─── Onboarding: Service Offering ────────────────────────────────────────────

export const ServiceOfferingInputSchema = z.object({
  title:             z.string().min(1).max(SERVICE_OFFERING_TITLE_MAX_LENGTH),
  category:          z.enum(['resume_review', 'mock_interview', 'career_guidance', 'skill_coaching', 'networking', 'portfolio_review', 'salary_negotiation', 'other']),
  duration_minutes:  z.number().int().refine((v) => (SERVICE_OFFERING_DURATION_OPTIONS_MINUTES as readonly number[]).includes(v), { message: `duration_minutes must be one of ${SERVICE_OFFERING_DURATION_OPTIONS_MINUTES.join(', ')}` }),
  // BUG-ONB-LIFTER-01 AC-8: the min bound here was 0 (any price, including free
  // sessions) — fixed to use the shared bounds (SESSION_VALUE_MIN_INR/MAX_INR)
  // so onboarding and post-onboarding editing enforce the same range.
  price_inr:         z.number().int().min(SESSION_VALUE_MIN_INR).max(SESSION_VALUE_MAX_INR),
  description:       z.string().min(1).max(SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH),
  delivery_format:   z.enum(['video_call', 'async_feedback', 'chat']),
  // "What you will be helping with" — free-form tags, distinct from `category`.
  helping_with_tags: z.array(z.string().max(50)).max(SERVICE_OFFERING_HELPING_TAGS_MAX).optional(),
});
export type ServiceOfferingInput = z.infer<typeof ServiceOfferingInputSchema>;

export const ServiceOfferingsPayloadSchema = z.array(ServiceOfferingInputSchema).min(1);
export type ServiceOfferingsPayload = z.infer<typeof ServiceOfferingsPayloadSchema>;

// ─── Onboarding: Riser Step Data ─────────────────────────────────────────────

export const RiserStepDataSchema = z.object({
  current_role:          z.string().optional(),
  current_company:       z.string().optional(),
  years_experience:      ExperienceBandSchema.optional(),
  resume_url:            z.string().url().optional(),
  target_role:           z.string().optional(),
  target_timeline:       z.string().optional(),
  career_ambition:       z.string().max(RISER_CAREER_AMBITION_MAX_LENGTH).optional(),
  current_skills:        z.array(z.string()).optional(),
  industry:              z.string().max(100).optional(),
  professional_function: z.string().max(100).optional(),
  movement_type:         z.enum(['grow_in_track', 'switch_careers', 'exploring']).optional(),
  salary_dip_comfort:    z.enum(['not_at_all', 'short_term', 'comfortable']).optional(),
  // skills_to_develop: intentionally absent — AI-generated (Sprint 6)
  session_style:         z.enum(['structured', 'conversational', 'hands_on']).optional(),
  frequency:             z.enum(['once_a_week', 'twice_a_week', 'once_a_fortnight', 'once_a_month']).optional(),
});
export type RiserStepData = z.infer<typeof RiserStepDataSchema>;

// ─── Onboarding: Lifter Step Data ────────────────────────────────────────────

export const CertificationEntrySchema = z.object({
  name:   z.string(),
  issuer: z.string().optional(),
  year:   z.number().int().optional(),
});
export type CertificationEntry = z.infer<typeof CertificationEntrySchema>;

// 24h "HH:MM" — same exact-time format the standalone availability editor
// contract uses (apps/backend/src/contracts/availability.ts), not a coarse band.
const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM (24h)');

// A repeatable availability block: a set of days that all share one exact time
// range. Multiple blocks let a Lifter express disjoint availability in the same
// day (e.g. 07:00–09:00 AND 18:00–21:00 on Mon/Wed/Fri) — one shared range for
// every selected day can't represent that, so this is an array, not a singleton.
export const AvailabilityBlockSchema = z
  .object({
    days_of_week: z.array(z.string()).min(1),
    start_time:   timeOfDaySchema,
    end_time:     timeOfDaySchema,
  })
  .refine((b) => b.start_time < b.end_time, {
    message: 'start_time must be before end_time',
    path: ['end_time'],
  });
export type AvailabilityBlock = z.infer<typeof AvailabilityBlockSchema>;

// Closed set from the "Who do you help?" chip select — Define Expertise step.
export const WHO_DO_YOU_HELP_OPTIONS = [
  'Students', 'Freshers', 'Mid Level Professionals', 'Founders', 'Managers', 'Executives',
] as const;
export const WhoDoYouHelpSchema = z.enum(WHO_DO_YOU_HELP_OPTIONS);
export type WhoDoYouHelp = z.infer<typeof WhoDoYouHelpSchema>;

// Distinct from `years_experience` (career length) — how long this Lifter has
// been mentoring specifically. Exact band boundaries aren't design-specified yet
// (the Figma dropdown ships closed with no visible options); revisit if that changes.
export const MENTORING_EXPERIENCE_BANDS = ['<1', '1-3', '3-5', '5+'] as const;
export const MentoringExperienceBandSchema = z.enum(MENTORING_EXPERIENCE_BANDS);
export type MentoringExperienceBand = z.infer<typeof MentoringExperienceBandSchema>;

export const LifterStepDataSchema = z.object({
  current_role:               z.string().optional(),
  current_company:            z.string().optional(),
  industry:                    z.string().max(100).optional(),
  years_experience:            ExperienceBandSchema.optional(),
  key_achievements:            z.string().max(LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH).optional(),
  accomplishment_tags:         z.array(z.string()).optional(),
  certifications:              z.array(CertificationEntrySchema).optional(),
  expertise_areas:             z.array(z.string()).min(LIFTER_EXPERTISE_MIN_AREAS).max(LIFTER_EXPERTISE_MAX_AREAS).optional(),
  who_do_you_help:             z.array(WhoDoYouHelpSchema).optional(),
  mentoring_years_experience:  MentoringExperienceBandSchema.optional(),
  service_offerings:           z.array(ServiceOfferingInputSchema).optional(),
  // General "Weekly Availability": lifter-wide windows that apply to every
  // offering (availability_windows with offering_id = NULL) — see AvailabilityBlockSchema.
  availability_blocks:         z.array(AvailabilityBlockSchema).max(LIFTER_AVAILABILITY_BLOCKS_MAX).optional(),
  timezone:                    z.string().optional(),
  max_sessions_per_week:       z.number().int().min(LIFTER_MAX_SESSIONS_PER_WEEK_MIN).max(LIFTER_MAX_SESSIONS_PER_WEEK_MAX).optional(),
  bio:                         z.string().optional(),
  linkedin_url:                z.string().url().optional(),
});
export type LifterStepData = z.infer<typeof LifterStepDataSchema>;

// ─── Onboarding: State ────────────────────────────────────────────────────────

export const OnboardingStateSchema = z.object({
  userId:       z.string(),
  step:         z.number().int().min(0),
  path:         onboardingPathEnum.optional(),
  consentGiven: z.boolean().default(false),
  riserData:    RiserStepDataSchema.optional(),
  lifterData:   LifterStepDataSchema.optional(),
});
export type OnboardingState = z.infer<typeof OnboardingStateSchema>;

// ─── Auth Entry ───────────────────────────────────────────────────────────────

export * from './auth-entry';

// ─── Onboarding: API Types ────────────────────────────────────────────────────

export const ClerkWebhookEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('session.created'),
    data: z.object({ id: z.string(), user_id: z.string(), created_at: z.number() }),
  }),
  z.object({
    type: z.literal('session.ended'),
    data: z.object({ id: z.string(), user_id: z.string(), created_at: z.number() }),
  }),
  z.object({
    type: z.literal('user.created'),
    data: z.object({
      id: z.string(),
      created_at: z.number(),
      external_accounts: z.array(z.object({ provider: z.string() })),
    }),
  }),
  z.object({
    type: z.literal('session.token_refreshed'),
    data: z.object({ id: z.string(), user_id: z.string(), created_at: z.number() }),
  }),
]);
export type ClerkWebhookEvent = z.infer<typeof ClerkWebhookEventSchema>;

export const OnboardingCompleteRequestSchema = z.object({
  path:     onboardingPathEnum,
  riserData: RiserStepDataSchema.optional(),
  lifterData: LifterStepDataSchema.optional(),
});
export type OnboardingCompleteRequest = z.infer<typeof OnboardingCompleteRequestSchema>;

export const OnboardingStatusResponseSchema = z.object({
  onboardingComplete:  z.boolean(),
  userType:            UserTypeSchema.optional(),
  verificationStatus:  VerificationStatusSchema.optional(),
  onboarding_phase:    onboardingPathEnum.optional(),
});
export type OnboardingStatusResponse = z.infer<typeof OnboardingStatusResponseSchema>;
