import { pgTable, uuid, text, boolean, timestamp, unique } from 'drizzle-orm/pg-core';
import { users } from './users';

// No account number / IFSC / VPA here — that data lives exclusively in RazorPayX.
// razorpayx_fund_account_id is the RazorPayX FA ID stored as an opaque reference
// (same convention as lifter_payouts.razorpayx_fund_account_id).
//
// This table exists purely to give the UI what RazorPayX's own fund-account model
// can't: RazorPayX only has one boolean (active), so a deactivated account and a
// deleted one are otherwise indistinguishable, and there's no stable creation order
// or friendly bank name attached to a fund account. `is_deleted` is the local-only
// "gone forever" flag (RazorPayX has no real delete); `active` on RazorPayX's side
// remains the single source of truth for which account payouts actually go to —
// session-payment.ts's escrow release still reads that directly, not this table.
export const lifterFundAccounts = pgTable(
  'lifter_fund_accounts',
  {
    id:                        uuid('id').primaryKey().defaultRandom(),
    lifter_id:                 uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    razorpayx_fund_account_id: text('razorpayx_fund_account_id').notNull(),
    bank_name:                 text('bank_name'),
    is_deleted:                boolean('is_deleted').notNull().default(false),
    created_at:                timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('lifter_fund_accounts_razorpayx_fa_uq').on(t.razorpayx_fund_account_id),
  ],
);
