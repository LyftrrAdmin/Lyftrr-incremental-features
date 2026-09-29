import { pgTable, uuid, text, integer, timestamp, pgEnum, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { users } from './users';
import { plans } from './plans';

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired', 'queued',
  // A still-active record whose remaining term was superseded by an immediate,
  // prorated tier upgrade (see supersedes_record_id on the new record).
  'superseded',
]);

// RevenueCat mobile IAP (Google Play Billing / Apple IAP) — the second
// billing rail alongside Razorpay (web). See
// _command-center/docs/mobile-subscription-billing-backend-plan.md for the
// full design. Deliberately NOT a parallel status vocabulary (option (b) in
// that doc, simplified further): RevenueCat rows reuse subscriptionStatusEnum
// above, mapped onto the closest existing Razorpay-flavored value in
// routes/webhooks/revenuecat.ts (e.g. RC's BILLING_ISSUE grace period ->
// 'halted', the same term Razorpay uses for its own retry state) — every
// existing status/period_end read path (my-plan-status, billing-history)
// keeps working unmodified for RevenueCat rows too, no parallel enum to keep
// in sync.
export const subscriptionProviderEnum = pgEnum('subscription_provider', ['razorpay', 'revenuecat']);
export const subscriptionStoreEnum = pgEnum('subscription_store', ['app_store', 'play_store']);
// RevenueCat's event.environment — production entitlement must never be
// granted from a sandbox/TestFlight purchase. Nullable: only ever set on
// provider = 'revenuecat' rows: Razorpay orders are always real.
export const subscriptionEnvironmentEnum = pgEnum('subscription_environment', ['production', 'sandbox']);

export const subscriptionRecords = pgTable('subscription_records', {
  id:                       uuid('id').primaryKey().defaultRandom(),
  user_id:                  uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  plan_slug:                text('plan_slug').notNull().references(() => plans.slug),
  razorpay_subscription_id: text('razorpay_subscription_id').unique(),
  provider:                 subscriptionProviderEnum('provider').notNull().default('razorpay'),
  // RevenueCat's own subscriber-scoped transaction/entitlement identifier —
  // not globally unique across subscribers the way a Razorpay subscription ID
  // is, but unique per row we write (one row per activation/renewal we sync).
  revenuecat_subscription_id: text('revenuecat_subscription_id').unique(),
  store:                    subscriptionStoreEnum('store'),
  environment:              subscriptionEnvironmentEnum('environment'),
  status:                   subscriptionStatusEnum('status').notNull().default('created'),
  promo_code:               text('promo_code'),
  discount_applied_inr:     integer('discount_applied_inr'),
  // Unused-time credit from an old plan applied toward this record's charge
  // when this record represents an immediate tier upgrade (distinct from
  // discount_applied_inr, which is promo/referral driven).
  proration_credit_inr:     integer('proration_credit_inr'),
  // Set when this record is an immediate tier upgrade that ended the
  // referenced record's remaining term early (see subscriptionStatusEnum's
  // 'superseded' value, which is written onto that referenced record).
  supersedes_record_id:     uuid('supersedes_record_id').references((): AnyPgColumn => subscriptionRecords.id),
  // Buyer's state at time of purchase — needed to compute GST correctly
  // (CGST+SGST if same state as Lyftrr's own registered GST state, IGST
  // otherwise) when this charge is invoiced in Zoho Books. Collected once at
  // checkout, not part of the user's profile. Null on rows created before
  // Zoho invoicing existed, or on RevenueCat rows (see zoho-books.ts's
  // header comment for why those don't carry a GST line at all).
  billing_state:            text('billing_state'),
  // Zoho Books invoice for this charge, written by
  // services/plan-order-invoicing.ts once the invoice really exists in Zoho
  // (never before). zoho_invoicing_at is a short lease taken before calling
  // Zoho so two deliveries of the same Razorpay event can't both create an
  // invoice; it's released if Zoho fails and re-takeable once stale. A settled
  // Razorpay one-time order with zoho_invoice_id still null is therefore a
  // findable gap, not a silent one.
  zoho_invoice_id:          text('zoho_invoice_id'),
  zoho_invoice_number:      text('zoho_invoice_number'),
  zoho_invoicing_at:        timestamp('zoho_invoicing_at'),
  guarantee_start_at:       timestamp('guarantee_start_at'),   // 30-day guarantee window
  current_period_start:     timestamp('current_period_start'),
  current_period_end:       timestamp('current_period_end'),
  cancelled_at:             timestamp('cancelled_at'),
  created_at:               timestamp('created_at').notNull().defaultNow(),
  updated_at:               timestamp('updated_at').notNull().defaultNow(),
});
