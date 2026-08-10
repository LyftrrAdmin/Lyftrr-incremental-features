import { pgTable, uuid, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './users';
import { pushPlatformEnum } from './enums';

// A device token is unique platform-wide (Apple/Google never reissue the same
// token to two installs at once) — the unique index is what makes token
// registration an idempotent upsert-by-token rather than an ever-growing list
// of stale tokens across reinstalls/re-logins.
export const devicePushTokens = pgTable('device_push_tokens', {
  id:         uuid('id').primaryKey().defaultRandom(),
  user_id:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  platform:   pushPlatformEnum('platform').notNull(),
  token:      text('token').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tokenUnique: uniqueIndex('device_push_tokens_token_unique').on(table.token),
}));
