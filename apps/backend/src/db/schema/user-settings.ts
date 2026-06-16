import { boolean, jsonb, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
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
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
