import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type CelebrationType = 'milestone_confetti' | 'stage_celebration';

export interface GamificationEventResult {
  celebration_type: CelebrationType;
  badges_earned: string[];
}

export async function recordMilestoneOrStageEvent(
  eventType: 'milestone_complete' | 'stage_complete',
  entityId: string,
): Promise<GamificationEventResult | null> {
  try {
    const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/gamification/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: eventType, entity_id: entityId }),
    });
    if (!res.ok) return null;
    return (await res.json()) as GamificationEventResult;
  } catch {
    // Celebration/badge feedback is best-effort — a failure here must never
    // block the milestone completion the user just successfully saved.
    return null;
  }
}
