import { pgTable, uuid, time, date, timestamp, pgEnum, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { dayOfWeekEnum } from './onboarding';

// One-off calendar overrides on top of the recurring weekly windows.
// 'blackout' removes availability for a date (full-day when times are null,
// otherwise just the given window); 'extra' adds availability. Only 'blackout'
// is consumed today (P4-BE-04); 'extra' is reserved for a later iteration.
export const availabilityExceptionTypeEnum = pgEnum('availability_exception_type', [
  'blackout',
  'extra',
]);

// Recurring weekly availability a Lifter offers, in the Lifter's timezone
// (user_settings.timezone). The booking engine projects these forward and
// subtracts blackouts + booked sessions to produce open slots. Availability is
// lifter-wide and applies to every service offering.
export const availabilityWindows = pgTable('availability_windows', {
  id:          uuid('id').primaryKey().defaultRandom(),
  lifter_id:   uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day_of_week: dayOfWeekEnum('day_of_week').notNull(),
  start_time:  time('start_time').notNull(),
  end_time:    time('end_time').notNull(),
  created_at:  timestamp('created_at').notNull().defaultNow(),
  updated_at:  timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  lifterIdx: index('availability_windows_lifter_idx').on(table.lifter_id),
}));

export const availabilityExceptions = pgTable('availability_exceptions', {
  id:         uuid('id').primaryKey().defaultRandom(),
  lifter_id:  uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  date:       date('date').notNull(),
  type:       availabilityExceptionTypeEnum('type').notNull().default('blackout'),
  start_time: time('start_time'),   // null = full-day exception
  end_time:   time('end_time'),
  created_at: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  lifterDateIdx: index('availability_exceptions_lifter_date_idx').on(table.lifter_id, table.date),
}));
