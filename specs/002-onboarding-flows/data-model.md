# Data Model: Onboarding Flows

**Feature**: 002-onboarding-flows | **Date**: 2026-04-17

---

## Entity Overview

| Entity | Table | Change Type | Notes |
|--------|-------|-------------|-------|
| LearningPreferences | `learning_preferences` | **New** | 1:1 with User (Riser + Dual only) |
| AvailabilityPreferences | `availability_preferences` | **New** | 1:1 with User (Lifter only) |
| Profile | `profiles` | **Extended** | Add `target_role`, `target_timeline` columns |
| AuditLog | `audit_logs` (enum only) | **Extended** | Add 5 auth event types to `auditActionEnum` |
| OnboardingState | client-side only | **New (ephemeral)** | Zustand + localStorage; no DB table |
| ConsentRecord | `consent_records` | **No change** | First real records written in this sprint (Sprint 1 schema) |
| VerificationStatus | `verification_status` | **No change** | First records created at Lifter/Dual completion (Sprint 1 schema) |
| User | `users` | **No change** | `user_type` field set at step 1 (Sprint 1 schema) |

---

## New Table: `learning_preferences`

### Purpose

Stores Riser and Dual users' session style preference and desired frequency. Separate 1:1 table — same pattern as `verification_status` — isolates Riser-specific preferences from the shared `profiles` table and allows independent evolution.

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

**Who writes this**: `onboarding.service.ts → completeOnboarding()` — written once at Riser/Dual path completion, inside the onboarding transaction.

---

## New Table: `availability_preferences`

### Purpose

Stores Lifter users' session availability: days of week, IANA timezone, and weekly capacity. Separate 1:1 table for the same reasons as `learning_preferences`. Dual users do not have an `availability_preferences` record (per spec FR-015: Dual path omits availability collection).

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/onboarding.ts (continued)

import { json } from 'drizzle-orm/pg-core';

export const dayOfWeekEnum = pgEnum('day_of_week', [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

export const availabilityPreferences = pgTable('availability_preferences', {
  user_id:          uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  days_of_week:     json('days_of_week').$type<DayOfWeek[]>().notNull().default([]),
  timezone:         text('timezone').notNull(),
  max_sessions_per_week: integer('max_sessions_per_week').notNull(),
  created_at:       timestamp('created_at').notNull().defaultNow(),
  updated_at:       timestamp('updated_at').notNull().defaultNow(),
});

// Type alias exported from libs/types
export type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
```

**Constraints**:
- `user_id` is both PK and FK — 1:1 with `users`
- `days_of_week`: stored as JSON array of `DayOfWeek` strings; application layer validates array contents against the enum before insert (Zod schema)
- `timezone`: free text validated at application layer against IANA database (e.g., `Asia/Kolkata`); no DB-level check (IANA list is too large for a PG enum)
- `max_sessions_per_week`: positive integer; application layer enforces min 1 / max 20 (Zod `z.number().min(1).max(20)`)

**Who writes this**: `onboarding.service.ts → completeOnboarding()` — written once at Lifter path completion.

---

## Modified Table: `profiles`

### New Columns

```typescript
// apps/backend/src/db/schema/profiles.ts — additions only

export const profiles = pgTable('profiles', {
  // ... existing Sprint 1 columns ...
  user_id:          uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  bio:              text('bio'),
  linkedin_url:     text('linkedin_url'),
  current_role:     text('current_role'),
  current_company:  text('current_company'),
  years_experience: integer('years_experience'),
  industry:         text('industry'),
  skills:           json('skills').$type<string[]>().default([]),
  goals:            json('goals').$type<string[]>().default([]),
  // Sprint 2 additions:
  target_role:      text('target_role'),
  target_timeline:  text('target_timeline'),
  skills_to_develop: json('skills_to_develop').$type<string[]>().default([]),
  expertise_areas:  json('expertise_areas').$type<string[]>().default([]),
});
```

**Rationale for adding to `profiles` (not new table)**: `target_role`, `target_timeline`, `skills_to_develop`, and `expertise_areas` are direct profile attributes — they describe the user's professional identity and will be used by the matching algorithm in future sprints. Pulling them into a separate table would add a join for every profile read. Unlike `learning_preferences` and `availability_preferences` (configuration preferences that evolve independently), these are core profile data.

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

export const onboardingPathEnum = z.enum(['riser', 'lifter', 'dual']);
export type OnboardingPath = z.infer<typeof onboardingPathEnum>;

export const RiserStepDataSchema = z.object({
  // step 2
  current_role:       z.string().optional(),
  current_company:    z.string().optional(),
  // step 3
  target_role:        z.string().optional(),
  target_timeline:    z.string().optional(),
  // step 4
  current_skills:     z.array(z.string()).optional(),
  skills_to_develop:  z.array(z.string()).optional(),
  // step 5
  session_style:      z.enum(['structured', 'conversational', 'hands_on']).optional(),
  frequency:          z.enum(['once_a_week', 'twice_a_week', 'once_a_fortnight', 'once_a_month']).optional(),
});

export const LifterStepDataSchema = z.object({
  // step 2 (shared with Riser)
  current_role:       z.string().optional(),
  current_company:    z.string().optional(),
  // step 3 (Lifter-specific — expertise)
  expertise_areas:    z.array(z.string()).optional(),
  // step 4 (Lifter-specific)
  years_experience:   z.number().optional(),
  linkedin_url:       z.string().optional(),
  // step 5 (Lifter-specific)
  bio:                z.string().optional(),
  // step 6 (Lifter-specific)
  days_of_week:       z.array(z.string()).optional(),
  timezone:           z.string().optional(),
  max_sessions_per_week: z.number().optional(),
});

export const DualStepDataSchema = RiserStepDataSchema.merge(
  LifterStepDataSchema.omit({
    // role + company already in RiserStepDataSchema — no duplication
    current_role: true,
    current_company: true,
    days_of_week: true,
    timezone: true,
    max_sessions_per_week: true,
  })
);

export const OnboardingStateSchema = z.object({
  userId:          z.string(),
  step:            z.number().int().min(0),
  path:            onboardingPathEnum.optional(),
  consentGiven:    z.boolean().default(false),
  data:            z.union([RiserStepDataSchema, LifterStepDataSchema, DualStepDataSchema]),
});

export type OnboardingState = z.infer<typeof OnboardingStateSchema>;
```

**Zustand store key pattern**: `onboarding_${userId}` (e.g., `onboarding_user_abc123`). This prevents state bleed on shared devices between users.

---

## Entity Relationship Summary

```text
users (Sprint 1)
  │
  ├─1:1─► profiles (Sprint 1 + Sprint 2 columns)
  │
  ├─1:1─► learning_preferences (Sprint 2 — Riser + Dual only)
  │
  ├─1:1─► availability_preferences (Sprint 2 — Lifter only)
  │
  ├─1:1─► verification_status (Sprint 1 — Lifter + Dual at completion)
  │
  ├─1:N─► consent_records (Sprint 1 — first real record written in Sprint 2)
  │
  └─1:N─► audit_logs (Sprint 1 — auth events written in Sprint 2)

OnboardingState (client-side localStorage — no FK relationship)
```

---

## Migration File Order

| Migration | File | Contents |
|-----------|------|----------|
| 0001 | `0001_initial_schema.sql` | Sprint 1: all 8 tables (generated by `drizzle-kit`) |
| 0002 | `0002_audit_append_trigger.sql` | Sprint 1: raw DDL trigger (append-only `audit_logs`) |
| 0003 | `0003_onboarding_schema.sql` | Sprint 2: `learning_preferences`, `availability_preferences` tables; `profiles` new columns; `audit_action` enum extension |

**Migration 0003 notes**:
- `ALTER TYPE audit_action ADD VALUE 'SIGN_IN'` etc. — safe, no table lock
- New tables have FK to `users` — `users` must exist (migration order enforced by drizzle-kit)
- New `profiles` columns are nullable — no default values needed; safe migration on populated table

---

## Index Recommendations

| Table | Index | Reason |
|-------|-------|--------|
| `learning_preferences` | PK `user_id` (auto) | 1:1 lookup always by user_id |
| `availability_preferences` | PK `user_id` (auto) | 1:1 lookup always by user_id |
| `audit_logs` | `(action, created_at)` composite | Filter by event type + time range for SOC 2 reporting |
| `audit_logs` | `(user_id, created_at)` composite | User-specific audit history queries |
