import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessionStatusEnum } from './enums';

export const sessions = pgTable('sessions', {
  id:            uuid('id').primaryKey().defaultRandom(),
  riser_id:      uuid('riser_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  lifter_id:     uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  status:        sessionStatusEnum('status').notNull().default('PENDING'),
  topic:         text('topic').notNull(),
  scheduled_at:  timestamp('scheduled_at'),
  video_room_id: text('video_room_id'),
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
