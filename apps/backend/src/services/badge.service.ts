import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { badges, gamificationEvents, profiles, sessionFeedback, sessions } from '../db/schema';
import { BADGE_DEFINITIONS, checkBadgeEligibility, type BadgeStats, type BadgeType } from '../lib/gamification/badges';

async function loadBadgeStats(userId: string): Promise<BadgeStats> {
  const db = getDb();
  const [sessionRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(sessions)
    .where(sql`${sessions.riser_id} = ${userId} AND ${sessions.status} = 'COMPLETED'`);

  const [milestoneRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(gamificationEvents)
    .where(sql`${gamificationEvents.user_id} = ${userId} AND ${gamificationEvents.event_type} = 'milestone_complete'`);

  const [reviewRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(sessionFeedback)
    .where(eq(sessionFeedback.author_id, userId));

  const [profile] = await db.select().from(profiles).where(eq(profiles.user_id, userId)).limit(1);

  const awarded = await db.select({ badge_type: badges.badge_type }).from(badges).where(eq(badges.user_id, userId));

  const profileComplete = Boolean(
    profile?.current_role && profile?.target_role && profile?.bio && (profile.skills as string[] | null)?.length,
  );

  return {
    sessionCount: sessionRow?.c ?? 0,
    milestoneCount: milestoneRow?.c ?? 0,
    profileComplete,
    reviewCount: reviewRow?.c ?? 0,
    // No referral-count signal is wired into this stats snapshot yet — the
    // referrals feature exists (see referral.service.ts) but isn't queried
    // here. This badge is unreachable until that's connected; not a bug in
    // this function, just an intentionally incomplete signal for now.
    referralCount: 0,
    alreadyAwarded: new Set(awarded.map((a) => a.badge_type as BadgeType)),
  };
}

/**
 * Checks every badge definition against the user's current stats and awards
 * any newly-eligible ones. `triggeredBy` (a gamification_events.entity_id) is
 * recorded on the awarded row when the badge was earned as a direct result of
 * this specific event — null for badges with no single triggering entity
 * (e.g. profile_complete).
 */
export async function checkAndAwardBadges(userId: string, triggeredBy: string | null = null): Promise<string[]> {
  const stats = await loadBadgeStats(userId);
  const awardedNow: string[] = [];
  const db = getDb();

  for (const def of BADGE_DEFINITIONS) {
    if (!checkBadgeEligibility(def.badgeType, stats)) continue;
    const rows = await db
      .insert(badges)
      .values({ user_id: userId, badge_type: def.badgeType, triggered_by: triggeredBy })
      .onConflictDoNothing()
      .returning({ id: badges.id });
    if (rows.length > 0) {
      awardedNow.push(def.badgeType);
      stats.alreadyAwarded.add(def.badgeType);
    }
  }
  return awardedNow;
}

export interface PublicBadge {
  badge_id: string;
  name: string;
  description: string;
  earned_at: string;
  triggered_by: string | null;
}

/** Public badges for a profile — earned only, no "not yet earned" list (this
 * is viewable by any authenticated user per the sprint-5 AC, not just the
 * owner, so showing what someone else hasn't earned yet doesn't apply here). */
export async function getUserBadges(userId: string): Promise<PublicBadge[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(badges)
    .where(eq(badges.user_id, userId))
    .orderBy(sql`${badges.awarded_at} desc`);

  const defByType = new Map(BADGE_DEFINITIONS.map((d) => [d.badgeType, d] as const));

  return rows.map((r) => {
    const def = defByType.get(r.badge_type as BadgeType);
    return {
      badge_id: r.badge_type,
      name: def?.displayName ?? r.badge_type,
      description: def?.description ?? '',
      earned_at: r.awarded_at.toISOString(),
      triggered_by: r.triggered_by,
    };
  });
}
