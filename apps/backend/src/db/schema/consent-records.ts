import { pgTable, uuid, boolean, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { consentPurposeEnum } from './enums';

export const consentRecords = pgTable('consent_records', {
  id:                     uuid('id').primaryKey().defaultRandom(),
  user_id:                uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose:                consentPurposeEnum('purpose').notNull(),
  consent_given:          boolean('consent_given').notNull(),
  privacy_notice_version: text('privacy_notice_version').notNull(),
  timestamp:              timestamp('timestamp').notNull().defaultNow(),
  withdrawn_at:           timestamp('withdrawn_at'),
});
