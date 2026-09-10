import { and, eq, inArray, ne, notInArray, or } from 'drizzle-orm';
import { getDb } from '../db';
import { lifterSkills, peerConnectRequests, profiles, sessions, users } from '../db/schema';
import { getResolvedLevelFromMeta } from './role-resolution.utils';
import { computeJourneyFit, scoreLifterWithinTier, type LifterMatchContext } from './lifter-match.utils';
import type { RoleResolutionMeta } from '../db/schema/profiles';

export type ScoredRiser = {
  riserId: string;
  score: number;
  coveredCount: number;
  neededCount: number;
};

// Unlike the Lifter-facing engine (which scores a bounded, already-narrowed
// candidate set via lifter_skills/lifter_match_index joins), Risers' needed
// skills live in profiles.skills — a JSON array column with no cheap SQL
// overlap filter — so candidates are scored in JS. This cap bounds the scan;
// revisit with a proper index/cache (mirroring lifter_match_index) if/when
// this needs to scale the way the Riser->Lifter direction already had to.
const CANDIDATE_SCAN_CAP = 500;

/** Risers this Lifter already has any non-cancelled session with, OR is
 * already connected to (an accepted peer_connect_requests row, either
 * direction) — excluded from recommendations so "Recommended" means new
 * discovery, not re-listing existing mentees/connections (that's what "My
 * Risers" / the connections list is for). Pending/declined requests are
 * NOT excluded here — those still surface in Recommended, just flagged via
 * getConnectionStatusMap() so the UI can show "Requested"/disabled instead
 * of silently re-offering "+ Connect" (that mismatch was the root cause of
 * the mobile/web "already_connected" 409 on re-click). */
async function getExcludedRiserIds(lifterId: string): Promise<string[]> {
  const db = getDb();
  const [sessionRows, connectedRows] = await Promise.all([
    db
      .selectDistinct({ riserId: sessions.riser_id })
      .from(sessions)
      .where(and(eq(sessions.lifter_id, lifterId), ne(sessions.status, 'CANCELLED'))),
    db
      .select({ requesterId: peerConnectRequests.requester_id, recipientId: peerConnectRequests.recipient_id })
      .from(peerConnectRequests)
      .where(
        and(
          eq(peerConnectRequests.status, 'accepted'),
          or(eq(peerConnectRequests.requester_id, lifterId), eq(peerConnectRequests.recipient_id, lifterId)),
        ),
      ),
  ]);
  const ids = new Set(sessionRows.map((r) => r.riserId));
  for (const row of connectedRows) {
    ids.add(row.requesterId === lifterId ? row.recipientId : row.requesterId);
  }
  return [...ids];
}

/**
 * Reverse of lifter-match.service.ts's Riser->Lifter scorer: mirrors it
 * exactly — computeJourneyFit/scoreLifterWithinTier are direction-agnostic
 * (the former already takes a "mentor's leg" + "mentee's current/target
 * context", the latter is plain numbers) — reused as-is, not reimplemented.
 * Only the coverage direction is new: this Lifter's own lifter_skills set
 * (fixed) vs. each candidate Riser's needed skills (from their own
 * profiles.skills, same slice-then-dedupe convention as the other direction).
 * ratingScore/reliabilityScore are always null here — those signals vet a
 * *Lifter's* credibility and have no Riser-side equivalent; scoreLifterWithinTier's
 * existing null-folding renormalizes weight onto skill+journey automatically.
 */
export async function recommendRisersForLifter(
  lifterId: string,
  limit = 4,
): Promise<ScoredRiser[]> {
  const db = getDb();

  const lifterSkillRows = await db
    .select({ skillKey: lifterSkills.skill_key })
    .from(lifterSkills)
    .where(eq(lifterSkills.lifter_id, lifterId));
  const lifterSkillSet = new Set(lifterSkillRows.map((r) => r.skillKey));
  if (lifterSkillSet.size === 0) return [];

  const [lifterProfileRow] = await db
    .select({ meta: profiles.role_resolution_meta })
    .from(profiles)
    .where(eq(profiles.user_id, lifterId))
    .limit(1);
  const lifterLeg = getResolvedLevelFromMeta(
    lifterProfileRow?.meta as RoleResolutionMeta | null,
    'current',
  );

  const excludeRiserIds = await getExcludedRiserIds(lifterId);
  const candidateFilter = and(
    inArray(users.user_type, ['riser', 'both']),
    ne(users.id, lifterId),
    excludeRiserIds.length > 0 ? notInArray(users.id, excludeRiserIds) : undefined,
  );

  const candidates = await db
    .select({
      riserId: users.id,
      meta: profiles.role_resolution_meta,
      skills: profiles.skills,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .where(candidateFilter)
    .limit(CANDIDATE_SCAN_CAP);

  const scored: ScoredRiser[] = [];
  for (const c of candidates) {
    const needed = [
      ...new Set(((c.skills as string[] | null) ?? []).slice(0, 5).filter(Boolean)),
    ];
    if (needed.length === 0) continue;
    const covered = needed.filter((k) => lifterSkillSet.has(k)).length;
    if (covered <= 0) continue;

    const meta = c.meta as RoleResolutionMeta | null;
    const riserCtx: LifterMatchContext = {
      riserCurrent: getResolvedLevelFromMeta(meta, 'current'),
      riserTarget: getResolvedLevelFromMeta(meta, 'target'),
      neededSkillKeys: needed,
    };
    const journeyFit = computeJourneyFit(lifterLeg, riserCtx);
    const score = scoreLifterWithinTier(covered, needed.length, journeyFit, null, null);

    scored.push({ riserId: c.riserId, score, coveredCount: covered, neededCount: needed.length });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

export type RiserConnectionStatus = 'none' | 'pending' | 'accepted' | 'declined';

export interface RecommendedRiserCard {
  riser_id: string;
  name: string;
  avatar_url: string | null;
  current_role: string | null;
  current_company: string | null;
  match_pct: number;
  bio: string;
  skills: string[];
  connections_count: number;
  connection_status: RiserConnectionStatus;
}

/** Batched accepted-connection count per user — same query shape as
 * listConnections() (peer-connect.service.ts), just aggregated for many
 * users at once instead of expanded into full connection views. */
async function getAcceptedConnectionCounts(userIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>(userIds.map((id) => [id, 0]));
  if (userIds.length === 0) return counts;

  const db = getDb();
  const rows = await db
    .select({ requester_id: peerConnectRequests.requester_id, recipient_id: peerConnectRequests.recipient_id })
    .from(peerConnectRequests)
    .where(
      and(
        eq(peerConnectRequests.status, 'accepted'),
        or(inArray(peerConnectRequests.requester_id, userIds), inArray(peerConnectRequests.recipient_id, userIds)),
      ),
    );

  for (const row of rows) {
    if (counts.has(row.requester_id)) counts.set(row.requester_id, counts.get(row.requester_id)! + 1);
    if (counts.has(row.recipient_id)) counts.set(row.recipient_id, counts.get(row.recipient_id)! + 1);
  }
  return counts;
}

/** This Lifter's existing peer_connect_requests status (if any) against each
 * candidate riser, in either direction — one batched query, not N+1. Accepted
 * pairs should already have been filtered out upstream by getExcludedRiserIds,
 * but are still mapped correctly here (rather than mislabelled 'pending') in
 * case of a race between that check and this one. Absence of a row = 'none'. */
async function getConnectionStatuses(
  lifterId: string,
  riserIds: string[],
): Promise<Map<string, RiserConnectionStatus>> {
  const statuses = new Map<string, RiserConnectionStatus>(riserIds.map((id) => [id, 'none']));
  if (riserIds.length === 0) return statuses;

  const db = getDb();
  const rows = await db
    .select({
      requesterId: peerConnectRequests.requester_id,
      recipientId: peerConnectRequests.recipient_id,
      status: peerConnectRequests.status,
    })
    .from(peerConnectRequests)
    .where(
      or(
        and(eq(peerConnectRequests.requester_id, lifterId), inArray(peerConnectRequests.recipient_id, riserIds)),
        and(eq(peerConnectRequests.recipient_id, lifterId), inArray(peerConnectRequests.requester_id, riserIds)),
      ),
    );

  for (const row of rows) {
    const riserId = row.requesterId === lifterId ? row.recipientId : row.requesterId;
    if (statuses.has(riserId)) statuses.set(riserId, row.status as RiserConnectionStatus);
  }
  return statuses;
}

/** Full "Recommended Risers" cards for the Lifter dashboard — scores
 * candidates via recommendRisersForLifter, then hydrates just the top N with
 * display fields. */
export async function getRecommendedRisersForLifter(
  lifterId: string,
  limit = 4,
): Promise<RecommendedRiserCard[]> {
  const scored = await recommendRisersForLifter(lifterId, limit);
  if (scored.length === 0) return [];

  const db = getDb();
  const riserIds = scored.map((s) => s.riserId);
  const rows = await db
    .select({
      riserId: users.id,
      name: users.name,
      avatarUrl: users.avatar_url,
      currentRole: profiles.current_role,
      currentCompany: profiles.current_company,
      careerAmbition: profiles.career_ambition,
      skills: profiles.skills,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .where(inArray(users.id, riserIds));

  const byId = new Map(rows.map((r) => [r.riserId, r]));
  const [connectionCounts, connectionStatuses] = await Promise.all([
    getAcceptedConnectionCounts(riserIds),
    getConnectionStatuses(lifterId, riserIds),
  ]);

  return scored
    .map((s) => {
      const row = byId.get(s.riserId);
      if (!row) return null;
      const bio =
        row.careerAmbition?.trim() ||
        [row.currentRole, row.currentCompany].filter(Boolean).join(' at ') ||
        '';
      return {
        riser_id: s.riserId,
        name: row.name,
        avatar_url: row.avatarUrl,
        current_role: row.currentRole,
        current_company: row.currentCompany,
        match_pct: s.score,
        bio,
        skills: ((row.skills as string[] | null) ?? []).slice(0, 5),
        connections_count: connectionCounts.get(s.riserId) ?? 0,
        connection_status: connectionStatuses.get(s.riserId) ?? 'none',
      };
    })
    .filter((c): c is RecommendedRiserCard => c !== null);
}
