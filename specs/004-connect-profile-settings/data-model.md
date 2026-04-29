# Data Model: Connect Page, Profile Pages, and Settings

**Feature**: 004-connect-profile-settings | **Sprint**: 4 | **Date**: 2026-04-17

---

## Database Changes Overview

Sprint 4 introduces **1 new table** (`user_settings`), **1 new table** (`audit_logs`), and **extends the `profiles` table** with 3 new columns.

---

## New Table: `user_settings`

One row per user. Created automatically on account creation with all-safe defaults. Stores notification preferences and privacy settings (combined per Q3 clarification — Decision 6 in research.md).

```sql
CREATE TABLE user_settings (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,

  -- Notification toggles
  session_reminders        BOOLEAN NOT NULL DEFAULT TRUE,
  progress_updates         BOOLEAN NOT NULL DEFAULT TRUE,
  match_suggestions        BOOLEAN NOT NULL DEFAULT TRUE,
  platform_announcements   BOOLEAN NOT NULL DEFAULT TRUE,

  -- Quiet hours (nullable — null means no quiet hours configured)
  quiet_hours_start        TIME,       -- HH:MM:SS, e.g. '22:00:00'
  quiet_hours_end          TIME,       -- HH:MM:SS, e.g. '07:00:00'

  -- Digest preference
  digest_preference        TEXT NOT NULL DEFAULT 'immediate'
                             CHECK (digest_preference IN ('immediate', 'daily', 'weekly')),

  -- Privacy settings
  profile_visibility       TEXT NOT NULL DEFAULT 'public'
                             CHECK (profile_visibility IN ('public', 'connections_only')),
  show_xp                  BOOLEAN NOT NULL DEFAULT TRUE,
  show_streak              BOOLEAN NOT NULL DEFAULT TRUE,
  show_sessions_count      BOOLEAN NOT NULL DEFAULT TRUE,
  show_value_created       BOOLEAN NOT NULL DEFAULT TRUE,

  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_settings_user_id ON user_settings(user_id);
```

### TypeScript Interface

```typescript
export interface UserSettingsRow {
  id: string;
  userId: string;
  sessionReminders: boolean;
  progressUpdates: boolean;
  matchSuggestions: boolean;
  platformAnnouncements: boolean;
  quietHoursStart: string | null;   // 'HH:MM:SS' or null
  quietHoursEnd: string | null;
  digestPreference: 'immediate' | 'daily' | 'weekly';
  profileVisibility: 'public' | 'connections_only';
  showXp: boolean;
  showStreak: boolean;
  showSessionsCount: boolean;
  showValueCreated: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

### Validation Rules

- `user_id` MUST be unique — one row per user.
- `quiet_hours_start` and `quiet_hours_end` are both nullable independently, but if either is set, the frontend MUST set both. The backend MUST reject a request that sets one without the other.
- `digest_preference` MUST be one of: `'immediate'`, `'daily'`, `'weekly'`.
- Row MUST be created (with all defaults) when a new user completes onboarding.

---

## New Table: `audit_logs`

Append-only. No `UPDATE` or `DELETE` allowed on this table. Stores privileged-action events for GDPR/DPDP/SOC 2 compliance (Constitution VII). Retained for minimum 1 year.

```sql
CREATE TABLE audit_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id   UUID,              -- NULL for system-initiated actions
  action          TEXT NOT NULL,     -- 'account_deleted' | 'consent_withdrawn' | 'avatar_uploaded' | 'settings_updated' | 'verification_approved' | 'verification_rejected'
  entity_type     TEXT NOT NULL,     -- 'user' | 'profile' | 'consent_record' | 'session' | 'settings'
  entity_id       UUID,              -- FK to the affected row (nullable if entity deleted)
  metadata        JSONB,             -- non-PII context (e.g. { "ip_hash": "...", "action_source": "settings" })
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Partial index for user-scoped audit queries
CREATE INDEX idx_audit_logs_actor_user ON audit_logs(actor_user_id) WHERE actor_user_id IS NOT NULL;
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
```

### TypeScript Interface

```typescript
export type AuditAction =
  | 'account_deleted'
  | 'consent_withdrawn'
  | 'avatar_uploaded'
  | 'settings_updated'
  | 'verification_approved'
  | 'verification_rejected';

export interface AuditLogRow {
  id: string;
  actorUserId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null; // no PII in metadata
  createdAt: Date;
}
```

### Validation Rules

- `actor_user_id` MAY be null for system/scheduled jobs.
- `metadata` MUST NOT contain PII (no names, emails, phone numbers). Use hashed identifiers only.
- Rows are NEVER modified or deleted — the ORM model MUST have no `update` or `delete` operations.

---

## Extended Table: `profiles`

Sprint 4 adds 3 new columns. Existing Sprint 1–3 columns are unchanged.

```sql
-- Sprint 4 migrations
ALTER TABLE profiles
  ADD COLUMN skills_to_develop  JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN expertise_areas    JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN availability       JSONB NOT NULL DEFAULT '[]'::jsonb;
```

### New Column Definitions

| Column | Type | Default | Description |
|---|---|---|---|
| `skills_to_develop` | `JSONB` | `[]` | Array of `SkillKey` strings the user wants to learn |
| `expertise_areas` | `JSONB` | `[]` | Array of `SkillKey` strings representing Lifter expertise (FR-020) |
| `availability` | `JSONB` | `[]` | Array of `AvailabilitySlot` JSON objects (Lifter weekly schedule) |

### AvailabilitySlot JSON Shape

```typescript
interface AvailabilitySlot {
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
  startTime: string; // 'HH:MM' (24-hour)
  endTime:   string; // 'HH:MM' (24-hour)
}
// Example: [{ "day": "monday", "startTime": "09:00", "endTime": "12:00" }]
```

### Validation Rules

- `skills_to_develop` entries MUST be valid `SkillKey` values from `libs/constants/skills.ts`.
- `expertise_areas` entries MUST be valid `SkillKey` values from `libs/constants/skills.ts`.
- `availability` slots: `startTime` MUST be strictly before `endTime` on the same day. Max 20 slots.
- No calendar API integration in Sprint 4 — slots are stored as-is.

---

## Existing Tables Referenced (No Schema Changes)

### `users`

No changes in Sprint 4. Key fields used by Sprint 4 features:

| Field | Type | Notes |
|---|---|---|
| `id` | UUID | PK — used as FK in `user_settings.user_id` |
| `clerk_id` | TEXT | Used for Clerk session revocation on account deletion |
| `email` | TEXT | Read-only on Settings page; used as deletion confirmation phrase |
| `user_type` | TEXT | `'riser' \| 'lifter' \| 'dual'` — controls section visibility in Settings |
| `created_at` | TIMESTAMPTZ | — |

### `profiles`

Key existing fields used by Sprint 4:

| Field | Notes |
|---|---|
| `user_id` | FK to users |
| `username` | Unique; validated via `/api/settings/username/check` before save |
| `avatar_url` | Updated after GCS upload |
| `bio` | Updated in My Profile and Expertise settings |
| `current_role`, `company` | Updated in Career settings |
| `goal_role` | Updated in Career settings; used by match score computation |
| `current_skills` | Updated in Career settings; used by match score computation |
| `current_xp`, `current_level`, `streak_days` | Read-only in Sprint 4 (set by gamification engine) |
| `verification_status` | Read by Sprint 4; verified badge shown on cards and profiles |
| `total_sessions` | Read by Sprint 4 for expert cards |
| `last_active_at` | Read by Sprint 4 for "Recently Active" sort |

### `consent_records`

| Field | Notes |
|---|---|
| `id` | PK |
| `user_id` | FK to users |
| `purpose` | e.g. `'onboarding_data_collection'` |
| `given_at` | Timestamp of consent |
| `withdrawn_at` | Set by `/api/data/consent/withdraw`; null until withdrawn |

### `sessions`

Account deletion anonymises sessions with a counterparty:
- `riser_id` / `lifter_id` set to NULL
- Any cached name fields set to `'Deleted User'`
- Sessions with no counterparty (no other party joined) are hard-deleted

Status values referenced in FR-035 block:
- `'PENDING'` → blocks deletion
- `'SCHEDULED'` → blocks deletion
- `'COMPLETED'`, `'CANCELLED'` → do not block deletion

### `activity_feed`

Hard-deleted on account deletion (no counterparty → can be fully removed). Referenced in data export.

### `user_badges`

Read-only in Sprint 4 (badges introduced Sprint 2). Used to populate achievement shelf on My Profile and public profile.

---

## Entity Relationship Diagram (Sprint 4 additions)

```
users
 ├─── user_settings (1:1, CASCADE delete)
 ├─── profiles      (1:1, already exists — 3 columns added)
 ├─── audit_logs    (1:N via actor_user_id — append-only)
 ├─── consent_records (1:N)
 ├─── sessions      (1:N as riser or lifter)
 ├─── activity_feed (1:N)
 └─── user_badges   (1:N, Sprint 2)
```

---

## Drizzle ORM Migration Files

Sprint 4 migration: `apps/backend/src/db/migrations/0004_connect_profile_settings.ts`

Creates:
1. `user_settings` table
2. `audit_logs` table
3. `ALTER TABLE profiles ADD COLUMN skills_to_develop / expertise_areas / availability`

The `user_settings` row creation MUST be added to the account creation transaction (wherever the `users` row is inserted during onboarding).
