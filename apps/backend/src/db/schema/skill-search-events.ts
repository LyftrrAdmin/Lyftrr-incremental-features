import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { skills } from './skills';

// One row per (Connect search × skill key) pair — logged whenever a Riser's
// relevance-sorted Connect search has a non-empty needed-skills set
// (connect-lifters.service.ts). Powers the Lifter dashboard's "Skills in
// Demand" panel: real, catalog-backed demand signal, not a data-source
// fabrication, since there's no structured skill-tag filter to count instead.
export const skillSearchEvents = pgTable(
  'skill_search_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    skill_key: text('skill_key')
      .notNull()
      .references(() => skills.key, { onDelete: 'cascade' }),
    searched_at: timestamp('searched_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('skill_search_events_skill_key_searched_at_idx').on(t.skill_key, t.searched_at)],
);
