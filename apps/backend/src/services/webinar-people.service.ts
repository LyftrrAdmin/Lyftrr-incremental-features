import { and, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { getDb } from '../db';
import {
  peerConnectRequests, profiles, users, verificationStatus, webinars, webinarRegistrations, type RoleResolutionMeta,
} from '../db/schema';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { listCompatiblePeers } from './peer-match.service';
import { scorePeerMatch } from './peer-match.utils';
import { getResolvedLevelFromMeta } from './role-resolution.utils';

/** Webinars that started this recently still count: people meet, then connect afterwards. */
const LOOKBACK_MS = 30 * 24 * 3600_000;
const MAX_WEBINARS = 200;
const MAX_WEBINAR_PEOPLE = 500;
const MAX_JOURNEY_PEERS = 100;

export type PersonConnectStatus = 'none' | 'pending_sent' | 'pending_received';

export interface WebinarRelation {
  kind: 'registered_for_yours' | 'your_host' | 'co_attendee' | 'upcoming_host';
  webinar_title: string;
  webinar_slug: string | null;
}

export interface NetworkPerson {
  id: string;
  name: string;
  avatar_url: string | null;
  current_role: string | null;
  current_company: string | null;
  industry: string | null;
  years_experience: string | null;
  bio: string | null;
  skills: string[];
  /** Skills the viewer also has. */
  shared_skills: string[];
  same_industry: boolean;
  /** Set only when this person's target role equals the viewer's own. */
  shared_target_role: string | null;
  connections_count: number;
  /** 0-100, the same scorer Connect uses for "% Match". */
  match_score: number;
  connect_status: PersonConnectStatus;
  /** Connect requests can only be sent to Risers (see peer-connect.service). */
  can_connect: boolean;
  /** True when the viewer can open this person's full Lifter profile page. */
  has_lifter_profile: boolean;
  /** Why they appear in the webinar list; null in the journey list. */
  webinar: WebinarRelation | null;
}

export interface WebinarPeopleResult {
  webinar_people: NetworkPerson[];
  journey_people: NetworkPerson[];
}

const RELATION_RANK: Record<WebinarRelation['kind'], number> = {
  registered_for_yours: 0,
  your_host: 1,
  co_attendee: 2,
  upcoming_host: 3,
};

/**
 * People tied to the viewer through webinars: registrants of webinars the viewer hosts, hosts and
 * fellow registrants of webinars the viewer registered for, and hosts of other upcoming webinars.
 * Guests (no account) are never included. Returns one relation per person, the closest one.
 */
async function webinarRelations(userId: string): Promise<Map<string, WebinarRelation>> {
  const db = getDb();
  const now = Date.now();
  const list = await db
    .select({
      id: webinars.id,
      host_id: webinars.host_id,
      title: webinars.title,
      slug: webinars.slug,
      starts_at: webinars.starts_at,
      duration_minutes: webinars.duration_minutes,
    })
    .from(webinars)
    .where(and(eq(webinars.status, 'published'), isNull(webinars.hidden_at), gte(webinars.starts_at, new Date(now - LOOKBACK_MS))))
    .orderBy(desc(webinars.starts_at))
    .limit(MAX_WEBINARS);

  const out = new Map<string, WebinarRelation>();
  if (list.length === 0) return out;

  const ids = list.map((w) => w.id);
  const mine = await db
    .select({ webinar_id: webinarRegistrations.webinar_id })
    .from(webinarRegistrations)
    .where(and(eq(webinarRegistrations.user_id, userId), eq(webinarRegistrations.status, 'registered'), inArray(webinarRegistrations.webinar_id, ids)));
  const registeredIds = new Set(mine.map((r) => r.webinar_id));
  const byId = new Map(list.map((w) => [w.id, w]));

  const add = (personId: string, kind: WebinarRelation['kind'], w: (typeof list)[number]) => {
    if (personId === userId) return;
    const prev = out.get(personId);
    if (prev && RELATION_RANK[prev.kind] <= RELATION_RANK[kind]) return;
    out.set(personId, { kind, webinar_title: w.title, webinar_slug: w.slug });
  };

  for (const w of list) {
    if (registeredIds.has(w.id)) add(w.host_id, 'your_host', w);
    else if (w.starts_at.getTime() + w.duration_minutes * 60_000 > now) add(w.host_id, 'upcoming_host', w);
  }

  const joinedIds = list.filter((w) => w.host_id === userId || registeredIds.has(w.id)).map((w) => w.id);
  if (joinedIds.length > 0) {
    const attendees = await db
      .select({ user_id: webinarRegistrations.user_id, webinar_id: webinarRegistrations.webinar_id })
      .from(webinarRegistrations)
      .where(and(eq(webinarRegistrations.status, 'registered'), inArray(webinarRegistrations.webinar_id, joinedIds)));
    for (const a of attendees) {
      if (!a.user_id) continue;
      const w = byId.get(a.webinar_id)!;
      add(a.user_id, w.host_id === userId ? 'registered_for_yours' : 'co_attendee', w);
    }
  }

  return out;
}

/** The viewer's connect history: who to leave out, and who has a request pending. */
async function connectHistory(userId: string): Promise<{ hidden: Set<string>; pending: Map<string, PersonConnectStatus> }> {
  const rows = await getDb()
    .select()
    .from(peerConnectRequests)
    .where(or(eq(peerConnectRequests.requester_id, userId), eq(peerConnectRequests.recipient_id, userId)));
  const hidden = new Set<string>();
  const pending = new Map<string, PersonConnectStatus>();
  for (const r of rows) {
    const sent = r.requester_id === userId;
    const other = sent ? r.recipient_id : r.requester_id;
    // Already connected needs no suggestion; a declined pair cannot send again.
    if (r.status !== 'pending') hidden.add(other);
    else pending.set(other, sent ? 'pending_sent' : 'pending_received');
  }
  return { hidden, pending };
}

async function connectionCounts(ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>(ids.map((id) => [id, 0]));
  if (ids.length === 0) return counts;
  const rows = await getDb()
    .select({ a: peerConnectRequests.requester_id, b: peerConnectRequests.recipient_id })
    .from(peerConnectRequests)
    .where(and(eq(peerConnectRequests.status, 'accepted'), or(inArray(peerConnectRequests.requester_id, ids), inArray(peerConnectRequests.recipient_id, ids))));
  for (const r of rows) {
    for (const id of [r.a, r.b]) {
      const n = counts.get(id);
      if (n !== undefined) counts.set(id, n + 1);
    }
  }
  return counts;
}

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a?.trim()) && a!.trim().toLowerCase() === b?.trim().toLowerCase();

async function loadPeople(
  viewer: TrajectoryAuthContext,
  ids: string[],
  pending: Map<string, PersonConnectStatus>,
): Promise<Map<string, NetworkPerson>> {
  const out = new Map<string, NetworkPerson>();
  if (ids.length === 0) return out;
  const db = getDb();
  const viewerIsRiser = viewer.userType === 'riser' || viewer.userType === 'both';

  const [me] = await db
    .select({ skills: profiles.skills, industry: profiles.industry, target_role: profiles.target_role, meta: profiles.role_resolution_meta })
    .from(profiles)
    .where(eq(profiles.user_id, viewer.userId))
    .limit(1);
  const mySkills = (me?.skills as string[] | null) ?? [];
  const mySkillSet = new Set(mySkills);
  const myStage = getResolvedLevelFromMeta((me?.meta as RoleResolutionMeta | null) ?? null, 'current');

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      avatar_url: users.avatar_url,
      user_type: users.user_type,
      current_role: profiles.current_role,
      current_company: profiles.current_company,
      industry: profiles.industry,
      years_experience: profiles.years_experience,
      bio: profiles.bio,
      skills: profiles.skills,
      target_role: profiles.target_role,
      meta: profiles.role_resolution_meta,
    })
    .from(users)
    .leftJoin(profiles, eq(profiles.user_id, users.id))
    // Suspended and deleted accounts are never suggested.
    .where(and(inArray(users.id, ids), eq(users.account_status, 'active')));

  const counts = await connectionCounts(ids);
  const approved = await db
    .select({ user_id: verificationStatus.user_id })
    .from(verificationStatus)
    .where(and(inArray(verificationStatus.user_id, ids), eq(verificationStatus.status, 'approved')));
  const approvedIds = new Set(approved.map((a) => a.user_id));

  for (const r of rows) {
    const skills = (r.skills as string[] | null) ?? [];
    const isRiser = r.user_type === 'riser' || r.user_type === 'both';
    const isLifter = r.user_type === 'lifter' || r.user_type === 'both';
    out.set(r.id, {
      id: r.id,
      name: r.name,
      avatar_url: r.avatar_url,
      current_role: r.current_role?.trim() || null,
      current_company: r.current_company?.trim() || null,
      industry: r.industry,
      years_experience: r.years_experience,
      bio: r.bio?.trim() || null,
      skills,
      shared_skills: skills.filter((s) => mySkillSet.has(s)),
      same_industry: sameText(me?.industry, r.industry),
      shared_target_role: sameText(me?.target_role, r.target_role) ? r.target_role!.trim() : null,
      connections_count: counts.get(r.id) ?? 0,
      match_score: scorePeerMatch({
        skillsA: mySkills,
        skillsB: skills,
        stageA: myStage,
        stageB: getResolvedLevelFromMeta(r.meta as RoleResolutionMeta | null, 'current'),
        industryA: me?.industry ?? null,
        industryB: r.industry,
      }),
      connect_status: pending.get(r.id) ?? 'none',
      can_connect: isRiser,
      // The Lifter profile page is Riser-only (GET /api/connect/lifters/:id).
      has_lifter_profile: viewerIsRiser && isLifter && approvedIds.has(r.id),
      webinar: null,
    });
  }
  return out;
}

/**
 * The "people to connect with" column on the Webinars page: people met through webinars, then people
 * on a similar career journey. Nobody appears in both lists.
 */
export async function getWebinarPeople(ctx: TrajectoryAuthContext, limit: number): Promise<WebinarPeopleResult> {
  const [relations, history] = await Promise.all([webinarRelations(ctx.userId), connectHistory(ctx.userId)]);

  const related = [...relations]
    .filter(([id]) => !history.hidden.has(id))
    .sort((a, b) => RELATION_RANK[a[1].kind] - RELATION_RANK[b[1].kind])
    .slice(0, MAX_WEBINAR_PEOPLE);

  let journeyIds: string[] = [];
  if (ctx.userType === 'riser' || ctx.userType === 'both') {
    const { peers } = await listCompatiblePeers(ctx.userId, { page: 1, limit: MAX_JOURNEY_PEERS });
    // A suggestion with no occupation tells the viewer nothing, so it is left out.
    journeyIds = peers.filter((p) => p.current_role?.trim() && !history.hidden.has(p.peer_id)).map((p) => p.peer_id);
  }

  const people = await loadPeople(ctx, [...new Set([...related.map(([id]) => id), ...journeyIds])], history.pending);

  const webinarPeople = related
    .flatMap(([id, webinar]) => {
      const p = people.get(id);
      return p ? [{ ...p, webinar }] : [];
    })
    .sort((a, b) => RELATION_RANK[a.webinar.kind] - RELATION_RANK[b.webinar.kind] || b.match_score - a.match_score)
    .slice(0, limit);

  const shown = new Set(webinarPeople.map((p) => p.id));
  const journeyPeople = journeyIds
    .flatMap((id) => {
      const p = people.get(id);
      return p && !shown.has(id) ? [p] : [];
    })
    .sort((a, b) => b.match_score - a.match_score)
    .slice(0, limit);

  return { webinar_people: webinarPeople, journey_people: journeyPeople };
}
