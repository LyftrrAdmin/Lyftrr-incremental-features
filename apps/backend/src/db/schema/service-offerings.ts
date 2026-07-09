import { pgTable, uuid, text, integer, boolean, timestamp, pgEnum, index, json } from 'drizzle-orm/pg-core';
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

// A Lifter can toggle `is_active` freely, but that only controls whether an already-approved
// offering is currently bookable — it does not grant Riser visibility on its own. A brand-new
// or edited offering starts 'pending' and stays invisible to Risers until admin-reviewed.
export const offeringApprovalStatusEnum = pgEnum('offering_approval_status', [
  'pending',
  'approved',
  'rejected',
]);

export const serviceOfferings = pgTable('service_offerings', {
  id:                uuid('id').primaryKey().defaultRandom(),
  lifter_id:         uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title:             text('title').notNull(),
  category:          serviceOfferingCategoryEnum('category').notNull(),
  duration_minutes:  integer('duration_minutes').notNull(),
  price_inr:         integer('price_inr').notNull(),
  description:       text('description').notNull(),
  delivery_format:   deliveryFormatEnum('delivery_format').notNull(),
  // "What you will be helping with" — free-form tags describing this offering,
  // optional and distinct from `category` (which is a fixed enum bucket).
  helping_with_tags: json('helping_with_tags').$type<string[]>().default([]),
  is_active:         boolean('is_active').notNull().default(true),
  approval_status:   offeringApprovalStatusEnum('approval_status').notNull().default('pending'),
  reviewed_by:       uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewed_at:       timestamp('reviewed_at'),
  rejection_reason:  text('rejection_reason'),
  created_at:        timestamp('created_at').notNull().defaultNow(),
  updated_at:        timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  lifterActiveIdx:  index('service_offerings_lifter_active_idx').on(table.lifter_id, table.is_active),
  approvalStatusIdx: index('service_offerings_approval_status_idx').on(table.approval_status),
}));
