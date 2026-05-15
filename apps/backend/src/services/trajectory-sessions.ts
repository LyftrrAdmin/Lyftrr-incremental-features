import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { careerTrajectories } from '../db/schema';

/**
 * Call when a session transitions to COMPLETED for the Riser (FR-045b).
 * No-op if the user has no trajectory row yet.
 */
export async function incrementTrajectorySessionsCount(
  riserUserId: string,
): Promise<void> {
  const db = getDb();
  await db
    .update(careerTrajectories)
    .set({
      sessions_count: sql`${careerTrajectories.sessions_count} + 1`,
      updated_at: new Date(),
    })
    .where(eq(careerTrajectories.user_id, riserUserId));
}
