import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { config } from '../config';
import { posts, users, verificationStatus, feedUserRestrictions, feedBlockedDomains } from '../db/schema';
import { DEFAULT_BLOCKED_DOMAINS, extractLinkHosts, hostMatchesDomain } from '../lib/feed-links';
import { FeedError, forbidden } from './feed-common';

export type ContentKind = 'post' | 'comment' | 'article';

const activeRestrictionWhere = (userId: string) =>
  and(
    eq(feedUserRestrictions.user_id, userId),
    isNull(feedUserRestrictions.lifted_at),
    or(isNull(feedUserRestrictions.expires_at), gt(feedUserRestrictions.expires_at, sql`now()`)),
  );

export async function activeRestrictionKinds(userId: string): Promise<Set<string>> {
  const rows = await getDb().select({ kind: feedUserRestrictions.kind }).from(feedUserRestrictions).where(activeRestrictionWhere(userId));
  return new Set(rows.map((r) => r.kind));
}

/** True for an account that has not earned trust yet: younger than FEED_NEW_ACCOUNT_DAYS and not an approved Lifter. */
export async function isNewUnverifiedAccount(userId: string): Promise<boolean> {
  if (config.FEED_NEW_ACCOUNT_DAYS <= 0) return false;
  const [u] = await getDb()
    .select({ fresh: sql<boolean>`${users.created_at} > now() - make_interval(days => ${config.FEED_NEW_ACCOUNT_DAYS})`, is_admin: users.is_admin })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || !u.fresh || u.is_admin) return false;
  const [v] = await getDb().select({ status: verificationStatus.status }).from(verificationStatus).where(eq(verificationStatus.user_id, userId)).limit(1);
  return v?.status !== 'approved';
}

/**
 * Anti-spam gate for anything that becomes visible to others (publish, schedule, edit of a live post, comment).
 *  - muted users cannot contribute at all;
 *  - links to shorteners or admin-blocked domains are rejected;
 *  - more than FEED_MAX_LINKS_PER_POST links in a post/comment is rejected;
 *  - `no_links` restricted users and brand-new unverified accounts cannot post links (articles are Lifter-only already).
 */
export async function assertContentAllowed(userId: string, text: string, kind: ContentKind): Promise<void> {
  const restrictions = await activeRestrictionKinds(userId);
  if (restrictions.has('muted')) throw forbidden('feed_restricted');

  const hosts = extractLinkHosts(text);
  if (hosts.length === 0) return;

  const custom = (await getDb().select({ domain: feedBlockedDomains.domain }).from(feedBlockedDomains)).map((d) => d.domain);
  const blocked = [...DEFAULT_BLOCKED_DOMAINS, ...custom];
  if (hosts.some((h) => blocked.some((d) => hostMatchesDomain(h, d)))) throw new FeedError(422, 'blocked_link');

  if (kind !== 'article' && hosts.length > config.FEED_MAX_LINKS_PER_POST) throw new FeedError(422, 'too_many_links');
  if (restrictions.has('no_links')) throw forbidden('links_not_allowed');
  if (kind !== 'article' && (await isNewUnverifiedAccount(userId))) throw forbidden('new_account_links_blocked');
}

/** Extra daily cap for new unverified accounts (on top of the hourly cap). */
export async function assertNewAccountPostCap(userId: string): Promise<void> {
  if (!(await isNewUnverifiedAccount(userId))) return;
  const [{ n }] = (await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(posts)
    .where(and(eq(posts.author_id, userId), inArray(posts.status, ['published', 'scheduled']), gt(posts.created_at, sql`now() - interval '24 hours'`)))) as [{ n: number }];
  if (n >= config.FEED_NEW_ACCOUNT_POSTS_PER_DAY) throw new FeedError(429, 'new_account_post_limit');
}

export async function isMuted(userId: string): Promise<boolean> {
  return (await activeRestrictionKinds(userId)).has('muted');
}
