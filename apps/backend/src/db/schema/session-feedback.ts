import { pgTable, uuid, smallint, text, json, boolean, timestamp, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessions } from './sessions';
import { feedbackAuthorRoleEnum } from './enums';

// P3-BE-06: post-session feedback both parties leave about the session and each
// other. Riser-authored rows are surfaced publicly on the Lifter profile
// (GET /api/lifters/:id/reviews); Lifter-authored rows are private (write-only
// for now). One row per side per session — enforced by the unique index.
export const sessionFeedback = pgTable('session_feedback', {
  id:           uuid('id').primaryKey().defaultRandom(),
  session_id:   uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'restrict' }),
  // The user who wrote the feedback and the party it's about (the other side).
  author_id:    uuid('author_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  subject_id:   uuid('subject_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  // Which side authored it — drives public visibility (only 'riser' is public).
  author_role:  feedbackAuthorRoleEnum('author_role').notNull(),
  rating:       smallint('rating').notNull(),          // 1..5, validated at the contract layer
  comment:      text('comment'),
  outcome_tags: json('outcome_tags').$type<string[]>().notNull().default([]),
  // Career-outcome tags (riser-authored only) — distinct from outcome_tags above, which is
  // actually about the Lifter's coaching manner ('helpful', 'well_prepared', etc.), not results.
  result_tags:  json('result_tags').$type<string[]>().notNull().default([]),
  // Lifter-authored only: was the mentee (Riser) prepared for the session? Null on riser rows.
  mentee_prepared: boolean('mentee_prepared'),
  created_at:   timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  // One feedback per side per session (guards accidental double-submit; race-proof backstop).
  sessionAuthorIdx: uniqueIndex('session_feedback_session_author_idx')
    .on(table.session_id, table.author_role),
  // Public reviews list: fetch a Lifter's received feedback newest-first.
  subjectRoleIdx: index('session_feedback_subject_role_idx')
    .on(table.subject_id, table.author_role),
}));
