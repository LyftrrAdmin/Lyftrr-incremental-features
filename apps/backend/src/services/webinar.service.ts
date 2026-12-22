import { randomBytes } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { config } from '../config';
import { users, profiles, verificationStatus, webinars, webinarTags, webinarRegistrations } from '../db/schema';
import { slugWithSuffix } from '../lib/feed-text';
import { buildIcs } from '../lib/ics';
import {
  FeedError, badRequest, conflict, decodeCursor, encodeCursor, forbidden, notFound,
} from './feed-common';
import { assertContentAllowed } from './feed-guard';
import { mapTagsToSkills, writeAudit } from './post.service';
import { notifyUser } from './feed-notify';
import type { CreateWebinarInput, UpdateWebinarInput } from '../contracts/webinars';

type WebinarRow = typeof webinars.$inferSelect;
type Phase = 'draft' | 'cancelled' | 'upcoming' | 'live' | 'ended';

const MIN_LEAD_MS = 15 * 60_000;
/** Registered people can still open the link this long after the scheduled end (sessions overrun). */
const JOIN_GRACE_MS = 30 * 60_000;

// ── helpers ───────────────────────────────────────────────────────────────

const endsAt = (w: Pick<WebinarRow, 'starts_at' | 'duration_minutes'>) => new Date(w.starts_at.getTime() + w.duration_minutes * 60_000);

export function phaseOf(w: Pick<WebinarRow, 'status' | 'starts_at' | 'duration_minutes'>, now = new Date()): Phase {
  if (w.status === 'draft') return 'draft';
  if (w.status === 'cancelled') return 'cancelled';
  if (now < w.starts_at) return 'upcoming';
  return now <= endsAt(w) ? 'live' : 'ended';
}

function joinWindow(w: Pick<WebinarRow, 'starts_at' | 'duration_minutes'>) {
  return {
    opens: new Date(w.starts_at.getTime() - config.WEBINAR_JOIN_EARLY_MINUTES * 60_000),
    closes: new Date(endsAt(w).getTime() + JOIN_GRACE_MS),
  };
}

function whenLabel(d: Date): string {
  return `${d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })} IST`;
}

async function isAdminUser(userId: string): Promise<boolean> {
  const [u] = await getDb().select({ a: users.is_admin }).from(users).where(eq(users.id, userId)).limit(1);
  return Boolean(u?.a);
}

/** Who may host: admins always; otherwise approved Lifters (or anyone when WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY=false). */
export async function hostPermission(userId: string, userType: string): Promise<{ can_host: boolean; reason: string | null }> {
  if (await isAdminUser(userId)) return { can_host: true, reason: null };
  if (!config.WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY) return { can_host: true, reason: null };
  if (userType !== 'lifter' && userType !== 'both') return { can_host: false, reason: 'hosting_lifters_only' };
  const [v] = await getDb().select({ status: verificationStatus.status }).from(verificationStatus).where(eq(verificationStatus.user_id, userId)).limit(1);
  return v?.status === 'approved' ? { can_host: true, reason: null } : { can_host: false, reason: 'hosting_lifters_only' };
}

async function assertCanHost(userId: string, userType: string): Promise<void> {
  const p = await hostPermission(userId, userType);
  if (!p.can_host) throw forbidden(p.reason ?? 'forbidden');
}

function checkPrice(price: number): void {
  if (price > 0 && !config.WEBINAR_PAID_ENABLED) throw badRequest('paid_webinars_unavailable');
}

async function replaceTags(webinarId: string, rawTags: string[]): Promise<void> {
  const clean = [...new Set(rawTags.map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))].slice(0, 5);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(webinarTags).where(eq(webinarTags.webinar_id, webinarId));
    if (clean.length === 0) return;
    const skillMap = await mapTagsToSkills(tx, clean);
    await tx.insert(webinarTags).values(clean.map((tag) => ({ webinar_id: webinarId, tag, skill_key: skillMap.get(tag) ?? null })));
  });
}

// ── views ─────────────────────────────────────────────────────────────────

export interface WebinarView {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  status: string;
  phase: Phase;
  price_paise: number;
  is_free: boolean;
  capacity: number | null;
  seats_left: number | null;
  registered_count: number;
  attended_count: number;
  allow_external: boolean;
  hidden: boolean;
  has_recording: boolean;
  /** Only for the host, admins and registered people. */
  recording_url: string | null;
  cancelled_reason: string | null;
  host: { id: string; name: string; avatar_url: string | null; headline: string | null };
  tags: Array<{ tag: string; skill_key: string | null }>;
  viewer: {
    is_host: boolean;
    registered: boolean;
    attended: boolean;
    can_join: boolean;
    join_opens_at: string;
  };
}

async function loadViews(ids: string[], viewerId: string | null): Promise<WebinarView[]> {
  if (ids.length === 0) return [];
  const db = getDb();
  const rows = await db
    .select({
      w: webinars,
      host_name: users.name,
      host_avatar: users.avatar_url,
      host_role: profiles.current_role,
      host_company: profiles.current_company,
    })
    .from(webinars)
    .innerJoin(users, eq(users.id, webinars.host_id))
    .leftJoin(profiles, eq(profiles.user_id, webinars.host_id))
    .where(inArray(webinars.id, ids));
  const tags = await db.select().from(webinarTags).where(inArray(webinarTags.webinar_id, ids));
  const regs = viewerId
    ? await db
        .select()
        .from(webinarRegistrations)
        .where(and(eq(webinarRegistrations.user_id, viewerId), eq(webinarRegistrations.status, 'registered'), inArray(webinarRegistrations.webinar_id, ids)))
    : [];
  const admin = viewerId ? await isAdminUser(viewerId) : false;
  const byId = new Map(rows.map((r) => [r.w.id, r]));
  const now = new Date();

  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    const w = r.w;
    const reg = regs.find((x) => x.webinar_id === id);
    const isHost = viewerId === w.host_id;
    const phase = phaseOf(w, now);
    const win = joinWindow(w);
    const canSeeRecording = isHost || admin || Boolean(reg);
    const headline = [r.host_role?.trim(), r.host_company?.trim()].filter(Boolean).join(', ') || null;
    const view: WebinarView = {
      id: w.id,
      slug: w.slug,
      title: w.title,
      description: w.description,
      starts_at: w.starts_at.toISOString(),
      ends_at: endsAt(w).toISOString(),
      duration_minutes: w.duration_minutes,
      status: w.status,
      phase,
      price_paise: w.price_paise,
      is_free: w.price_paise === 0,
      capacity: w.capacity,
      seats_left: w.capacity === null ? null : Math.max(0, w.capacity - w.registered_count),
      registered_count: w.registered_count,
      attended_count: w.attended_count,
      allow_external: w.allow_external,
      hidden: w.hidden_at !== null,
      has_recording: Boolean(w.recording_url),
      recording_url: canSeeRecording ? w.recording_url : null,
      cancelled_reason: w.status === 'cancelled' ? w.cancelled_reason : null,
      host: { id: w.host_id, name: r.host_name, avatar_url: r.host_avatar, headline },
      tags: tags.filter((t) => t.webinar_id === id).map((t) => ({ tag: t.tag, skill_key: t.skill_key })),
      viewer: {
        is_host: isHost,
        registered: Boolean(reg),
        attended: Boolean(reg?.attended_at),
        can_join: w.status === 'published' && Boolean(w.join_url) && (Boolean(reg) || isHost) && now >= win.opens && now <= win.closes,
        join_opens_at: win.opens.toISOString(),
      },
    };
    return [view];
  });
}

// ── host: create / edit / publish / cancel ────────────────────────────────

export async function createWebinar(userId: string, userType: string, input: CreateWebinarInput): Promise<WebinarView> {
  await assertCanHost(userId, userType);
  checkPrice(input.price_paise);
  const startsAt = new Date(input.starts_at);
  if (startsAt.getTime() < Date.now() + MIN_LEAD_MS) throw badRequest('invalid_start_time');
  await assertContentAllowed(userId, `${input.title}\n${input.description}\n${input.join_url ?? ''}`, 'article');

  const [row] = await getDb()
    .insert(webinars)
    .values({
      host_id: userId,
      title: input.title,
      description: input.description,
      starts_at: startsAt,
      duration_minutes: input.duration_minutes,
      capacity: input.capacity ?? null,
      price_paise: input.price_paise,
      join_url: input.join_url ?? null,
      allow_external: input.allow_external,
    })
    .returning({ id: webinars.id });
  await replaceTags(row!.id, input.tags);
  return (await loadViews([row!.id], userId))[0]!;
}

async function ownWebinar(userId: string, id: string): Promise<WebinarRow> {
  const [w] = await getDb().select().from(webinars).where(eq(webinars.id, id)).limit(1);
  if (!w) throw notFound('webinar_not_found');
  if (w.host_id !== userId) throw forbidden();
  return w;
}

/** Host's own full view, including the private join link. */
export async function getWebinarForHost(userId: string, id: string): Promise<WebinarView & { join_url: string | null }> {
  const w = await ownWebinar(userId, id);
  const view = (await loadViews([id], userId))[0]!;
  return { ...view, join_url: w.join_url };
}

export async function updateWebinar(userId: string, id: string, input: UpdateWebinarInput): Promise<WebinarView> {
  const w = await ownWebinar(userId, id);
  if (w.status === 'cancelled') throw conflict('webinar_cancelled');
  const phase = phaseOf(w);
  if (phase === 'ended' && Object.keys(input).some((k) => k !== 'recording_url')) throw conflict('webinar_ended');

  const patch: Partial<typeof webinars.$inferInsert> = { updated_at: new Date() };
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.allow_external !== undefined) patch.allow_external = input.allow_external;
  if (input.join_url !== undefined) patch.join_url = input.join_url;
  if (input.recording_url !== undefined) patch.recording_url = input.recording_url;
  if (input.duration_minutes !== undefined) patch.duration_minutes = input.duration_minutes;

  if (input.price_paise !== undefined) {
    if (w.status === 'published' && input.price_paise !== w.price_paise) throw conflict('price_locked_after_publish');
    checkPrice(input.price_paise);
    patch.price_paise = input.price_paise;
  }
  if (input.capacity !== undefined) {
    if (input.capacity !== null && input.capacity < w.registered_count) throw conflict('capacity_below_registered');
    patch.capacity = input.capacity;
  }
  let rescheduled = false;
  if (input.starts_at !== undefined) {
    const next = new Date(input.starts_at);
    if (next.getTime() < Date.now() + MIN_LEAD_MS) throw badRequest('invalid_start_time');
    if (next.getTime() !== w.starts_at.getTime()) {
      patch.starts_at = next;
      rescheduled = w.status === 'published';
    }
  }
  if (input.title !== undefined || input.description !== undefined || input.join_url !== undefined) {
    await assertContentAllowed(userId, `${input.title ?? w.title}\n${input.description ?? w.description}\n${input.join_url ?? w.join_url ?? ''}`, 'article');
  }

  const db = getDb();
  await db.update(webinars).set(patch).where(eq(webinars.id, id));
  if (input.tags !== undefined) await replaceTags(id, input.tags);
  if (rescheduled) {
    const when = patch.starts_at!;
    await db.update(webinarRegistrations).set({ reminder_24h_sent_at: null, reminder_1h_sent_at: null }).where(eq(webinarRegistrations.webinar_id, id));
    await notifyRegistrants(id, 'webinar_update', `"${patch.title ?? w.title}" was rescheduled to ${whenLabel(when)}`, { webinar_id: id, slug: w.slug });
  }
  return (await loadViews([id], userId))[0]!;
}

export async function publishWebinar(userId: string, userType: string, id: string): Promise<WebinarView> {
  const w = await ownWebinar(userId, id);
  if (w.status === 'published') return (await loadViews([id], userId))[0]!;
  if (w.status === 'cancelled') throw conflict('webinar_cancelled');
  await assertCanHost(userId, userType);
  if (!w.join_url) throw badRequest('join_url_required');
  if (w.starts_at.getTime() < Date.now() + MIN_LEAD_MS) throw badRequest('invalid_start_time');
  await assertContentAllowed(userId, `${w.title}\n${w.description}\n${w.join_url}`, 'article');

  const [{ n }] = (await getDb().execute(sql`
    SELECT count(*)::int AS n FROM webinars
    WHERE host_id = ${userId} AND status = 'published' AND starts_at + make_interval(mins => duration_minutes) > now()`)).rows as [{ n: number }];
  if (n >= config.WEBINAR_MAX_UPCOMING_PER_HOST) throw new FeedError(429, 'too_many_upcoming_webinars');

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await getDb().update(webinars).set({ status: 'published', slug: slugWithSuffix(w.title), published_at: new Date(), updated_at: new Date() }).where(eq(webinars.id, id));
      return (await loadViews([id], userId))[0]!;
    } catch (err) {
      if ((err as { code?: string }).code !== '23505') throw err; // slug collision: try another suffix
    }
  }
  throw conflict('slug_unavailable');
}

async function notifyRegistrants(webinarId: string, type: 'webinar_update' | 'webinar_reminder' | 'webinar_followup', message: string, data: Record<string, unknown>) {
  const regs = await getDb()
    .select({ user_id: webinarRegistrations.user_id })
    .from(webinarRegistrations)
    .where(and(eq(webinarRegistrations.webinar_id, webinarId), eq(webinarRegistrations.status, 'registered')));
  for (const r of regs) if (r.user_id) void notifyUser(r.user_id, type, message, data);
}

export async function cancelWebinar(actorId: string | null, id: string, reason: string, asAdmin: boolean): Promise<{ id: string; status: string }> {
  const db = getDb();
  const [w] = await db.select().from(webinars).where(eq(webinars.id, id)).limit(1);
  if (!w) throw notFound('webinar_not_found');
  if (!asAdmin && w.host_id !== actorId) throw forbidden();
  if (w.status === 'cancelled') return { id, status: 'cancelled' };
  if (phaseOf(w) === 'ended') throw conflict('webinar_ended');
  await db.update(webinars).set({ status: 'cancelled', cancelled_reason: reason, updated_at: new Date() }).where(eq(webinars.id, id));
  if (w.status === 'published') {
    await notifyRegistrants(id, 'webinar_update', `"${w.title}" was cancelled: ${reason}`, { webinar_id: id, slug: w.slug });
  }
  if (asAdmin) await writeAudit(actorId, 'CONTENT_REMOVED', 'webinars', id, { reason, source: 'webinar_cancel' });
  return { id, status: 'cancelled' };
}

// ── public browse ─────────────────────────────────────────────────────────

export async function listWebinars(viewerId: string | null, q: { phase: 'upcoming' | 'past'; q?: string | undefined; tag?: string | undefined; cursor?: string | undefined; limit: number }) {
  const cur = decodeCursor<{ t: string; id: string }>(q.cursor);
  const upcoming = q.phase === 'upcoming';
  const text = q.q ? `%${q.q.replace(/[\\%_]/g, '\\$&')}%` : null;
  const tag = q.tag ? q.tag.replace(/^#/, '').trim().toLowerCase() : null;
  const rows = (
    await getDb().execute(sql`
      SELECT w.id, w.starts_at FROM webinars w
      WHERE w.status = 'published' AND w.hidden_at IS NULL
        AND ${upcoming ? sql`w.starts_at + make_interval(mins => w.duration_minutes) > now()` : sql`w.starts_at + make_interval(mins => w.duration_minutes) <= now()`}
        ${text ? sql`AND (w.title ILIKE ${text} OR w.description ILIKE ${text})` : sql``}
        ${tag ? sql`AND EXISTS (SELECT 1 FROM webinar_tags t WHERE t.webinar_id = w.id AND t.tag = ${tag})` : sql``}
        ${cur ? (upcoming ? sql`AND (w.starts_at, w.id) > (${cur.t}::timestamptz, ${cur.id}::uuid)` : sql`AND (w.starts_at, w.id) < (${cur.t}::timestamptz, ${cur.id}::uuid)`) : sql``}
      ORDER BY ${upcoming ? sql`w.starts_at ASC, w.id ASC` : sql`w.starts_at DESC, w.id DESC`}
      LIMIT ${q.limit + 1}
    `)
  ).rows as Array<{ id: string; starts_at: string | Date }>;
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: await loadViews(page.map((r) => r.id), viewerId),
    next_cursor: rows.length > q.limit && last ? encodeCursor({ t: new Date(last.starts_at).toISOString(), id: last.id }) : null,
  };
}

export async function getWebinarBySlug(viewerId: string | null, slug: string): Promise<WebinarView> {
  const [w] = await getDb().select().from(webinars).where(eq(webinars.slug, slug)).limit(1);
  if (!w || w.status === 'draft') throw notFound('webinar_not_found');
  if (w.hidden_at) {
    const allowed = viewerId !== null && (viewerId === w.host_id || (await isAdminUser(viewerId)));
    if (!allowed) throw notFound('webinar_not_found');
  }
  return (await loadViews([w.id], viewerId))[0]!;
}

export async function listMine(userId: string, role: 'hosting' | 'registered', limit: number) {
  const rows = (
    await getDb().execute(
      role === 'hosting'
        ? sql`SELECT id FROM webinars WHERE host_id = ${userId} ORDER BY starts_at DESC LIMIT ${limit}`
        : sql`SELECT w.id FROM webinars w JOIN webinar_registrations r ON r.webinar_id = w.id
              WHERE r.user_id = ${userId} AND r.status = 'registered' AND w.status <> 'draft' AND w.hidden_at IS NULL
              ORDER BY w.starts_at DESC LIMIT ${limit}`,
    )
  ).rows as Array<{ id: string }>;
  return { items: await loadViews(rows.map((r) => r.id), userId) };
}

export async function calendarFile(slug: string): Promise<{ filename: string; body: string }> {
  const [w] = await getDb().select().from(webinars).where(and(eq(webinars.slug, slug), eq(webinars.status, 'published'))).limit(1);
  if (!w || w.hidden_at) throw notFound('webinar_not_found');
  const body = buildIcs({
    uid: w.id,
    title: w.title,
    description: w.description,
    url: `${config.FEED_PUBLIC_BASE_URL}/webinars/${w.slug}`,
    start: w.starts_at,
    end: endsAt(w),
  });
  return { filename: `${w.slug}.ics`, body };
}

// ── registration, join, attendance ────────────────────────────────────────

export interface RegistrationInput {
  viewerId: string | null;
  name?: string | undefined;
  email?: string | undefined;
  ref?: string | undefined;
}

export async function registerForWebinar(webinarId: string, input: RegistrationInput) {
  const db = getDb();
  const [w] = await db.select().from(webinars).where(eq(webinars.id, webinarId)).limit(1);
  if (!w || w.status === 'draft' || w.hidden_at) throw notFound('webinar_not_found');
  const phase = phaseOf(w);
  if (phase === 'ended') throw conflict('webinar_ended');
  if (phase === 'cancelled') throw conflict('webinar_cancelled');
  if (w.price_paise > 0 && !config.WEBINAR_PAID_ENABLED) throw conflict('paid_webinars_unavailable');

  let name: string;
  let email: string;
  let userId: string | null = null;
  if (input.viewerId) {
    const [u] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, input.viewerId)).limit(1);
    if (!u) throw notFound('user_not_found');
    name = u.name;
    email = u.email.toLowerCase();
    userId = input.viewerId;
  } else {
    if (!w.allow_external) throw forbidden('login_required');
    if (!input.name || !input.email) throw badRequest('name_and_email_required');
    name = input.name;
    email = input.email.toLowerCase();
  }

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(webinarRegistrations)
      .where(and(eq(webinarRegistrations.webinar_id, webinarId), eq(webinarRegistrations.email, email)))
      .limit(1);
    if (existing?.status === 'registered') {
      // Idempotent. If a guest later signs in with the same e-mail, attach the account to the seat.
      if (userId && !existing.user_id) await tx.update(webinarRegistrations).set({ user_id: userId }).where(eq(webinarRegistrations.id, existing.id));
      return { reg: { ...existing, user_id: existing.user_id ?? userId }, created: false };
    }
    const seat = await tx.execute(sql`
      UPDATE webinars SET registered_count = registered_count + 1, updated_at = now()
      WHERE id = ${webinarId} AND (capacity IS NULL OR registered_count < capacity) RETURNING id`);
    if (seat.rows.length === 0) throw conflict('webinar_full');
    if (existing) {
      const [reg] = await tx
        .update(webinarRegistrations)
        .set({ status: 'registered', cancelled_at: null, name, user_id: userId ?? existing.user_id, reminder_24h_sent_at: null, reminder_1h_sent_at: null })
        .where(eq(webinarRegistrations.id, existing.id))
        .returning();
      return { reg: reg!, created: true };
    }
    const [reg] = await tx
      .insert(webinarRegistrations)
      .values({ webinar_id: webinarId, user_id: userId, email, name, join_token: randomBytes(24).toString('base64url'), source: input.ref ?? null })
      .returning();
    return { reg: reg!, created: true };
  });

  if (result.created && userId) {
    void notifyUser(userId, 'webinar_registered', `You're registered for "${w.title}" on ${whenLabel(w.starts_at)}`, { webinar_id: w.id, slug: w.slug });
  }
  return {
    registration: { id: result.reg.id, status: 'registered', join_token: result.reg.join_token, is_guest: result.reg.user_id === null },
    webinar: (await loadViews([webinarId], input.viewerId))[0]!,
  };
}

async function findRegistration(webinarId: string, viewerId: string | null, token: string | undefined) {
  const db = getDb();
  if (token) {
    const [r] = await db.select().from(webinarRegistrations).where(and(eq(webinarRegistrations.join_token, token), eq(webinarRegistrations.webinar_id, webinarId))).limit(1);
    return r ?? null;
  }
  if (viewerId) {
    const [r] = await db.select().from(webinarRegistrations).where(and(eq(webinarRegistrations.webinar_id, webinarId), eq(webinarRegistrations.user_id, viewerId))).limit(1);
    return r ?? null;
  }
  return null;
}

export async function unregisterFromWebinar(webinarId: string, viewerId: string | null, token?: string) {
  const reg = await findRegistration(webinarId, viewerId, token);
  if (!reg || reg.status !== 'registered') throw notFound('registration_not_found');
  await getDb().transaction(async (tx) => {
    await tx.update(webinarRegistrations).set({ status: 'cancelled', cancelled_at: new Date() }).where(eq(webinarRegistrations.id, reg.id));
    await tx.execute(sql`UPDATE webinars SET registered_count = GREATEST(registered_count - 1, 0), updated_at = now() WHERE id = ${webinarId}`);
  });
  return { cancelled: true };
}

/** Reveals the private join link inside the join window and records attendance (once per registration). */
export async function joinWebinar(webinarId: string, viewerId: string | null, token?: string) {
  const db = getDb();
  const [w] = await db.select().from(webinars).where(eq(webinars.id, webinarId)).limit(1);
  if (!w || w.status !== 'published' || (w.hidden_at && w.host_id !== viewerId)) throw notFound('webinar_not_found');
  const isHost = viewerId === w.host_id;
  const reg = isHost ? null : await findRegistration(webinarId, viewerId, token);
  if (!isHost && (!reg || reg.status !== 'registered')) throw forbidden('not_registered');
  if (!w.join_url) throw conflict('join_link_not_set');

  const win = joinWindow(w);
  const now = new Date();
  if (now < win.opens) throw new FeedError(403, 'join_not_open', { opens_at: win.opens.toISOString() });
  if (now > win.closes) throw conflict('webinar_ended');

  if (reg && !reg.attended_at) {
    const marked = await db
      .update(webinarRegistrations)
      .set({ attended_at: now })
      .where(and(eq(webinarRegistrations.id, reg.id), sql`${webinarRegistrations.attended_at} IS NULL`))
      .returning({ id: webinarRegistrations.id });
    if (marked.length > 0) await db.execute(sql`UPDATE webinars SET attended_count = attended_count + 1 WHERE id = ${webinarId}`);
  }
  return { join_url: w.join_url };
}

/** Guest confirmation / join page: resolves a registration by its private token. */
export async function getRegistrationByToken(token: string) {
  const [r] = await getDb().select().from(webinarRegistrations).where(eq(webinarRegistrations.join_token, token)).limit(1);
  if (!r) throw notFound('registration_not_found');
  const [w] = await getDb().select().from(webinars).where(eq(webinars.id, r.webinar_id)).limit(1);
  if (!w || w.hidden_at) throw notFound('registration_not_found');
  const view = (await loadViews([w.id], null))[0]!;
  const win = joinWindow(w);
  const now = new Date();
  return {
    registration: { id: r.id, name: r.name, status: r.status, attended: r.attended_at !== null },
    webinar: { ...view, recording_url: r.status === 'registered' ? w.recording_url : null },
    can_join: r.status === 'registered' && w.status === 'published' && Boolean(w.join_url) && now >= win.opens && now <= win.closes,
  };
}

export async function listRegistrants(hostId: string, webinarId: string) {
  await ownWebinar(hostId, webinarId);
  const rows = await getDb().select().from(webinarRegistrations).where(eq(webinarRegistrations.webinar_id, webinarId)).orderBy(webinarRegistrations.created_at);
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      status: r.status,
      is_guest: r.user_id === null,
      source: r.source,
      attended_at: r.attended_at?.toISOString() ?? null,
      registered_at: r.created_at.toISOString(),
    })),
  };
}

// ── admin ─────────────────────────────────────────────────────────────────

export async function adminListWebinars(status: 'published' | 'draft' | 'cancelled' | 'all', limit: number) {
  const rows = (
    await getDb().execute(sql`
      SELECT id FROM webinars WHERE ${status === 'all' ? sql`TRUE` : sql`status = ${status}`}
      ORDER BY starts_at DESC LIMIT ${limit}`)
  ).rows as Array<{ id: string }>;
  return { items: await loadViews(rows.map((r) => r.id), null) };
}

export async function adminActOnWebinar(adminId: string | null, id: string, action: 'hide' | 'unhide' | 'cancel', reason?: string) {
  const db = getDb();
  const [w] = await db.select().from(webinars).where(eq(webinars.id, id)).limit(1);
  if (!w) throw notFound('webinar_not_found');
  if (action === 'cancel') return cancelWebinar(adminId, id, reason ?? 'Cancelled by Lyftrr moderation', true);
  await db.update(webinars).set({ hidden_at: action === 'hide' ? new Date() : null, updated_at: new Date() }).where(eq(webinars.id, id));
  await writeAudit(adminId, action === 'hide' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED', 'webinars', id, { source: 'webinar_moderation', ...(reason ? { reason } : {}) });
  return { id, status: action === 'hide' ? 'hidden' : 'visible' };
}
