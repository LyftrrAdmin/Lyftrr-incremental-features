import { pgTable, uuid, real, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { verificationStatusEnum } from './enums';

export const verificationStatus = pgTable('verification_status', {
  user_id:     uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  status:      verificationStatusEnum('status').notNull().default('pending'),
  score:       real('score'),
  feedback:    text('feedback'),
  reviewed_by: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewed_at: timestamp('reviewed_at'),
});
