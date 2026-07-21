import {
  pgTable,
  serial,
  text,
  timestamp,
  jsonb,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './users';

export type TaxonomyEditorialProposal = {
  action: 'add_alias' | 'propose_level';
  level_id?: string;
  alias?: string;
  track_id?: string;
  canonical_title?: string;
  aliases?: string[];
  title?: string;
  context?: Record<string, unknown>;
};

export const taxonomyEditorialQueue = pgTable('taxonomy_editorial_queue', {
  id: serial('id').primaryKey(),
  status: text('status').notNull().default('pending'),
  proposal: jsonb('proposal').$type<TaxonomyEditorialProposal>().notNull(),
  proposed_by: uuid('proposed_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewed_by: uuid('reviewed_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  review_notes: text('review_notes'),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  reviewed_at: timestamp('reviewed_at', { withTimezone: true }),
});
