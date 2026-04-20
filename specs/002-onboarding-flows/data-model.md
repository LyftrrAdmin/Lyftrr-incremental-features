# Data Model: Onboarding Flows

**Feature**: 002-onboarding-flows | **Date**: 2026-04-20 (updated from 2026-04-17)

---

## Entity Overview

| Entity | Table | Change Type | Notes |
|--------|-------|-------------|-------|
| LearningPreferences | `learning_preferences` | **New** | 1:1 with User (Riser + Both-Riser phase only) |
| AvailabilityPreferences | `availability_preferences` | **New** | 1:1 with User (Lifter + Both-Lifter phase) |
| ServiceOffering | `service_offerings` | **New** | 1:N with User — multiple rows per Lifter; required from day one |
| Profile | `profiles` | **Extended** | Add `career_ambition`, `professional_function`, `resume_parsed`, `key_achievements`, `certifications`; `skills_to_develop` NOT written during onboarding (AI-populated, Sprint 6) |
| AuditLog | `audit_logs` (enum only) | **Extended** | Add 5 auth event types to `auditActionEnum` |
| OnboardingState | client-side only | **New (ephemeral)** | Zustand + localStorage; no DB table; paths: `riser \| lifter \| both_riser_phase \| both_lifter_phase` |
| ConsentRecord | `consent_records` | **No change** | First real records written in this sprint (Sprint 1 schema) |
| VerificationStatus | `verification_status` | **No change** | First records created at Lifter/Both completion (Sprint 1 schema) |
| User | `users` | **No change** | `user_type` field set at step 1 (Sprint 1 schema) |

---

## New Table: `learning_preferences`

### Purpose

Stores Riser users' session style preference and desired frequency. Separate 1:1 table — same pattern as `verification_status` — isolates Riser-specific preferences from the shared `profiles` table and allows independent evolution. Written for Riser path and Both-Riser phase completion.

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/onboarding.ts

import { pgTable, uuid, text, integer, pgEnum, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const sessionStyleEnum = pgEnum('session_style', [
  'structured',
  'conversational',
  'hands_on',
]);

export const frequencyPreferenceEnum = pgEnum('frequency_preference', [
  'once_a_week',
  'twice_a_week',
  'once_a_fortnight',
  'once_a_month',
]);

export const learningPreferences = pgTable('learning_preferences', {
  user_id:              uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  session_style:        sessionStyleEnum('session_style').notNull(),
  frequency_preference: frequencyPreferenceEnum('frequency_preference').notNull(),
  created_at:           timestamp('created_at').notNull().defaultNow(),
  updated_at:           timestamp('updated_at').notNull().defaultNow(),
});
```

**Constraints**:
- `user_id` is both PK and FK — enforces strict 1:1 with `users`
- `onDelete: cascade` — preferences are deleted when the user is deleted (DPDP right to erasure)
- Both fields are `notNull()` — both are required during onboarding (no partial writes)
- Enums are DB-level — invalid values are rejected before the ORM layer

**Who writes this**: `onboarding.service.ts → completeRiserOnboarding()` and `completeBothRiserPhase()` — written once at Riser path completion, inside the onboarding transaction.

---

## New Table: `availability_preferences`

### Purpose

Stores Lifter users' session availability: days of week, IANA timezone, and weekly capacity. Separate 1:1 table for the same reasons as `learning_preferences`. Written for Lifter path and Both-Lifter phase completion.

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/onboarding.ts (continued)

import { json } from 'drizzle-orm/pg-core';

export const dayOfWeekEnum = pgEnum('day_of_week', [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

export const availabilityPreferences = pgTable('availability_preferences', {
  user_id:               uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  days_of_week:          json('days_of_week').$type<DayOfWeek[]>().notNull().default([]),
  timezone:              text('timezone').notNull(),
  max_sessions_per_week: integer('max_sessions_per_week').notNull(),
  created_at:            timestamp('created_at').notNull().defaultNow(),
  updated_at:            timestamp('updated_at').notNull().defaultNow(),
});

// Type alias exported from libs/types
export type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
```

**Constraints**:
- `user_id` is both PK and FK — 1:1 with `users`
- `days_of_week`: stored as JSON array of `DayOfWeek` strings; application layer validates array contents against the enum before insert (Zod schema)
- `timezone`: free text validated at application layer against IANA database (e.g., `Asia/Kolkata`); no DB-level check (IANA list is too large for a PG enum)
- `max_sessions_per_week`: positive integer; application layer enforces min 1 / max 20 (Zod `z.number().min(1).max(20)`)

**Who writes this**: `onboarding.service.ts → completeLifterOnboarding()` — written once at Lifter path completion (and Both-Lifter phase).

---

## New Table: `service_offerings`

### Purpose

Stores Lifter service offerings. A single Lifter must be able to publish **multiple** distinct offerings (e.g., "30-min Resume Review" + "60-min Mock Interview"). Multiple rows per Lifter is a hard requirement from day one — do not use a JSONB column on `profiles`. This mirrors Topmate's multi-offering model and is required by the Service Offerings builder (Screen F).

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/onboarding.ts (continued)

import { pgTable, uuid, text, integer, boolean, pgEnum, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const serviceOfferingCategoryEnum = pgEnum('service_offering_category', [
  'resume_review',
  'mock_interview',
  'career_guidance',
  'skill_coaching',
  'networking',
  'portfolio_review',
  'salary_negotiation',
  'other',
]);

export const deliveryFormatEnum = pgEnum('delivery_format', [
  'video_call',
  'async_feedback',
  'chat',
]);

export const serviceOfferings = pgTable('service_offerings', {
  id:              uuid('id').primaryKey().defaultRandom(),
  lifter_id:       uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title:           text('title').notNull(),
  category:        serviceOfferingCategoryEnum('category').notNull(),
  duration_minutes: integer('duration_minutes').notNull(),
  price_inr:       integer('price_inr').notNull(),
  description:     text('description').notNull(),
  delivery_format: deliveryFormatEnum('delivery_format').notNull(),
  is_active:       boolean('is_active').notNull().default(true),
  created_at:      timestamp('created_at').notNull().defaultNow(),
  updated_at:      timestamp('updated_at').notNull().defaultNow(),
});
```

**Constraints**:
- `id` is a UUID PK — allows direct lookup by offering id (e.g., booking flow)
- `lifter_id` FK with `onDelete: cascade` — offerings deleted when user is deleted (DPDP)
- `title`: no DB length constraint; application layer enforces max 120 chars (Zod)
- `price_inr`: stored as integer paise equivalent? No — stored as whole INR. Min 0 (free sessions allowed), application layer enforces max 10000 (Zod)
- `duration_minutes`: valid values enforced at application layer (15, 30, 45, 60, 90)
- `is_active`: soft-delete flag — deactivated offerings are hidden from Riser search but not deleted
- At least 1 active offering required at Lifter onboarding completion (enforced by service layer before committing transaction)

**Who writes this**: `onboarding.service.ts → completeLifterOnboarding()` — inserts all offerings in a single transaction with other profile data. Min 1, max 5 per onboarding submission.

---

## Modified Table: `profiles`

### New Columns (Sprint 2 additions)

```typescript
// apps/backend/src/db/schema/profiles.ts — additions only

export const profiles = pgTable('profiles', {
  // ... existing Sprint 1 columns ...
  user_id:               uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  bio:                   text('bio'),
  linkedin_url:          text('linkedin_url'),
  current_role:          text('current_role'),
  current_company:       text('current_company'),
  years_experience:      integer('years_experience'),
  skills:                json('skills').$type<string[]>().default([]),
  goals:                 json('goals').$type<string[]>().default([]),
  // Sprint 2 additions:
  target_role:           text('target_role'),
  target_timeline:       text('target_timeline'),
  career_ambition:       text('career_ambition'),       // Riser Screen B free-text, max 500 chars
  industry:              varchar('industry', { length: 100 }),
  professional_function: varchar('professional_function', { length: 100 }),
  resume_parsed:         boolean('resume_parsed').default(false),
  expertise_areas:       json('expertise_areas').$type<string[]>().default([]),
  key_achievements:      text('key_achievements'),      // Lifter Screen D, max 1000 chars
  certifications:        json('certifications').$type<CertificationEntry[]>().default([]),
  // NOT written during onboarding — populated by Sprint 6 AI trajectory engine:
  // skills_to_develop   json('skills_to_develop').$type<string[]>().default([])
});

// CertificationEntry type (libs/types)
export type CertificationEntry = {
  name: string;
  issuer?: string;
  year?: number;
};
```

**CRITICAL**: `skills_to_develop` is **not** written during onboarding. It is populated exclusively by the Sprint 6 AI trajectory engine after trajectory generation. The onboarding service MUST NOT write to this column. Any attempt to do so is a bug.

**Rationale for adding to `profiles` (not new table)**: `target_role`, `target_timeline`, `career_ambition`, `industry`, `professional_function`, `expertise_areas`, `key_achievements`, and `certifications` are direct profile attributes describing the user's professional identity — used by the matching algorithm. Unlike `learning_preferences` and `availability_preferences` (configuration preferences that evolve independently), these are core profile data. Pulling them into a separate table would add a join for every profile read.

---

## Modified Enum: `auditActionEnum`

### Extension

```typescript
// apps/backend/src/db/schema/audit.ts

// Sprint 1 original:
export const auditActionEnum = pgEnum('audit_action', [
  'CONSENT_GIVEN',
  'CONSENT_WITHDRAWN',
  'VERIFICATION_SUBMITTED',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
  'ADMIN_ACTION',
]);

// Sprint 2 extension (new values appended):
export const auditActionEnum = pgEnum('audit_action', [
  'CONSENT_GIVEN',
  'CONSENT_WITHDRAWN',
  'VERIFICATION_SUBMITTED',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
  'ADMIN_ACTION',
  // Auth event types (Sprint 2):
  'SIGN_IN',
  'SIGN_OUT',
  'SIGN_UP',
  'TOKEN_REFRESH',
  'AUTH_FAILURE',
]);
```

**Migration note**: PostgreSQL `ALTER TYPE ... ADD VALUE` is safe for append-only enum extensions and does not require a table rewrite. Drizzle Kit generates this correctly. Existing `audit_logs` rows are unaffected.

---

## Client-Side Entity: `OnboardingState`

### Purpose

Ephemeral cross-step state managed by Zustand in the browser. No server-side representation. Cleared from localStorage on successful onboarding completion.

### TypeScript Type (in `libs/types`)

```typescript
// libs/types/src/index.ts

export const onboardingPathEnum = z.enum([
  'riser',
  'lifter',
  'both_riser_phase',   // "Both" user: currently completing Riser steps
  'both_lifter_phase',  // "Both" user: Riser complete, now completing Lifter steps
]);
export type OnboardingPath = z.infer<typeof onboardingPathEnum>;

export const ServiceOfferingInputSchema = z.object({
  title:            z.string().min(1).max(120),
  category:         z.enum(['resume_review', 'mock_interview', 'career_guidance', 'skill_coaching', 'networking', 'portfolio_review', 'salary_negotiation', 'other']),
  duration_minutes: z.number().int().refine(v => [15, 30, 45, 60, 90].includes(v)),
  price_inr:        z.number().int().min(0).max(10000),
  description:      z.string().min(1).max(500),
  delivery_format:  z.enum(['video_call', 'async_feedback', 'chat']),
});

export const RiserStepDataSchema = z.object({
  // Screen A — RoleCompanyStep
  current_role:          z.string().optional(),
  current_company:       z.string().optional(),
  resume_url:            z.string().url().optional(),   // set after successful resume upload
  // Screen B — CareerGoalStep
  target_role:           z.string().optional(),
  target_timeline:       z.string().optional(),
  career_ambition:       z.string().max(500).optional(), // free-text aspiration field
  // Screen C — SkillsIndustryStep
  current_skills:        z.array(z.string()).optional(),
  industry:              z.string().max(100).optional(),
  professional_function: z.string().max(100).optional(),
  // NOTE: skills_to_develop is NOT collected here — AI-generated (Sprint 6)
  // Screen D — LearningPreferencesStep
  session_style:         z.enum(['structured', 'conversational', 'hands_on']).optional(),
  frequency:             z.enum(['once_a_week', 'twice_a_week', 'once_a_fortnight', 'once_a_month']).optional(),
});

export const LifterStepDataSchema = z.object({
  // Screen A (shared with Riser — pre-filled for Both-Lifter phase)
  current_role:          z.string().optional(),
  current_company:       z.string().optional(),
  years_experience:      z.number().int().min(0).optional(),
  // Screen D — AccomplishmentsStep
  key_achievements:      z.string().max(1000).optional(),
  accomplishment_tags:   z.array(z.string()).optional(),
  certifications:        z.array(z.object({
    name:   z.string(),
    issuer: z.string().optional(),
    year:   z.number().int().optional(),
  })).optional(),
  // Screen E — ExpertiseStep
  expertise_areas:       z.array(z.string()).optional(),
  // Screen F — ServiceOfferingsStep (min 1 required at submission)
  service_offerings:     z.array(ServiceOfferingInputSchema).optional(),
  // Screen G — AvailabilityStep
  days_of_week:          z.array(z.string()).optional(),
  timezone:              z.string().optional(),
  max_sessions_per_week: z.number().int().min(1).max(20).optional(),
  // Screen H — BioStep
  bio:                   z.string().optional(),
  linkedin_url:          z.string().url().optional(),
});

// NOTE: DualStepDataSchema is removed. "Both" users use the sequential path:
// - both_riser_phase → RiserStepDataSchema
// - both_lifter_phase → LifterStepDataSchema (pre-filled with role/company from Riser phase)
// The store holds path-appropriate data for each phase independently.

export const OnboardingStateSchema = z.object({
  userId:       z.string(),
  step:         z.number().int().min(0),
  path:         onboardingPathEnum.optional(),
  consentGiven: z.boolean().default(false),
  // For both_riser_phase: riserData is present; lifterData is absent
  // For both_lifter_phase: lifterData is present; riserData carries completed Riser snapshot
  riserData:    RiserStepDataSchema.optional(),
  lifterData:   LifterStepDataSchema.optional(),
});

export type OnboardingState = z.infer<typeof OnboardingStateSchema>;
```

**Zustand store key pattern**: `onboarding_${userId}` (e.g., `onboarding_user_abc123`). This prevents state bleed on shared devices between users.

**Both path state transition**:
1. User selects "Both" → `path: 'both_riser_phase'`, `step: 1`
2. Riser flow completes → API `POST /api/onboarding/complete-riser-phase` → server sets `onboarding_phase = 'both_lifter_phase'`; client sets `path: 'both_lifter_phase'`, `step: 1`, pre-fills `lifterData.current_role` and `lifterData.current_company` from `riserData`
3. Lifter flow completes → API `POST /api/onboarding/complete` → server marks onboarding complete; client clears localStorage key

---

## Entity Relationship Summary

```text
users (Sprint 1)
  │
  ├─1:1─► profiles (Sprint 1 + Sprint 2 columns)
  │
  ├─1:1─► learning_preferences (Sprint 2 — Riser path + Both-Riser phase)
  │
  ├─1:1─► availability_preferences (Sprint 2 — Lifter path + Both-Lifter phase)
  │
  ├─1:N─► service_offerings (Sprint 2 — Lifter path + Both-Lifter phase; min 1 per Lifter)
  │
  ├─1:1─► verification_status (Sprint 1 — Lifter + Both at completion)
  │
  ├─1:N─► consent_records (Sprint 1 — first real record written in Sprint 2)
  │
  └─1:N─► audit_logs (Sprint 1 — auth events written in Sprint 2)

OnboardingState (client-side localStorage — no FK relationship)
  path: 'riser' | 'lifter' | 'both_riser_phase' | 'both_lifter_phase'
```

---

## Migration File Order

| Migration | File | Contents |
|-----------|------|----------|
| 0001 | `0001_initial_schema.sql` | Sprint 1: all 8 tables (generated by `drizzle-kit`) |
| 0002 | `0002_audit_append_trigger.sql` | Sprint 1: raw DDL trigger (append-only `audit_logs`) |
| 0003 | `0003_onboarding_schema.sql` | Sprint 2: `learning_preferences`, `availability_preferences`, `service_offerings` tables; `profiles` new columns (`target_role`, `target_timeline`, `career_ambition`, `industry`, `professional_function`, `resume_parsed`, `expertise_areas`, `key_achievements`, `certifications`); `audit_action` enum extension; new enums (`session_style`, `frequency_preference`, `service_offering_category`, `delivery_format`) |

**Migration 0003 notes**:
- `ALTER TYPE audit_action ADD VALUE 'SIGN_IN'` etc. — safe, no table lock
- New tables have FK to `users` — `users` must exist (migration order enforced by drizzle-kit)
- New `profiles` columns are nullable — no default values needed; safe migration on populated table
- `service_offerings` is a new table — no data migration required
- Seed data for fixed-category enums is handled at the application layer (Zod schema), not via DB seed

---

## Index Recommendations

| Table | Index | Reason |
|-------|-------|--------|
| `learning_preferences` | PK `user_id` (auto) | 1:1 lookup always by user_id |
| `availability_preferences` | PK `user_id` (auto) | 1:1 lookup always by user_id |
| `service_offerings` | `(lifter_id, is_active)` composite | Filter active offerings by Lifter — used in booking and search flows |
| `service_offerings` | PK `id` (auto) | Direct lookup by offering id (booking flow) |
| `audit_logs` | `(action, created_at)` composite | Filter by event type + time range for SOC 2 reporting |
| `audit_logs` | `(user_id, created_at)` composite | User-specific audit history queries |
