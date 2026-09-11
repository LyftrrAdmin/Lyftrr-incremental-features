import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  json,
  jsonb,
  varchar,
  numeric,
  timestamp,
  date,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import {
  experienceBandEnum,
  reputationStatusEnum,
  movementTypeEnum,
  salaryDipComfortEnum,
} from './enums';

export type RoleResolutionLegMeta = {
  levelId: string;
  trackId: string;
  ordinal: number;
  canonicalTitle: string;
  confidence: 'high' | 'medium' | 'low';
  method: string;
  score: number;
  resolvedAt: string;
  inputHash: string;
};

export type RoleResolutionMeta = {
  current?: RoleResolutionLegMeta;
  target?: RoleResolutionLegMeta;
  /**
   * The target level the *baseline questionnaire* asks about — never the
   * trajectory target. `target` stays undefined for an aspirational title so
   * Reality Check cannot score the goal against a level the user already
   * holds; this leg carries the synthesized level that the readiness check
   * needs for that same title. Optional, so every persisted row written before
   * this feature stays valid.
   */
  questionnaireTarget?: RoleResolutionLegMeta;
};

export type CertificationEntry = {
  name: string;
  issuer?: string;
  year?: number;
};

export type OnboardingDraftValues = Record<string, unknown>;

export const profiles = pgTable('profiles', {
  user_id: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  bio: text('bio'),
  linkedin_url: text('linkedin_url'),
  current_role: text('current_role'),
  current_company: text('current_company'),
  years_experience: experienceBandEnum('years_experience'),
  skills: json('skills').$type<string[]>().default([]),
  goals: json('goals').$type<string[]>().default([]),
  // Sprint 2 additions
  target_role: text('target_role'),
  target_timeline: text('target_timeline'),
  career_ambition: text('career_ambition'),
  industry: varchar('industry', { length: 100 }),
  professional_function: varchar('professional_function', { length: 100 }),
  movement_type: movementTypeEnum('movement_type'),
  salary_dip_comfort: salaryDipComfortEnum('salary_dip_comfort'),
  resume_parsed: boolean('resume_parsed').default(false),
  // skillKey -> AI-estimated BARS level (1-3), from resume text. Pending until
  // the Riser confirms/corrects it via the baseline questionnaire (TI-FE-01.2)
  // — never written to user_skills directly, only offered as a pre-selected
  // suggestion. Survives onboarding completion (unlike riser_draft, which is
  // cleared then) since the baseline flow runs afterward, on its own page.
  resume_skill_estimates: jsonb('resume_skill_estimates').$type<Record<string, number> | null>(),
  expertise_areas: json('expertise_areas').$type<string[]>().default([]),
  key_achievements: text('key_achievements'),
  certifications: json('certifications')
    .$type<CertificationEntry[]>()
    .default([]),
  riser_draft: jsonb('riser_draft').$type<OnboardingDraftValues | null>(),
  riser_draft_step: integer('riser_draft_step'),
  lifter_draft: jsonb('lifter_draft').$type<OnboardingDraftValues | null>(),
  lifter_draft_step: integer('lifter_draft_step'),
  draft_last_updated: timestamp('draft_last_updated'),
  resolved_current_level_id: text('resolved_current_level_id'),
  resolved_target_level_id: text('resolved_target_level_id'),
  // Read only by baseline-questionnaire.service.ts. Never copy this into
  // resolved_target_level_id — see infra/sql/012_questionnaire_target_level.sql
  // for why the two columns exist separately.
  questionnaire_target_level_id: text('questionnaire_target_level_id'),
  role_resolution_meta: jsonb(
    'role_resolution_meta',
  ).$type<RoleResolutionMeta | null>(),
  // skills_to_develop: NOT here — AI-populated by Sprint 6 trajectory engine only
  // RazorPayX: opaque contact ID — bank/UPI details live in RazorPayX, never in our DB
  razorpayx_contact_id: text('razorpayx_contact_id'),
  // Registration fields — self-declared on /auth/register, synced from Clerk
  // unsafeMetadata by the user.created webhook. Phone is unverified contact info.
  phone: text('phone'),
  date_of_birth: date('date_of_birth'),
  gender: text('gender'),
  languages: json('languages').$type<string[]>().default([]),
  // Lifter-only "Define expertise" fields — who they mentor + how long they've
  // been doing it (distinct from `years_experience`, which is career length).
  who_do_you_help: json('who_do_you_help').$type<string[]>().default([]),
  mentoring_years_experience: varchar('mentoring_years_experience', {
    length: 20,
  }),
  // Lifter-only: recomputed from session_feedback (riser-authored rows only) every time a new
  // review lands — see feedback.service.ts's submitFeedback(). Null until the first review.
  rating_avg: numeric('rating_avg', { precision: 2, scale: 1 }),
  rating_count: integer('rating_count').notNull().default(0),
  // TI-REPUTATION: cached, always-recomputed-fresh (never incremented) per-role
  // reputation score — see reputation.service.ts's refreshReputationScore().
  // Null score + status='insufficient_data' until min_sessions_for_score is met.
  lifter_reputation_score: integer('lifter_reputation_score'),
  lifter_reputation_status: reputationStatusEnum('lifter_reputation_status')
    .notNull()
    .default('insufficient_data'),
  riser_reputation_score: integer('riser_reputation_score'),
  riser_reputation_status: reputationStatusEnum('riser_reputation_status')
    .notNull()
    .default('insufficient_data'),
  // The reliability-only sub-score reputation.service.ts computes on the way to the
  // blended score above (100 minus no-show/late-join/cancellation penalties), kept
  // as its own field so matching can weight reliability independently of feedback
  // rating instead of re-decomposing an already-blended number. Same null-until-
  // min_sessions_for_score convention as the reputation scores.
  lifter_reliability_score: integer('lifter_reliability_score'),
  riser_reliability_score: integer('riser_reliability_score'),
});
