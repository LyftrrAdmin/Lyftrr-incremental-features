# Data Model: Home Dashboard and Rise (Trajectory) Page

**Feature**: 003-home-rise | **Date**: 2026-04-17

---

## Entity Overview

| Entity | Table | Change Type | Notes |
|--------|-------|-------------|-------|
| Profile | `profiles` | **Extended** | Add XP, streak, Lifter stats, match quality, skills columns |
| CareerTrajectory | `career_trajectories` | **New** | 1:1 with User (Riser + Dual) |
| TrajectoryMilestone | `trajectory_milestones` | **New** | 1:many with career_trajectories |
| LegacyTrajectory | `legacy_trajectories` | **New** | 1:1 with User (Lifter + Dual) |
| LegacyMilestone | `legacy_milestones` | **New** | 1:many with legacy_trajectories |
| ActivityFeedItem | `activity_feed` | **New** | 1:many with User; append-only event log |
| User | `users` | **No change** | user_type drives response shape |
| Session | `sessions` | **No change** | Queried for upcoming session + daily ROI |

---

## Extended Table: `profiles`

### New Columns (Sprint 3 additions)

```typescript
// apps/backend/src/db/schema/profiles.ts — additions only

// Shared (all user types)
current_skills:         jsonb('current_skills').default([]),          // skill key slugs from libs/constants/skills.ts
current_xp:             integer('current_xp').notNull().default(0),
streak_days:            integer('streak_days').notNull().default(0),
longest_streak:         integer('longest_streak').notNull().default(0),
last_active_at:         timestamp('last_active_at'),
match_quality_avg_pct:  real('match_quality_avg_pct').default(0),

// Lifter + Dual only (nullable for Risers)
lives_impacted:         integer('lives_impacted').default(0),
value_created_total:    numeric('value_created_total', { precision: 10, scale: 2 }).default('0'),
value_created_month:    numeric('value_created_month', { precision: 10, scale: 2 }).default('0'),
return_rate_pct:        real('return_rate_pct').default(0),
legacy_score:           integer('legacy_score').default(0),
```

**Notes**:
- `current_skills`: JSON array of skill key strings — e.g., `["product_management", "data_analysis"]`. Values MUST be valid keys from `libs/constants/skills.ts`. No display labels stored.
- `match_quality_avg_pct`: denormalized average computed from completed sessions. Seeded directly in Sprint 3; recalculated by matching job in Sprint 6.
- Lifter stat columns are nullable for Risers and carry `DEFAULT 0` to avoid NULL checks in rendering.
- `sessions_total` and `sessions_this_month` are NOT stored in `profiles` — they are computed by `COUNT` queries on the `sessions` table at request time (seeded sessions make this viable).

**Migration**: Drizzle `ALTER TABLE profiles ADD COLUMN ...` via `drizzle-kit generate`.

---

## New Table: `career_trajectories`

### Purpose

Stores a Riser's or Dual user's career trajectory: the path from their current role to their goal role, including projected ROI uplift and goal skills. Trajectory data is statically seeded in Sprint 3; Gemini AI generation replaces seeding in Sprint 6.

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/trajectories.ts

import { pgTable, uuid, text, integer, numeric, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const careerTrajectories = pgTable('career_trajectories', {
  id:                   uuid('id').primaryKey().defaultRandom(),
  user_id:              uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  current_role:         text('current_role').notNull(),
  goal_role:            text('goal_role').notNull(),
  estimated_months:     integer('estimated_months').notNull(),         // e.g., 18 (months to goal)
  projected_lpa_uplift: numeric('projected_lpa_uplift', { precision: 6, scale: 2 }).notNull(),
  goal_skills:          jsonb('goal_skills').notNull().default([]),    // skill key slugs for the goal role
  created_at:           timestamp('created_at').notNull().defaultNow(),
  updated_at:           timestamp('updated_at').notNull().defaultNow(),
});
```

**Constraints**:
- `user_id` is UNIQUE — enforces 1:1 (one active trajectory per user at a time)
- `onDelete: cascade` — trajectory deleted when user is deleted (DPDP erasure)
- `goal_skills`: JSON array of skill key slugs from `libs/constants/skills.ts` — used for skills gap comparison against `profiles.current_skills`

---

## New Table: `trajectory_milestones`

### Purpose

Stores the ordered milestones on a user's career trajectory path. 4–6 rows per trajectory.

### Drizzle Schema

```typescript
export const trajectoryMilestones = pgTable('trajectory_milestones', {
  id:                uuid('id').primaryKey().defaultRandom(),
  trajectory_id:     uuid('trajectory_id').notNull().references(() => careerTrajectories.id, { onDelete: 'cascade' }),
  name:              text('name').notNull(),
  description:       text('description').notNull(),
  completion_pct:    integer('completion_pct').notNull().default(0),   // 0–100
  is_unlocked:       boolean('is_unlocked').notNull().default(false),
  order_index:       integer('order_index').notNull(),                 // 1-based ordering
  created_at:        timestamp('created_at').notNull().defaultNow(),
});
```

**Constraints**:
- `completion_pct` range 0–100 enforced at application layer (Zod schema)
- `order_index` must be unique per trajectory (application-level constraint; DB unique index on `(trajectory_id, order_index)`)

---

## New Table: `legacy_trajectories`

### Purpose

Stores a Lifter's or Dual user's impact trajectory: their impact goal, current progress, and value created stats. Mirror structure of `career_trajectories` for Lifters.

### Drizzle Schema

```typescript
export const legacyTrajectories = pgTable('legacy_trajectories', {
  id:                      uuid('id').primaryKey().defaultRandom(),
  user_id:                 uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  impact_goal_label:       text('impact_goal_label').notNull(),         // e.g., "Help 100 Risers"
  impact_goal_target:      integer('impact_goal_target').notNull(),     // e.g., 100
  current_impact_count:    integer('current_impact_count').notNull().default(0),
  total_value_created:     numeric('total_value_created', { precision: 10, scale: 2 }).notNull().default('0'),
  value_created_this_month: numeric('value_created_this_month', { precision: 10, scale: 2 }).notNull().default('0'),
  created_at:              timestamp('created_at').notNull().defaultNow(),
  updated_at:              timestamp('updated_at').notNull().defaultNow(),
});
```

---

## New Table: `legacy_milestones`

### Purpose

Ordered milestone records on a Lifter's legacy trajectory. Seeded with 3–5 canonical milestones per Lifter.

### Drizzle Schema

```typescript
export const legacyMilestones = pgTable('legacy_milestones', {
  id:                uuid('id').primaryKey().defaultRandom(),
  legacy_traj_id:    uuid('legacy_traj_id').notNull().references(() => legacyTrajectories.id, { onDelete: 'cascade' }),
  name:              text('name').notNull(),
  is_completed:      boolean('is_completed').notNull().default(false),
  completed_at:      timestamp('completed_at'),
  order_index:       integer('order_index').notNull(),
  created_at:        timestamp('created_at').notNull().defaultNow(),
});
```

**Seeded milestones** (for all Lifter seed users): "First 10 sessions", "First Riser promoted", "50 sessions", "100 sessions" — `is_completed` and `completed_at` set according to the user's seeded session count.

---

## New Table: `activity_feed`

### Purpose

Append-only event log for the Recent Activity feed widget. One row per discrete event. Written by the backend at event time. In Sprint 3, populated via seed data.

### Drizzle Schema

```typescript
// apps/backend/src/db/schema/activity-feed.ts

import { pgTable, uuid, text, pgEnum, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const activityEventTypeEnum = pgEnum('activity_event_type', [
  'session_completed',
  'badge_earned',
  'milestone_reached',
  'level_up',            // reserved for Sprint 6 gamification
  'streak_milestone',    // reserved for Sprint 6
]);

export const activityFeed = pgTable('activity_feed', {
  id:          uuid('id').primaryKey().defaultRandom(),
  user_id:     uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  event_type:  activityEventTypeEnum('event_type').notNull(),
  description: text('description').notNull(),              // human-readable; no PII
  created_at:  timestamp('created_at').notNull().defaultNow(),
});
```

**Indexes**: `CREATE INDEX activity_feed_user_id_created_at_idx ON activity_feed(user_id, created_at DESC)` — supports the `ORDER BY created_at DESC LIMIT 5` query efficiently.

**Constraints**:
- `description` MUST NOT contain PII — enforced at application layer; no names, emails, or user IDs in the string.
- Rows are never deleted except via user erasure (cascade on `user_id`).
- Sprint 3 uses only: `session_completed`, `badge_earned`, `milestone_reached`. The `level_up` and `streak_milestone` event types are reserved for Sprint 6.

---

## New Constants Files

### `libs/constants/skills.ts`

```typescript
export type SkillCategory = 'technical' | 'management' | 'domain' | 'soft';

export interface SkillMeta {
  label: string;
  category: SkillCategory;
}

export const SKILLS: Record<string, SkillMeta> = {
  product_management:    { label: 'Product Management',    category: 'management' },
  data_analysis:         { label: 'Data Analysis',         category: 'technical' },
  system_design:         { label: 'System Design',         category: 'technical' },
  leadership:            { label: 'Leadership',            category: 'soft' },
  stakeholder_mgmt:      { label: 'Stakeholder Management', category: 'management' },
  agile_scrum:           { label: 'Agile / Scrum',         category: 'management' },
  machine_learning:      { label: 'Machine Learning',      category: 'technical' },
  sql:                   { label: 'SQL',                   category: 'technical' },
  python:                { label: 'Python',                category: 'technical' },
  communication:         { label: 'Communication',         category: 'soft' },
  negotiation:           { label: 'Negotiation',           category: 'soft' },
  fintech:               { label: 'Fintech',               category: 'domain' },
  healthtech:            { label: 'Healthtech',            category: 'domain' },
  edtech:                { label: 'Edtech',                category: 'domain' },
  go_to_market:          { label: 'Go-To-Market',          category: 'management' },
  ux_design:             { label: 'UX Design',             category: 'technical' },
  fundraising:           { label: 'Fundraising',           category: 'domain' },
  public_speaking:       { label: 'Public Speaking',       category: 'soft' },
  // Additional skills may be added without schema migration (string keys only)
};

export type SkillKey = keyof typeof SKILLS;
```

### `libs/constants/xp-levels.ts`

```typescript
export interface XPLevel {
  name: string;
  minXp: number;
  maxXp: number; // Number.MAX_SAFE_INTEGER for the last level (Infinity is not JSON-serializable)
}

export const XP_LEVELS: XPLevel[] = [
  { name: 'Starter',     minXp: 0,     maxXp: 499   },
  { name: 'Explorer',    minXp: 500,   maxXp: 1499  },
  { name: 'Climber',     minXp: 1500,  maxXp: 2999  },
  { name: 'Achiever',    minXp: 3000,  maxXp: 5999  },
  { name: 'Trailblazer', minXp: 6000,  maxXp: 9999  },
  { name: 'Visionary',   minXp: 10000, maxXp: 15999 },
  { name: 'Luminary',    minXp: 16000, maxXp: 24999 },
  { name: 'Legend',      minXp: 25000, maxXp: Number.MAX_SAFE_INTEGER },
];

export function getLevelForXp(xp: number): XPLevel {
  return XP_LEVELS.findLast(l => xp >= l.minXp) ?? XP_LEVELS[0];
}
```

### `libs/constants/session-value.ts`

```typescript
/** Estimated value of one session in INR — used for ROI widget (Sprint 3 static value) */
export const SESSION_VALUE_INR = 1500;
```

---

## Entity Relationship Summary

```
users (1) ──── (1) profiles              [extended: XP, streak, Lifter stats]
users (1) ──── (0..1) career_trajectories
career_trajectories (1) ──── (4–6) trajectory_milestones
users (1) ──── (0..1) legacy_trajectories
legacy_trajectories (1) ──── (3–5) legacy_milestones
users (1) ──── (*) activity_feed         [append-only]
users (1) ──── (*) sessions              [existing — queried for upcoming + daily ROI]
```

---

## Seed Data Plan

Sprint 3 seeds three test users — one of each type — with realistic values:

| User | Type | XP | Level | Streak | Trajectory | Milestones | Activity Feed |
|------|------|----|-------|--------|------------|------------|---------------|
| Priya | Riser | 450 | Explorer | 7 days | PM path, 2/5 done | 5 cards, 2 unlocked | 5 events |
| Arjun | Lifter | — | — | — | Legacy: Help 100 Risers, 47/100 | 3/4 done | 5 events |
| Ritu | Dual | 1200 | Explorer | 14 days | PM path + Legacy | Both sets | 5 events |
