import { Worker } from 'bullmq';
import { and, eq, isNotNull } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, serviceOfferings, sessionReliabilityEvents } from '../db/schema';
import { computeJoinWindow, DEFAULT_DURATION_MINUTES } from '../services/video.service';
import { refreshReputationScore } from '../services/reputation.service';
import { getRedisConnection } from './redis-connection';

export interface SweepResult {
  scanned: number;
  noShow: number;
  expired: number;
}

/**
 * Finds SCHEDULED sessions whose join window has closed and settles them:
 * - exactly one side joined -> NO_SHOW, a reliability event against whoever
 *   never joined.
 * - neither side joined -> EXPIRED, no attributable event (could be a stale/
 *   abandoned booking, not necessarily either party's fault).
 * - both joined -> shouldn't happen (the peer_joined webhook would already
 *   have moved this to IN_PROGRESS); skipped defensively, not touched here.
 * Idempotent — only ever matches sessions still in SCHEDULED, so a session
 * this sweep already settled can never be processed twice.
 */
export async function runSessionReliabilitySweep(now = new Date()): Promise<SweepResult> {
  const db = getDb();

  const rows = await db
    .select({ session: sessions, durationMinutes: serviceOfferings.duration_minutes })
    .from(sessions)
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .where(and(eq(sessions.status, 'SCHEDULED'), isNotNull(sessions.scheduled_at)));

  let noShow = 0;
  let expired = 0;

  for (const row of rows) {
    const session = row.session;
    const { canJoinUntil } = computeJoinWindow(
      session.scheduled_at!,
      row.durationMinutes ?? DEFAULT_DURATION_MINUTES,
    );
    if (now.getTime() <= canJoinUntil.getTime()) continue; // window still open

    const riserJoined = session.riser_joined_at !== null;
    const lifterJoined = session.lifter_joined_at !== null;
    if (riserJoined && lifterJoined) continue; // shouldn't happen; skip defensively

    if (!riserJoined && !lifterJoined) {
      const [updated] = await db
        .update(sessions)
        .set({ status: 'EXPIRED' })
        .where(and(eq(sessions.id, session.id), eq(sessions.status, 'SCHEDULED')))
        .returning({ id: sessions.id });
      if (updated) expired++;
      continue;
    }

    // Exactly one side joined — the other is the no-show.
    const [updated] = await db
      .update(sessions)
      .set({ status: 'NO_SHOW' })
      .where(and(eq(sessions.id, session.id), eq(sessions.status, 'SCHEDULED')))
      .returning({ id: sessions.id });
    if (!updated) continue;

    const noShowUserId = riserJoined ? session.lifter_id : session.riser_id;
    const noShowRole = riserJoined ? 'lifter' : 'riser';
    await db.insert(sessionReliabilityEvents).values({
      session_id: session.id,
      user_id: noShowUserId,
      role: noShowRole,
      event_type: 'no_show',
    });
    await refreshReputationScore(noShowUserId, noShowRole).catch((err) => {
      console.error('[session-reliability-worker] failed to refresh reputation score after no-show', err);
    });
    noShow++;
  }

  return { scanned: rows.length, noShow, expired };
}

export function startSessionReliabilityWorker(): Worker {
  const worker = new Worker(
    'session_reliability_sweep',
    async () => {
      const result = await runSessionReliabilitySweep();
      console.log('[session-reliability-worker] swept', result);
    },
    { connection: getRedisConnection(), concurrency: 1 },
  );

  worker.on('failed', (job, err) => {
    console.error('[session-reliability-worker] job failed', { jobId: job?.id, err: err.message });
  });

  return worker;
}
