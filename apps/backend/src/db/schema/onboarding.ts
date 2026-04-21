import { pgTable, uuid, text, integer, json, timestamp, pgEnum } from 'drizzle-orm/pg-core';
import { users } from './users';

export const sessionStyleEnum = pgEnum('session_style', [
  'structured',
  'conversational',
  'hands_on',
]);

export const frequencyPreferenceEnum = pgEnum('frequency_preference', [
  'once_a_week',
  'twice_a_week',
  'once_a_fortnight',
  'once_a_month',
]);

export const dayOfWeekEnum = pgEnum('day_of_week', [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

export type DayOfWeek = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const learningPreferences = pgTable('learning_preferences', {
  user_id:              uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  session_style:        sessionStyleEnum('session_style').notNull(),
  frequency_preference: frequencyPreferenceEnum('frequency_preference').notNull(),
  created_at:           timestamp('created_at').notNull().defaultNow(),
  updated_at:           timestamp('updated_at').notNull().defaultNow(),
});

export const availabilityPreferences = pgTable('availability_preferences', {
  user_id:               uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  days_of_week:          json('days_of_week').$type<DayOfWeek[]>().notNull().default([]),
  timezone:              text('timezone').notNull(),
  max_sessions_per_week: integer('max_sessions_per_week').notNull(),
  created_at:            timestamp('created_at').notNull().defaultNow(),
  updated_at:            timestamp('updated_at').notNull().defaultNow(),
});
