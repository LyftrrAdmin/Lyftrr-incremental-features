import { pgTable, uuid, integer, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessions } from './sessions';
import { reliabilityRoleEnum, reliabilityEventTypeEnum } from './enums';

// TI-REPUTATION: one row per system-observed reliability event (never from
// self-reported disputes — see reputation.service.ts's comment). The
// reputation score is always recomputed fresh from this table, never
// incremented, so it can't drift (same discipline as profiles.rating_avg).
export const sessionReliabilityEvents = pgTable('session_reliability_events', {
  id:         uuid('id').primaryKey().defaultRandom(),
  session_id: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'restrict' }),
  user_id:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  role:       reliabilityRoleEnum('role').notNull(),
  event_type: reliabilityEventTypeEnum('event_type').notNull(),
  created_at: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  userRoleIdx: index('session_reliability_events_user_role_idx').on(table.user_id, table.role),
}));

// Single admin-editable row (seeded by migration 0028; the app always reads/
// writes the one existing row, never inserts a second). Mirrors
// referral_reward_tiers' "tune without a redeploy" rationale.
export const reputationConfig = pgTable('reputation_config', {
  id:                     uuid('id').primaryKey().defaultRandom(),
  no_show_penalty:        integer('no_show_penalty').notNull().default(25),
  late_join_penalty:      integer('late_join_penalty').notNull().default(10),
  cancellation_penalty:   integer('cancellation_penalty').notNull().default(15),
  // 0-100: how much the reliability component counts vs. the feedback
  // (average rating) component when both are present.
  reliability_weight_pct: integer('reliability_weight_pct').notNull().default(60),
  min_sessions_for_score: integer('min_sessions_for_score').notNull().default(3),
  updated_at:             timestamp('updated_at').notNull().defaultNow(),
});
