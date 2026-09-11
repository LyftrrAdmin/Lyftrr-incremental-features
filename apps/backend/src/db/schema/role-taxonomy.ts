import {
  pgTable,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// Reference to the taxonomy tables owned by infra/sql/006_role_taxonomy.sql and
// infra/sql/011_synthetic_role_levels.sql and populated by the AI service's seed
// scripts and its synthesis writer. The backend reads them, and writes only
// through the synthetic-level review path (an admin action) — never on a user's
// request.

export const roleTracks = pgTable('role_tracks', {
  track_id: text('track_id').primaryKey(),
  display_name: text('display_name').notNull(),
  industry: text('industry'),
  function: text('function'),
  // false once a human promotes the track; see reviewSyntheticLevel().
  is_synthetic: boolean('is_synthetic').notNull().default(false),
});

export const roleLevels = pgTable('role_levels', {
  level_id: text('level_id').primaryKey(),
  track_id: text('track_id').notNull(),
  ordinal: integer('ordinal').notNull(),
  canonical_title: text('canonical_title').notNull(),
  // Reachable by exact normalized alias and level_id hydration only while true.
  is_synthetic: boolean('is_synthetic').notNull().default(false),
});

/**
 * One row per normalized title ever synthesized. `status` is the source of
 * truth for what a human decided about it; the row is cascade-deleted with its
 * level, so a rejected level leaves no provenance row behind.
 */
export const roleLevelSynthesis = pgTable('role_level_synthesis', {
  normalized_title: text('normalized_title').primaryKey(),
  level_id: text('level_id').notNull(),
  raw_title: text('raw_title').notNull(),
  model: text('model').notNull(),
  prompt_version: text('prompt_version').notNull(),
  raw_response: jsonb('raw_response'),
  status: text('status').notNull().default('active'),
  synthesized_by: uuid('synthesized_by'),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  reviewed_at: timestamp('reviewed_at', { withTimezone: true }),
});
