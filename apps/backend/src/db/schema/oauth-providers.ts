import { pgTable, uuid, varchar, boolean, timestamp, unique, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const oauthProviders = pgTable('oauth_providers', {
  id:          uuid('id').primaryKey().defaultRandom(),
  user_id:     uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider:    varchar('provider', { length: 20 }).notNull(),
  provider_id: varchar('provider_id', { length: 255 }).notNull(),
  email:       varchar('email', { length: 255 }),
  is_primary:  boolean('is_primary').notNull().default(false),
  linked_at:   timestamp('linked_at').notNull().defaultNow(),
}, (t) => [
  unique('uq_oauth_provider_key').on(t.provider, t.provider_id),
  index('idx_oauth_primary_user').on(t.user_id, t.is_primary),
]);
