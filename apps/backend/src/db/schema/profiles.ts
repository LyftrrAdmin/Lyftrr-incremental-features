import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  json,
  jsonb,
  varchar,
  timestamp,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import { experienceBandEnum } from './enums';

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
  resume_parsed: boolean('resume_parsed').default(false),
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
  role_resolution_meta: jsonb(
    'role_resolution_meta',
  ).$type<RoleResolutionMeta | null>(),
  // skills_to_develop: NOT here — AI-populated by Sprint 6 trajectory engine only
});
