import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { skillSearchEvents, skills } from '../db/schema';

/** One row per skill key, logged whenever a Riser's relevance-sorted Connect
 * search has that key as a needed skill. See connect-lifters.service.ts's
 * call site for why: there's no structured skill-tag filter to count instead. */
export async function recordSkillSearchEvents(skillKeys: string[]): Promise<void> {
  if (skillKeys.length === 0) return;
  const db = getDb();
  await db.insert(skillSearchEvents).values(skillKeys.map((skill_key) => ({ skill_key })));
}

export interface SkillInDemand {
  skill_key: string;
  label: string;
  search_count: number;
}

const DEMAND_WINDOW_DAYS = 30;

/** Top N skills by search volume over the trailing window — platform-wide
 * demand, not scoped to any one Lifter. */
export async function getSkillsInDemand(limit = 4): Promise<SkillInDemand[]> {
  const db = getDb();
  const windowStart = new Date(Date.now() - DEMAND_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      skill_key: skillSearchEvents.skill_key,
      label: skills.label,
      search_count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(skillSearchEvents)
    .innerJoin(skills, eq(skills.key, skillSearchEvents.skill_key))
    .where(and(gte(skillSearchEvents.searched_at, windowStart)))
    .groupBy(skillSearchEvents.skill_key, skills.label)
    .orderBy(desc(sql`count(*)`))
    .limit(limit);

  return rows;
}
