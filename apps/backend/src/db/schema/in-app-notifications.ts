import { pgTable, uuid, text, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { notificationCategoryEnum } from './enums';

export const inAppNotifications = pgTable('in_app_notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  // Which of the 4 channel-preference categories this notification belongs to —
  // set by the dispatch layer's NOTIFICATION_TYPES registry, not chosen per call
  // site. DB-level default only backfills pre-existing rows on migration; the
  // application always passes an explicit category.
  category: notificationCategoryEnum('category').notNull().default('systemAlerts'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  read_at: timestamp('read_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
