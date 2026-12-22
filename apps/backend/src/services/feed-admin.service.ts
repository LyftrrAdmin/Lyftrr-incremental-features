import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { posts, users, feedUserRestrictions, feedBlockedDomains } from '../db/schema';
import { normaliseDomain, DEFAULT_BLOCKED_DOMAINS } from '../lib/feed-links';
import { badRequest, conflict, notFound } from './feed-common';
import { writeAudit } from './post.service';
import { notifyUser } from './feed-notify';

const isActive = () => and(isNull(feedUserRestrictions.lifted_at), or(isNull(feedUserRestrictions.expires_at), gt(feedUserRestrictions.expires_at, sql`now()`)));

export async function adminFeedStats() {
  const [row] = (
    await getDb().execute(sql`
      SELECT
        (SELECT count(DISTINCT (target_type, target_id)) FROM content_reports WHERE status = 'open')::int AS open_reports,
        (SELECT count(*) FROM posts p WHERE p.hidden_at IS NOT NULL AND p.status = 'published'
           AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.target_type = 'post' AND r.target_id = p.id AND r.status = 'open'))::int AS system_hidden,
        (SELECT count(*) FROM feed_user_restrictions WHERE lifted_at IS NULL AND (expires_at IS NULL OR expires_at > now()))::int AS active_restrictions,
        (SELECT count(*) FROM feed_blocked_domains)::int AS blocked_domains
    `)
  ).rows as Array<Record<string, number>>;
  return row!;
}

// ── restrictions ──────────────────────────────────────────────────────────

export async function adminListRestrictions(activeOnly: boolean, limit: number) {
  const rows = await getDb()
    .select({
      id: feedUserRestrictions.id,
      user_id: feedUserRestrictions.user_id,
      user_name: users.name,
      kind: feedUserRestrictions.kind,
      reason: feedUserRestrictions.reason,
      expires_at: feedUserRestrictions.expires_at,
      created_at: feedUserRestrictions.created_at,
      lifted_at: feedUserRestrictions.lifted_at,
    })
    .from(feedUserRestrictions)
    .innerJoin(users, eq(users.id, feedUserRestrictions.user_id))
    .where(activeOnly ? isActive() : undefined)
    .orderBy(desc(feedUserRestrictions.created_at))
    .limit(limit);
  return {
    items: rows.map((r) => ({
      id: r.id,
      user: { id: r.user_id, name: r.user_name },
      kind: r.kind,
      reason: r.reason,
      expires_at: r.expires_at?.toISOString() ?? null,
      created_at: r.created_at.toISOString(),
      lifted_at: r.lifted_at?.toISOString() ?? null,
    })),
  };
}

export async function adminCreateRestriction(adminId: string | null, input: { user_id: string; kind: 'muted' | 'no_links'; reason: string; days?: number | undefined }) {
  const db = getDb();
  const [target] = await db.select({ id: users.id, is_admin: users.is_admin }).from(users).where(eq(users.id, input.user_id)).limit(1);
  if (!target) throw notFound('user_not_found');
  if (target.is_admin) throw badRequest('cannot_restrict_admin');
  const [dup] = await db
    .select({ id: feedUserRestrictions.id })
    .from(feedUserRestrictions)
    .where(and(eq(feedUserRestrictions.user_id, input.user_id), eq(feedUserRestrictions.kind, input.kind), isActive()))
    .limit(1);
  if (dup) throw conflict('restriction_already_active');

  const expires = input.days ? new Date(Date.now() + input.days * 86_400_000) : null;
  const [row] = await db
    .insert(feedUserRestrictions)
    .values({ user_id: input.user_id, kind: input.kind, reason: input.reason, expires_at: expires, created_by: adminId })
    .returning();
  void notifyUser(
    input.user_id,
    'feed_report_outcome',
    input.kind === 'muted' ? 'Your Feed posting and commenting has been restricted for violating community guidelines.' : 'You can no longer add links to Feed posts and comments.',
    { restriction_id: row!.id },
  );
  return { id: row!.id, kind: row!.kind, expires_at: row!.expires_at?.toISOString() ?? null };
}

export async function adminLiftRestriction(adminId: string | null, id: string) {
  const [row] = await getDb()
    .update(feedUserRestrictions)
    .set({ lifted_at: new Date(), lifted_by: adminId })
    .where(and(eq(feedUserRestrictions.id, id), isNull(feedUserRestrictions.lifted_at)))
    .returning({ id: feedUserRestrictions.id });
  if (!row) throw notFound('restriction_not_found');
  return { id: row.id, lifted: true };
}

// ── blocked domains ───────────────────────────────────────────────────────

export async function adminListBlockedDomains() {
  const rows = await getDb().select().from(feedBlockedDomains).orderBy(feedBlockedDomains.domain);
  return {
    built_in: DEFAULT_BLOCKED_DOMAINS,
    items: rows.map((r) => ({ domain: r.domain, reason: r.reason, created_at: r.created_at.toISOString() })),
  };
}

export async function adminAddBlockedDomain(adminId: string | null, rawDomain: string, reason?: string) {
  const domain = normaliseDomain(rawDomain);
  if (!domain) throw badRequest('invalid_domain');
  if (DEFAULT_BLOCKED_DOMAINS.includes(domain)) throw conflict('domain_already_blocked');
  const inserted = await getDb()
    .insert(feedBlockedDomains)
    .values({ domain, reason: reason ?? null, created_by: adminId })
    .onConflictDoNothing()
    .returning({ domain: feedBlockedDomains.domain });
  if (inserted.length === 0) throw conflict('domain_already_blocked');
  return { domain };
}

export async function adminRemoveBlockedDomain(rawDomain: string) {
  const domain = normaliseDomain(rawDomain);
  if (!domain) throw badRequest('invalid_domain');
  const removed = await getDb().delete(feedBlockedDomains).where(eq(feedBlockedDomains.domain, domain)).returning({ domain: feedBlockedDomains.domain });
  if (removed.length === 0) throw notFound('domain_not_found');
  return { domain, removed: true };
}

// ── system-hidden content (auto-flagged, no user report) ──────────────────

export async function adminListSystemHidden(limit: number) {
  const rows = (
    await getDb().execute(sql`
      SELECT p.id, p.kind, p.title, left(p.body_text, 240) AS snippet, p.hidden_at, p.created_at,
             u.id AS author_id, u.name AS author_name, u.created_at AS author_created_at, u.account_status AS author_status
      FROM posts p
      JOIN users u ON u.id = p.author_id
      WHERE p.hidden_at IS NOT NULL AND p.status = 'published'
        AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.target_type = 'post' AND r.target_id = p.id AND r.status = 'open')
      ORDER BY p.hidden_at DESC
      LIMIT ${limit}
    `)
  ).rows as Array<Record<string, unknown>>;
  return {
    items: rows.map((r) => ({
      id: String(r['id']),
      kind: String(r['kind']),
      title: (r['title'] as string | null) ?? null,
      snippet: (r['snippet'] as string | null) ?? null,
      hidden_at: new Date(r['hidden_at'] as string).toISOString(),
      created_at: new Date(r['created_at'] as string).toISOString(),
      author: {
        id: String(r['author_id']),
        name: String(r['author_name']),
        account_created_at: new Date(r['author_created_at'] as string).toISOString(),
        account_status: String(r['author_status']),
      },
    })),
  };
}

export async function adminResolveSystemHidden(adminId: string | null, postId: string, action: 'restore' | 'remove', note?: string) {
  const db = getDb();
  const [p] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!p || p.hidden_at === null || p.status !== 'published') throw notFound('hidden_post_not_found');
  if (action === 'restore') {
    await db.update(posts).set({ hidden_at: null, updated_at: new Date() }).where(eq(posts.id, postId));
  } else {
    await db.update(posts).set({ status: 'removed', removed_reason: 'moderation', updated_at: new Date() }).where(eq(posts.id, postId));
    void notifyUser(p.author_id, 'feed_report_outcome', 'Your content was removed for violating community guidelines.', { target_type: 'post', target_id: postId });
  }
  await writeAudit(adminId, action === 'remove' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED', 'posts', postId, { source: 'system_hidden_review', ...(note ? { note } : {}) });
  return { id: postId, status: action === 'remove' ? 'removed' : 'published' };
}
