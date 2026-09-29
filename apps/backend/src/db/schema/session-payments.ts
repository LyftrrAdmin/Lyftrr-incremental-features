import { pgTable, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sessions } from './sessions';
import {
  sessionPaymentStatusEnum,
  lifterPayoutStatusEnum,
  sessionDisputeStatusEnum,
} from './enums';

export const sessionPayments = pgTable('session_payments', {
  id:                    uuid('id').primaryKey().defaultRandom(),
  session_id:            uuid('session_id').notNull().unique().references(() => sessions.id, { onDelete: 'restrict' }),
  riser_id:              uuid('riser_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  lifter_id:             uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  razorpay_order_id:     text('razorpay_order_id').unique(),
  razorpay_payment_id:   text('razorpay_payment_id').unique(),
  amount_paise:          integer('amount_paise').notNull(),
  platform_fee_paise:    integer('platform_fee_paise').notNull(),
  lifter_payout_paise:   integer('lifter_payout_paise').notNull(),
  // GST(18%) backed out of platform_fee_paise (Lyftrr's own commission, not
  // the Riser's charge or the Lifter's payout — see releaseEscrow's comment).
  // Null until escrow actually releases: computed then, not at order-creation
  // time, so a refunded/cancelled booking (commission never earned) never
  // gets a GST figure recorded for money that was never actually kept.
  platform_fee_gst_paise: integer('platform_fee_gst_paise'),
  // Zoho Books tax invoice issued to the Riser for the full amount paid, written
  // by services/session-invoicing.ts once the invoice really exists in Zoho.
  // zoho_invoicing_at is a short lease taken before calling Zoho so two paths
  // that both fire handlePaymentCaptured (webhook + the browser verify call)
  // can't each create an invoice; released if Zoho fails, re-takeable once
  // stale. A paid session payment with zoho_invoice_id still null is a
  // findable gap. Same pattern as subscription_records.zoho_invoice_id.
  zoho_invoice_id:       text('zoho_invoice_id'),
  zoho_invoice_number:   text('zoho_invoice_number'),
  zoho_invoicing_at:     timestamp('zoho_invoicing_at', { withTimezone: true }),
  status:                sessionPaymentStatusEnum('status').notNull().default('created'),
  escrow_release_at:     timestamp('escrow_release_at', { withTimezone: true }),
  bullmq_job_id:         text('bullmq_job_id'),
  created_at:            timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:            timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// No FK to a local fund_accounts table — fund account data lives in RazorPayX.
// razorpayx_fund_account_id is the RazorPayX FA ID stored as an opaque
// reference. Nullable: a 'manual' payout (paid outside RazorPayX, e.g. a
// direct bank transfer while payouts are paused) genuinely has none.
export const lifterPayouts = pgTable('lifter_payouts', {
  id:                          uuid('id').primaryKey().defaultRandom(),
  user_id:                     uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  session_payment_id:          uuid('session_payment_id').notNull().unique().references(() => sessionPayments.id, { onDelete: 'restrict' }),
  razorpayx_fund_account_id:   text('razorpayx_fund_account_id'),
  razorpayx_payout_id:         text('razorpayx_payout_id').unique(),
  amount_paise:                integer('amount_paise').notNull(),
  mode:                        text('mode').notNull(),
  status:                      lifterPayoutStatusEnum('status').notNull().default('queued'),
  utr:                         text('utr'),
  failure_reason:              text('failure_reason'),
  created_at:                  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:                  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessionDisputes = pgTable('session_disputes', {
  id:                   uuid('id').primaryKey().defaultRandom(),
  session_payment_id:   uuid('session_payment_id').notNull().unique().references(() => sessionPayments.id, { onDelete: 'restrict' }),
  raised_by:            uuid('raised_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  reason:               text('reason').notNull(),
  description:          text('description'),
  // Private-bucket object key, same pattern as support_tickets.attachment_key —
  // never a bare URL, only reachable via a short-lived signed URL.
  evidence_key:         text('evidence_key'),
  status:               sessionDisputeStatusEnum('status').notNull().default('open'),
  admin_notes:          text('admin_notes'),
  resolved_by:          uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolved_at:          timestamp('resolved_at', { withTimezone: true }),
  created_at:           timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:           timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
