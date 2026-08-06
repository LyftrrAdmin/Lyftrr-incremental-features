import { getDb } from '../db';
import { gamificationEvents } from '../db/schema';
import { checkAndAwardBadges } from './badge.service';

export type GamificationEventType = 'milestone_complete' | 'stage_complete';
export type CelebrationType = 'milestone_confetti' | 'stage_celebration';

const CELEBRATION_BY_EVENT: Record<GamificationEventType, CelebrationType> = {
  milestone_complete: 'milestone_confetti',
  stage_complete: 'stage_celebration',
};

export interface RecordGamificationEventResult {
  celebrationType: CelebrationType;
  badgesEarned: string[];
}

/**
 * Records a milestone/stage completion event and checks for newly-earned
 * badges in the same call — the caller (POST /gamification/event) needs both
 * in one response, so this isn't queued async like a background job.
 * Idempotent: a duplicate event_type for the same entity_id is a no-op (no
 * second row, no re-check) — the unique constraint on
 * (user_id, entity_id, event_type) makes the insert itself the dedup guard.
 */
export async function recordGamificationEvent(
  userId: string,
  eventType: GamificationEventType,
  entityId: string,
): Promise<RecordGamificationEventResult> {
  const db = getDb();
  const inserted = await db
    .insert(gamificationEvents)
    .values({ user_id: userId, entity_id: entityId, event_type: eventType })
    .onConflictDoNothing()
    .returning({ id: gamificationEvents.id });

  const celebrationType = CELEBRATION_BY_EVENT[eventType];
  const badgesEarned = inserted.length > 0 ? await checkAndAwardBadges(userId, entityId) : [];

  return { celebrationType, badgesEarned };
}
