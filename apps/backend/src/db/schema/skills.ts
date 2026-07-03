import { pgTable, text, integer, boolean, jsonb, timestamp } from 'drizzle-orm/pg-core';

export const skills = pgTable('skills', {
  key:        text('key').primaryKey(),
  label:      text('label').notNull(),
  category:   text('category').notNull(),
  aliases:    jsonb('aliases').$type<string[]>().notNull().default([]),
  is_active:  boolean('is_active').notNull().default(true),
  // Curated/seeded skills are verified. Skills created from user free text during
  // onboarding are verified=false: valid on profiles, but excluded from the
  // search/recommendation catalog until an admin promotes them.
  verified:   boolean('verified').notNull().default(true),
  sort_order: integer('sort_order').notNull().default(0),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Single-row table tracking catalog version for Redis cache invalidation. */
export const skillsCatalogMeta = pgTable('skills_catalog_meta', {
  id:             integer('id').primaryKey().default(1),
  version:        integer('version').notNull().default(1),
  source:         text('source'),
  last_synced_at: timestamp('last_synced_at', { withTimezone: true }),
});
