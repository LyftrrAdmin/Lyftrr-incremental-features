import { pgTable, uuid, text, timestamp, boolean, AnyPgColumn } from 'drizzle-orm/pg-core';
import { userTypeEnum, accountStatusEnum } from './enums';

export const users = pgTable('users', {
  id:              uuid('id').primaryKey().defaultRandom(),
  clerk_id:        text('clerk_id').notNull().unique(),
  email:           text('email').notNull().unique(),
  name:            text('name').notNull(),
  avatar_url:      text('avatar_url'),
  user_type:       userTypeEnum('user_type').notNull(),
  plan:            text('plan').notNull().default('discover'),  // FK to plans.slug — set at onboarding complete
  is_admin:        boolean('is_admin').notNull().default(false),
  // Protected root-admin account, bootstrapped from OWNER_EMAIL/OWNER_DEFAULT_PASSWORD
  // on deploy (db/bootstrap/ensure-owner-account.ts). Implies is_admin. Never
  // deletable (webhooks/clerk.ts's user.deleted guard) or demotable (routes/admin/admins.ts).
  is_owner:        boolean('is_owner').notNull().default(false),
  org_id:          uuid('org_id'),
  enterprise_tier: text('enterprise_tier'),
  // Generated at signup (webhooks/clerk.ts) and backfilled for pre-existing users
  // via db/scripts/backfill-referral-codes.ts — every user always has one.
  referral_code:   text('referral_code').unique(),
  // Admin moderation (POST /api/admin/users/:id/suspend|restore). Suspension is a
  // login/action gate only (enforced centrally in authenticateTrajectoryRequest) —
  // it never cascades to existing sessions, payments, or disputes.
  account_status:  accountStatusEnum('account_status').notNull().default('active'),
  suspended_at:    timestamp('suspended_at'),
  suspended_reason: text('suspended_reason'),
  suspended_by:    uuid('suspended_by').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
  // Self-serve deletion (account-deletion.service.ts). Soft delete only — see
  // accountStatusEnum's comment for why a physical row delete isn't viable here.
  deleted_at:      timestamp('deleted_at'),
  deletion_reason: text('deletion_reason'),
  // App Store / Google Play sandbox (test) purchases grant real entitlement
  // only for accounts an admin has explicitly flagged here (App Review demo
  // account, internal QA), unless REVENUECAT_ALLOW_SANDBOX is on for the whole
  // environment (dev/staging). Set via POST /api/admin/users/:id/sandbox-purchases;
  // read by subscription-reconciliation.service.ts's single entitlement rule.
  sandbox_purchases_allowed: boolean('sandbox_purchases_allowed').notNull().default(false),
  created_at:      timestamp('created_at').notNull().defaultNow(),
  updated_at:      timestamp('updated_at').notNull().defaultNow(),
});
