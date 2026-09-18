import { and, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionPayments, users, verificationStatus, auditLogs } from '../db/schema';

export interface PlatformMetrics {
  sessions_today:         number;
  dau:                    number;
  mau:                    number;
  active_lifters:         number;
  total_revenue_paise:    number;
  pending_verifications:  number;
}

// Exported: also used by sessions.service.ts's monthly-quota count (a session
// that never actually happened — CANCELLED/EXPIRED/NO_SHOW — shouldn't
// permanently consume a Riser's monthly booking allowance).
export const NON_TERMINAL_SESSION_STATUSES = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'PENDING_RESCHEDULE_CONFIRMATION', 'IN_PROGRESS', 'COMPLETED'] as const;

/**
 * Basic platform-health snapshot for the admin metrics dashboard — deliberately
 * simple counters (no analytics-platform event schema), sourced entirely from
 * existing data:
 * - dau/mau: distinct users with a `SIGN_IN` audit_logs row (written on every
 *   Clerk `session.created` webhook, see routes/webhooks/clerk.ts) in the last
 *   1/30 days — a rolling window, not calendar-day/month buckets.
 * - total_revenue_paise: gross transacted session value (what Risers paid),
 *   not the platform's own commission — matches the same "gross, not net
 *   payout" convention already used by the Lifter Dashboard's "Value Created"
 *   metric (sessions.service.ts's getLifterDashboardSummary).
 */
export async function getPlatformMetrics(): Promise<PlatformMetrics> {
  const db = getDb();

  const [
    sessionsTodayRow,
    dauRow,
    mauRow,
    activeLiftersRow,
    revenueRow,
    pendingVerificationsRow,
  ] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sessions)
      .where(and(
        inArray(sessions.status, NON_TERMINAL_SESSION_STATUSES),
        sql`${sessions.scheduled_at}::date = current_date`,
      )),
    db
      .select({ n: sql<number>`count(distinct ${auditLogs.actor_user_id})::int` })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'SIGN_IN'), gte(auditLogs.created_at, sql`now() - interval '1 day'`))),
    db
      .select({ n: sql<number>`count(distinct ${auditLogs.actor_user_id})::int` })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'SIGN_IN'), gte(auditLogs.created_at, sql`now() - interval '30 days'`))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .innerJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
      .where(and(inArray(users.user_type, ['lifter', 'both']), eq(verificationStatus.status, 'approved'))),
    db
      .select({ total: sql<string>`coalesce(sum(${sessionPayments.amount_paise}), 0)` })
      .from(sessionPayments)
      .where(ne(sessionPayments.status, 'refunded')),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(verificationStatus)
      .where(eq(verificationStatus.status, 'pending')),
  ]);

  return {
    sessions_today:        sessionsTodayRow[0]?.n ?? 0,
    dau:                   dauRow[0]?.n ?? 0,
    mau:                   mauRow[0]?.n ?? 0,
    active_lifters:        activeLiftersRow[0]?.n ?? 0,
    total_revenue_paise:   Number(revenueRow[0]?.total ?? 0),
    pending_verifications: pendingVerificationsRow[0]?.n ?? 0,
  };
}
