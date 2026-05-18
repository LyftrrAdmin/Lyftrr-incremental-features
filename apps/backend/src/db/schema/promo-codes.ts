import { pgTable, uuid, text, integer, boolean, timestamp } from 'drizzle-orm/pg-core';

export const promoCodes = pgTable('promo_codes', {
  id:               uuid('id').primaryKey().defaultRandom(),
  code:             text('code').notNull().unique(),
  description:      text('description'),
  discount_pct:     integer('discount_pct'),      // e.g. 20 = 20% off
  discount_flat_inr: integer('discount_flat_inr'), // e.g. 100 = ₹100 off (takes precedence over pct)
  max_uses:         integer('max_uses'),           // null = unlimited
  use_count:        integer('use_count').notNull().default(0),
  valid_from:       timestamp('valid_from'),
  valid_until:      timestamp('valid_until'),
  is_active:        boolean('is_active').notNull().default(true),
  created_at:       timestamp('created_at').notNull().defaultNow(),
});
