import { pgTable, text, uuid, jsonb, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { careerTrajectories } from './career-trajectories';

/**
 * A refine request that would actually regenerate AI content (a new/renamed
 * stage, or a free-text request) is previewed here before it's committed —
 * generated once by the AI, stored, and committed byte-for-byte later so
 * what the Riser approved is exactly what gets persisted (the AI call
 * itself isn't deterministic, so re-calling it at commit time could return
 * something different from what was shown).
 *
 * `id` is the same value as the generating job's `public_job_id` (both are
 * already-opaque random tokens) so a client can poll
 * `GET /api/trajectory/refine/preview/:id` with the id it got back from
 * `POST /api/trajectory/refine/preview` without a second lookup table.
 */
export const trajectoryRefinementPreviews = pgTable(
  'trajectory_refinement_previews',
  {
    id: text('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trajectory_id: uuid('trajectory_id')
      .notNull()
      .references(() => careerTrajectories.id, { onDelete: 'cascade' }),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    summary: jsonb('summary').$type<Record<string, unknown>>().notNull(),
    /** The original refine request body — read back at commit time to
     * apply weeklyHours/etc. to the trajectory row, since committing
     * doesn't re-run the request that generated this preview. */
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    created_at: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('trajectory_refinement_previews_user_idx').on(t.user_id)],
);
