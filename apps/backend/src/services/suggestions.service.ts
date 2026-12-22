import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '../db';
import { peerConnectRequests, profiles, users, type RoleResolutionMeta } from '../db/schema';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { listCompatiblePeers } from './peer-match.service';
import { recommendLiftersForSkills } from './lifter-match.service';
import { getResolvedLevelFromMeta } from './role-resolution.utils';
import { buildHeadline } from './feed-common';

export type ConnectStatus = 'none' | 'pending_sent' | 'pending_received' | 'connected';

export interface SuggestionPerson {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  match_score: number | null;
}
export interface RiserSuggestion extends SuggestionPerson {
  connect_status: ConnectStatus;
}

/** Declined requests are treated as "none" here, same as the Connect screen. */
async function connectStatuses(userId: string, otherIds: string[]): Promise<Map<string, ConnectStatus>> {
  const out = new Map<string, ConnectStatus>();
  if (otherIds.length === 0) return out;
  const rows = await getDb()
    .select()
    .from(peerConnectRequests)
    .where(
      or(
        and(eq(peerConnectRequests.requester_id, userId), inArray(peerConnectRequests.recipient_id, otherIds)),
        and(eq(peerConnectRequests.recipient_id, userId), inArray(peerConnectRequests.requester_id, otherIds)),
      ),
    );
  for (const r of rows) {
    const sent = r.requester_id === userId;
    const other = sent ? r.recipient_id : r.requester_id;
    if (r.status === 'accepted') out.set(other, 'connected');
    else if (r.status === 'pending' && out.get(other) !== 'connected') out.set(other, sent ? 'pending_sent' : 'pending_received');
  }
  return out;
}

/**
 * Right-hand column. Reuses the existing Connect code: Riser peers and their "% Match" come from
 * listCompatiblePeers (peer-match cache), Lifters and their "% Match" from the lifter-match scorer.
 * "+Connect" itself is the existing POST /api/peer-connect/requests - nothing new is created here.
 */
export async function getSuggestions(ctx: TrajectoryAuthContext, limit: number) {
  const isRiser = ctx.userType === 'riser' || ctx.userType === 'both';
  const db = getDb();

  let risers: RiserSuggestion[] = [];
  if (isRiser) {
    const { peers } = await listCompatiblePeers(ctx.userId, { page: 1, limit: limit * 3 });
    const status = await connectStatuses(ctx.userId, peers.map((p) => p.peer_id));
    risers = peers
      .map((p) => ({
        id: p.peer_id,
        name: p.name,
        avatar_url: p.avatar_url,
        headline: buildHeadline(p.current_role, p.current_company),
        match_score: p.match_score,
        connect_status: status.get(p.peer_id) ?? ('none' as ConnectStatus),
      }))
      .filter((p) => p.connect_status !== 'connected')
      .slice(0, limit);
  }

  let lifters: SuggestionPerson[] = [];
  if (isRiser) {
    const [profile] = await db
      .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
      .from(profiles)
      .where(eq(profiles.user_id, ctx.userId))
      .limit(1);
    const needed = ((profile?.skills as string[] | null) ?? []).slice(0, 5);
    if (profile && needed.length > 0) {
      const meta = profile.meta as RoleResolutionMeta | null;
      const ranked = await recommendLiftersForSkills(
        { riserCurrent: getResolvedLevelFromMeta(meta, 'current'), riserTarget: getResolvedLevelFromMeta(meta, 'target'), neededSkillKeys: needed },
        ctx.userId,
        limit,
      );
      const top = ranked.slice(0, limit);
      const rows = top.length
        ? await db
            .select({ id: users.id, name: users.name, avatar_url: users.avatar_url, role: profiles.current_role, company: profiles.current_company })
            .from(users)
            .leftJoin(profiles, eq(profiles.user_id, users.id))
            .where(inArray(users.id, top.map((t) => t.lifterId)))
        : [];
      const byId = new Map(rows.map((r) => [r.id, r]));
      lifters = top.flatMap((t) => {
        const r = byId.get(t.lifterId);
        return r ? [{ id: r.id, name: r.name, avatar_url: r.avatar_url, headline: buildHeadline(r.role, r.company), match_score: t.score }] : [];
      });
    }
  }

  return { risers, lifters };
}
