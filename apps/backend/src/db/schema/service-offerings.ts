import { pgTable, uuid, text, integer, boolean, timestamp, pgEnum, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const serviceOfferingCategoryEnum = pgEnum('service_offering_category', [
  'resume_review',
  'mock_interview',
  'career_guidance',
  'skill_coaching',
  'networking',
  'portfolio_review',
  'salary_negotiation',
  'other',
]);

export const deliveryFormatEnum = pgEnum('delivery_format', [
  'video_call',
  'async_feedback',
  'chat',
]);

export const serviceOfferings = pgTable('service_offerings', {
  id:               uuid('id').primaryKey().defaultRandom(),
  lifter_id:        uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title:            text('title').notNull(),
  category:         serviceOfferingCategoryEnum('category').notNull(),
  duration_minutes: integer('duration_minutes').notNull(),
  price_inr:        integer('price_inr').notNull(),
  description:      text('description').notNull(),
  delivery_format:  deliveryFormatEnum('delivery_format').notNull(),
  is_active:        boolean('is_active').notNull().default(true),
  created_at:       timestamp('created_at').notNull().defaultNow(),
  updated_at:       timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  lifterActiveIdx: index('service_offerings_lifter_active_idx').on(table.lifter_id, table.is_active),
}));
