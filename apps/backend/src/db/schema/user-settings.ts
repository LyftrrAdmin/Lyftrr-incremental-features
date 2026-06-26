import { boolean, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';
import { NotificationPrefs } from '../../contracts/user-settings';

export const profileVisibilityEnum = pgEnum('profile_visibility', [
  'public',
  'members',
  'hidden',
]);

export const userSettings = pgTable('user_settings', {
  user_id: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  notification_prefs: jsonb('notification_prefs')
    .$type<NotificationPrefs>()
    .notNull(),
  profile_visibility: profileVisibilityEnum('profile_visibility')
    .notNull()
    .default('members'),
  searchable_by_email: boolean('searchable_by_email').notNull().default(true),
  show_real_name: boolean('show_real_name').notNull().default(true),
  // Relocated from availability_preferences: timezone is a user-level concern
  // (Risers need it to render session times too) and max_sessions_per_week is
  // the Lifter's weekly capacity cap enforced by the booking engine.
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  max_sessions_per_week: integer('max_sessions_per_week').notNull().default(2),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
