import { pgTable, uuid, text, integer, boolean, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';

// Denormalized, trigger-maintained shadow of lifter_skills/profiles/verification_status/
// service_offerings, purpose-built for match-score computation. Kept in sync automatically
// by 4 database triggers (db/index.ts's ensureLifterMatchIndexTriggers) — not application
// code — so a "did someone remember to also update this" gap can never happen (this
// session already found two separate silent-staleness bugs from that exact pattern
// elsewhere: a migration journal entry that silently never applied, and an auth check
// that silently never fired). Every column is always recomputed fresh from the real
// source tables on the relevant trigger firing, never patched incrementally — same
// discipline as profiles.rating_avg and the TI-REPUTATION scores.
export const lifterMatchIndex = pgTable('lifter_match_index', {
  lifter_id: uuid('lifter_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  skill_keys: text('skill_keys').array().notNull().default([]),
  track_id: text('track_id'),
  ordinal: integer('ordinal'),
  // Precomputed: verification_status.status = 'approved' AND at least one
  // active + approved service_offering exists for this lifter.
  is_bookable: boolean('is_bookable').notNull().default(false),
  // Unused — added by migration 0029, never wired to a writer or reader. Left
  // alone rather than repurposed: `rating_score`/`reliability_score` below are
  // the two independent signals matching actually reads (see lifter-match.utils.ts);
  // reusing this blended column for either would silently double-count reliability.
  reputation_score: integer('reputation_score'),
  // profiles.rating_avg (1-5) scaled to 0-100 — pure feedback signal, no reliability mixed in.
  rating_score: integer('rating_score'),
  // profiles.lifter_reliability_score, mirrored here so buildRiserMatchCache can
  // score candidates without a live join back to profiles per Lifter.
  reliability_score: integer('reliability_score'),
  updated_at: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  skillKeysGinIdx: index('lifter_match_index_skill_keys_gin_idx').using('gin', table.skill_keys),
}));
