# Data Model: Platform Foundation

**Feature**: 001-platform-foundation | **Date**: 2026-04-17

---

## Entity Overview

| Entity | Table | Primary Key | Notes |
|--------|-------|-------------|-------|
| User | `users` | UUID | Clerk auth anchor; includes B2B stubs |
| Profile | `profiles` | UUID (= user_id) | 1:1 with User |
| VerificationStatus | `verification_status` | UUID (= user_id) | 1:1 with User (Lifters) |
| Session | `sessions` | UUID | Riser↔Lifter mentoring engagement |
| ConsentRecord | `consent_records` | UUID | DPDP Act 2023 compliance |
| AuditLog | `audit_logs` | UUID | SOC 2 append-only trail |

---

## Drizzle Schema Definitions

### Table: `users`

```typescript
import { pgTable, uuid, text, timestamp, pgEnum } from 'drizzle-orm/pg-core';

export const userTypeEnum = pgEnum('user_type', ['riser', 'lifter', 'both']);

export const users = pgTable('users', {
  id:            uuid('id').primaryKey().defaultRandom(),
  clerk_id:      text('clerk_id').notNull().unique(),
  email:         text('email').notNull().unique(),
  name:          text('name').notNull(),
  avatar_url:    text('avatar_url'),
  user_type:     userTypeEnum('user_type').notNull(),
  // B2B-ready nullable stubs
  org_id:        uuid('org_id'),
  enterprise_tier: text('enterprise_tier'),
  created_at:    timestamp('created_at').notNull().defaultNow(),
  updated_at:    timestamp('updated_at').notNull().defaultNow(),
});
```

**Constraints**: `clerk_id` unique (Clerk external ID), `email` unique, `user_type` enum enforced at DB level.
**B2B stubs**: `org_id` and `enterprise_tier` are nullable — no FK yet (org table is future sprint).

---

### Table: `profiles`

```typescript
import { pgTable, uuid, text, integer, json } from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  user_id:          uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  bio:              text('bio'),
  linkedin_url:     text('linkedin_url'),
  current_role:     text('current_role'),
  current_company:  text('current_company'),
  years_experience: integer('years_experience'),
  industry:         text('industry'),
  skills:           json('skills').$type<string[]>().default([]),
  goals:            json('goals').$type<string[]>().default([]),
});
```

**Constraints**: `user_id` is both PK and FK — enforces 1:1 with `users`. `onDelete: cascade` removes profile when user is deleted.

---

### Table: `verification_status`

```typescript
import { pgTable, uuid, text, real, timestamp, pgEnum } from 'drizzle-orm/pg-core';

export const verificationStatusEnum = pgEnum('verification_status_state', [
  'pending', 'approved', 'rejected'
]);

export const verificationStatus = pgTable('verification_status', {
  user_id:     uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  status:      verificationStatusEnum('status').notNull().default('pending'),
  score:       real('score'),
  reviewed_at: timestamp('reviewed_at'),
});
```

**Constraints**: `user_id` is PK + FK (1:1). `status` defaults to `pending` — set on Lifter signup.

---

### Table: `sessions`

```typescript
import { pgTable, uuid, text, timestamp, pgEnum } from 'drizzle-orm/pg-core';

export const sessionStatusEnum = pgEnum('session_status', [
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'
]);

export const sessions = pgTable('sessions', {
  id:            uuid('id').primaryKey().defaultRandom(),
  riser_id:      uuid('riser_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  lifter_id:     uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  status:        sessionStatusEnum('status').notNull().default('PENDING'),
  topic:         text('topic').notNull(),
  scheduled_at:  timestamp('scheduled_at'),
  video_room_id: text('video_room_id'),
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
```

**Constraints**: `onDelete: restrict` on both FKs — cannot delete a user with sessions (preserves audit trail).

**State machine**:
```
PENDING → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED
                ↘               ↘                ↘
              CANCELLED       EXPIRED          NO_SHOW
```

---

### Table: `consent_records`

```typescript
import { pgTable, uuid, boolean, text, timestamp, pgEnum } from 'drizzle-orm/pg-core';

export const consentPurposeEnum = pgEnum('consent_purpose', [
  'onboarding', 'marketing', 'analytics'
]);

export const consentRecords = pgTable('consent_records', {
  id:                    uuid('id').primaryKey().defaultRandom(),
  user_id:               uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose:               consentPurposeEnum('purpose').notNull(),
  consent_given:         boolean('consent_given').notNull(),
  privacy_notice_version: text('privacy_notice_version').notNull(),
  timestamp:             timestamp('timestamp').notNull().defaultNow(),
  withdrawn_at:          timestamp('withdrawn_at'),
});
```

**DPDP Act 2023 compliance**: Every consent record captures the privacy notice version at time of consent. `withdrawn_at` enables right-to-withdrawal without deleting the record (immutable evidence that consent was given then withdrawn).

---

### Table: `audit_logs`

```typescript
import { pgTable, uuid, text, jsonb, timestamp, pgEnum } from 'drizzle-orm/pg-core';

export const auditActionEnum = pgEnum('audit_action', [
  // Auth events
  'USER_CREATED', 'USER_UPDATED', 'USER_DELETED',
  // Verification events
  'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED',
  // Session events
  'SESSION_CREATED', 'SESSION_ACCEPTED', 'SESSION_CANCELLED', 'SESSION_COMPLETED',
  // Consent events
  'CONSENT_GIVEN', 'CONSENT_WITHDRAWN',
  // Admin events
  'ADMIN_ACTION',
]);

export const auditLogs = pgTable('audit_logs', {
  id:            uuid('id').primaryKey().defaultRandom(),
  actor_user_id: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action:        auditActionEnum('action').notNull(),
  entity_type:   text('entity_type').notNull(),
  entity_id:     uuid('entity_id').notNull(),
  metadata:      jsonb('metadata'),           // NO PII — IDs and state only
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
```

**SOC 2 requirement**: `actor_user_id` is nullable (set null if actor deleted — preserves log). `metadata` MUST NOT contain PII.

---

## Append-Only Trigger (Raw SQL)

This trigger cannot be expressed in Drizzle's TypeScript DSL. It is added as a raw SQL migration file alongside the Drizzle-generated migrations.

```sql
-- Migration: 0002_audit_logs_append_only_trigger.sql

CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: UPDATE and DELETE are not permitted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();
```

**Rationale**: DB-level enforcement cannot be bypassed by application code, direct DB access, or ORM layer. Meets SOC 2 audit trail requirement.

---

## Entity Relationships

```
users (1) ──── (1) profiles              [cascade delete]
users (1) ──── (1) verification_status   [cascade delete]
users (1) ──── (*) consent_records       [cascade delete]
users (1) ──── (*) audit_logs            [set null on delete]
users (1) ──── (*) sessions [as riser]   [restrict delete]
users (1) ──── (*) sessions [as lifter]  [restrict delete]
```

**Cascade policy summary**:
- Profile + VerificationStatus + ConsentRecords: cascade delete with user (user owns them)
- AuditLogs: set null on actor delete (log persists for compliance)
- Sessions: restrict delete (cannot delete user with session history — data integrity)

---

## Index Recommendations

```sql
-- Frequently queried columns
CREATE INDEX idx_users_clerk_id ON users(clerk_id);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_sessions_riser_id ON sessions(riser_id);
CREATE INDEX idx_sessions_lifter_id ON sessions(lifter_id);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_consent_records_user_id ON consent_records(user_id);
CREATE INDEX idx_audit_logs_actor_user_id ON audit_logs(actor_user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
```

---

## Migration File Order

```
apps/backend/src/db/migrations/
├── 0001_initial_schema.sql         # All 8 tables + enums (drizzle-kit generated)
└── 0002_audit_logs_trigger.sql     # Append-only trigger (hand-written raw SQL)
```

Drizzle Kit manages migration state via `__drizzle_migrations` table. Both files run in sequence on `drizzle-kit migrate`.

---

## Data Volume Assumptions (Sprint 1)

- MVP launch target: ~1,000 users
- `audit_logs` retention: minimum 1 year (SOC 2 requirement)
- `consent_records`: one record per purpose per user (typically 1-3)
- `sessions`: low initial volume; `onDelete: restrict` is safe at this scale
- Indexes above are sufficient for MVP; query optimization deferred to later sprints
