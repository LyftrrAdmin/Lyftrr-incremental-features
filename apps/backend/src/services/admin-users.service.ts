import { and, asc, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { getDb } from '../db';
import { users, profiles, auditLogs } from '../db/schema';
import { syncClerkAdminMetadata } from '../lib/clerk-admin-sync';
import { resolveEffectivePlan } from './subscription-reconciliation.service';

export class UserNotFoundError extends Error {
  constructor() { super('user_not_found'); }
}

export class CannotModerateSelfError extends Error {
  constructor() { super('cannot_moderate_self'); }
}

export class CannotSuspendAdminError extends Error {
  constructor() { super('cannot_suspend_admin'); }
}

export class UserAlreadySuspendedError extends Error {
  constructor() { super('already_suspended'); }
}

export class UserNotSuspendedError extends Error {
  constructor() { super('not_suspended'); }
}

export class CannotDemoteOwnerError extends Error {
  constructor() { super('cannot_demote_owner'); }
}

export interface AdminUserSearchParams {
  search?:        string;
  userType?:      'riser' | 'lifter' | 'both';
  accountStatus?: 'active' | 'suspended' | 'deleted';
  page:           number;
  limit:          number;
}

// snake_case on the wire, matching the rest of this API (e.g. routes/lifter.ts,
// routes/admin/lifters.ts) — not the camelCase you'd get from a naive passthrough.
export interface AdminUserSummary {
  id:                string;
  name:              string;
  email:             string;
  phone:             string | null;
  avatar_url:        string | null;
  user_type:         string;
  plan:              string;
  is_admin:          boolean;
  account_status:    string;
  suspended_at:      string | null;
  suspended_reason:  string | null;
  suspended_by:      string | null;
  sandbox_purchases_allowed: boolean;
  created_at:        string;
}

export interface AdminUserSearchResult {
  users:      AdminUserSummary[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

function toSummary(row: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  user_type: string;
  plan: string;
  is_admin: boolean;
  account_status: string;
  suspended_at: Date | null;
  suspended_reason: string | null;
  suspended_by: string | null;
  sandbox_purchases_allowed: boolean;
  created_at: Date;
}): AdminUserSummary {
  return {
    id:               row.id,
    name:             row.name,
    email:            row.email,
    phone:            row.phone,
    avatar_url:       row.avatar_url,
    user_type:        row.user_type,
    plan:             row.plan,
    is_admin:         row.is_admin,
    account_status:   row.account_status,
    suspended_at:     row.suspended_at?.toISOString() ?? null,
    suspended_reason: row.suspended_reason,
    suspended_by:     row.suspended_by,
    sandbox_purchases_allowed: row.sandbox_purchases_allowed,
    created_at:       row.created_at.toISOString(),
  };
}

/** Searches all platform accounts (Risers, Lifters, both) by name/email/phone. */
export async function searchAdminUsers(params: AdminUserSearchParams): Promise<AdminUserSearchResult> {
  const { search, userType, accountStatus, page, limit } = params;
  const db = getDb();
  const offset = (page - 1) * limit;

  const typeWhere:   SQL | undefined = userType ? eq(users.user_type, userType) : undefined;
  const statusWhere: SQL | undefined = accountStatus ? eq(users.account_status, accountStatus) : undefined;
  const searchWhere: SQL | undefined = search
    ? or(
        ilike(users.name, `%${search}%`),
        ilike(users.email, `%${search}%`),
        ilike(profiles.phone, `%${search}%`),
      )
    : undefined;

  const finalWhere = and(typeWhere, statusWhere, searchWhere);

  const [countResult, rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(users)
      .leftJoin(profiles, eq(profiles.user_id, users.id))
      .where(finalWhere),
    db
      .select({
        id:               users.id,
        name:             users.name,
        email:            users.email,
        phone:            profiles.phone,
        avatar_url:       users.avatar_url,
        user_type:        users.user_type,
        plan:             users.plan,
        is_admin:         users.is_admin,
        account_status:   users.account_status,
        suspended_at:     users.suspended_at,
        suspended_reason: users.suspended_reason,
        suspended_by:     users.suspended_by,
        sandbox_purchases_allowed: users.sandbox_purchases_allowed,
        created_at:       users.created_at,
      })
      .from(users)
      .leftJoin(profiles, eq(profiles.user_id, users.id))
      .where(finalWhere)
      .orderBy(desc(users.created_at))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.total ?? 0;

  return {
    users:      rows.map(toSummary),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

async function loadUserRow(userId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      id:               users.id,
      clerk_id:         users.clerk_id,
      name:             users.name,
      email:            users.email,
      phone:            profiles.phone,
      avatar_url:       users.avatar_url,
      user_type:        users.user_type,
      plan:             users.plan,
      is_admin:         users.is_admin,
      is_owner:         users.is_owner,
      account_status:   users.account_status,
      suspended_at:     users.suspended_at,
      suspended_reason: users.suspended_reason,
      suspended_by:     users.suspended_by,
        sandbox_purchases_allowed: users.sandbox_purchases_allowed,
      created_at:       users.created_at,
    })
    .from(users)
    .leftJoin(profiles, eq(profiles.user_id, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Suspends an account — a login/action gate only (enforced centrally in
 * authenticateTrajectoryRequest); it never cascades to existing sessions,
 * payments, or disputes, which are left untouched by design.
 */
export async function suspendUser(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<AdminUserSummary> {
  if (adminUserId === targetUserId) throw new CannotModerateSelfError();

  const db = getDb();
  const existing = await loadUserRow(targetUserId);
  if (!existing) throw new UserNotFoundError();
  // Staff accounts are moderated out-of-band (Clerk/DB directly), not through
  // this support-facing endpoint — prevents an ops admin from locking out
  // another admin (including accidentally, via a same-name search match).
  if (existing.is_admin) throw new CannotSuspendAdminError();
  if (existing.account_status === 'suspended') throw new UserAlreadySuspendedError();

  const suspendedAt = new Date();
  const [row] = await db
    .update(users)
    .set({
      account_status:   'suspended',
      suspended_at:     suspendedAt,
      suspended_reason: reason,
      suspended_by:     adminUserId,
      updated_at:       suspendedAt,
    })
    .where(eq(users.id, targetUserId))
    .returning();

  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action:        'USER_SUSPENDED',
    entity_type:   'users',
    entity_id:     targetUserId,
    metadata:      { reason },
  });

  return toSummary({ ...row, phone: existing.phone });
}

/** Restores a suspended account back to active. */
export async function restoreUser(adminUserId: string, targetUserId: string): Promise<AdminUserSummary> {
  const db = getDb();
  const existing = await loadUserRow(targetUserId);
  if (!existing) throw new UserNotFoundError();
  if (existing.account_status !== 'suspended') throw new UserNotSuspendedError();

  const [row] = await db
    .update(users)
    .set({
      account_status:   'active',
      suspended_at:     null,
      suspended_reason: null,
      suspended_by:     null,
      updated_at:       new Date(),
    })
    .where(eq(users.id, targetUserId))
    .returning();

  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action:        'USER_RESTORED',
    entity_type:   'users',
    entity_id:     targetUserId,
    metadata:      { previous_reason: existing.suspended_reason },
  });

  return toSummary({ ...row, phone: existing.phone });
}

/**
 * Allows (or stops allowing) App Store / Google Play sandbox (test) purchases
 * to grant real entitlement on this one account — the App Review demo
 * account, internal QA — without turning sandbox on for every user
 * (REVENUECAT_ALLOW_SANDBOX stays off in prod). The user's plan is recomputed
 * right away, so revoking removes any sandbox-granted tier immediately.
 * Idempotent: setting the current value again changes nothing and writes no
 * audit entry.
 */
export async function setSandboxPurchasesAllowed(
  adminUserId: string,
  targetUserId: string,
  allowed: boolean,
): Promise<AdminUserSummary> {
  if (adminUserId === targetUserId) throw new CannotModerateSelfError();

  const db = getDb();
  const existing = await loadUserRow(targetUserId);
  if (!existing) throw new UserNotFoundError();
  if (existing.sandbox_purchases_allowed === allowed) return toSummary(existing);

  await db
    .update(users)
    .set({ sandbox_purchases_allowed: allowed, updated_at: new Date() })
    .where(eq(users.id, targetUserId));

  const plan = await resolveEffectivePlan(targetUserId);
  const [row] = await db
    .update(users)
    .set({ plan, updated_at: new Date() })
    .where(eq(users.id, targetUserId))
    .returning();

  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action:        allowed ? 'USER_SANDBOX_PURCHASES_ALLOWED' : 'USER_SANDBOX_PURCHASES_REVOKED',
    entity_type:   'users',
    entity_id:     targetUserId,
    metadata:      { plan_before: existing.plan, plan_after: plan },
  });

  return toSummary({ ...row, phone: existing.phone });
}

export interface AdminSummary extends AdminUserSummary {
  is_owner: boolean;
}

function toAdminSummary(row: Parameters<typeof toSummary>[0] & { is_owner: boolean }): AdminSummary {
  return { ...toSummary(row), is_owner: row.is_owner };
}

/** Lists all current admins (owner first, then by name), optionally filtered by name/email. */
export async function listAdmins(params: { search?: string; page: number; limit: number }): Promise<{
  admins: AdminSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const { search, page, limit } = params;
  const db = getDb();
  const offset = (page - 1) * limit;

  const searchWhere: SQL | undefined = search
    ? or(ilike(users.name, `%${search}%`), ilike(users.email, `%${search}%`))
    : undefined;
  const finalWhere = and(eq(users.is_admin, true), searchWhere);

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(users).where(finalWhere),
    db
      .select({
        id:               users.id,
        name:             users.name,
        email:            users.email,
        phone:            profiles.phone,
        avatar_url:       users.avatar_url,
        user_type:        users.user_type,
        plan:             users.plan,
        is_admin:         users.is_admin,
        is_owner:         users.is_owner,
        account_status:   users.account_status,
        suspended_at:     users.suspended_at,
        suspended_reason: users.suspended_reason,
        suspended_by:     users.suspended_by,
        sandbox_purchases_allowed: users.sandbox_purchases_allowed,
        created_at:       users.created_at,
      })
      .from(users)
      .leftJoin(profiles, eq(profiles.user_id, users.id))
      .where(finalWhere)
      .orderBy(desc(users.is_owner), asc(users.name))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.total ?? 0;
  return {
    admins:     rows.map(toAdminSummary),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/** Grants admin access — owner-only (enforced by requireOwnerUser at the route). */
export async function promoteToAdmin(adminUserId: string, targetUserId: string): Promise<AdminSummary> {
  const db = getDb();
  const existing = await loadUserRow(targetUserId);
  if (!existing) throw new UserNotFoundError();

  const [row] = await db
    .update(users)
    .set({ is_admin: true, updated_at: new Date() })
    .where(eq(users.id, targetUserId))
    .returning();

  await syncClerkAdminMetadata(existing.clerk_id, true);
  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action:        'ADMIN_ACTION',
    entity_type:   'users',
    entity_id:     targetUserId,
    metadata:      { action: 'promote_to_admin' },
  });

  return toAdminSummary({ ...row, phone: existing.phone });
}

/** Revokes admin access — owner-only. The owner account itself can never be demoted. */
export async function demoteAdmin(adminUserId: string, targetUserId: string): Promise<AdminSummary> {
  const db = getDb();
  const existing = await loadUserRow(targetUserId);
  if (!existing) throw new UserNotFoundError();
  if (existing.is_owner) throw new CannotDemoteOwnerError();

  const [row] = await db
    .update(users)
    .set({ is_admin: false, updated_at: new Date() })
    .where(eq(users.id, targetUserId))
    .returning();

  await syncClerkAdminMetadata(existing.clerk_id, false);
  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action:        'ADMIN_ACTION',
    entity_type:   'users',
    entity_id:     targetUserId,
    metadata:      { action: 'demote_admin' },
  });

  return toAdminSummary({ ...row, phone: existing.phone });
}
