import { assertContentAllowed } from './feed-guard';
import { and, eq, sql } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { posts, users, verificationStatus } from '../db/schema';
import type { CreateArticleInput, UpdateArticleInput } from '../contracts/articles';
import { sanitizeArticleHtml } from '../lib/html-sanitizer';
import { contentHash, extractHashtags, htmlToText, makeExcerpt, readTimeMinutes, slugWithSuffix, wordCount } from '../lib/feed-text';
import { enqueueModeration } from '../workers/content-moderation.queue';
import { badRequest, buildHeadline, forbidden, hydratePosts, loadVisiblePost, notFound, type PostView } from './feed-common';
import { assertCanPublishNow, authorTrackId, syncTags, writeAudit } from './post.service';
import { resolveReadyMediaUrl } from './media.service';
import { canonicalUrl, trackVisit } from './share.service';

/**
 * Articles are for verified Lifters only (users.user_type in lifter/both AND verification_status.status = 'approved').
 * Set FEED_ARTICLES_VERIFIED_LIFTERS_ONLY=false to open them to everyone.
 */
export async function assertCanWriteArticles(userId: string, userType: string, isAdmin = false): Promise<void> {
  if (!config.FEED_ARTICLES_VERIFIED_LIFTERS_ONLY || isAdmin) return;
  if (userType !== 'lifter' && userType !== 'both') throw forbidden('articles_lifters_only');
  const [v] = await getDb().select({ status: verificationStatus.status }).from(verificationStatus).where(eq(verificationStatus.user_id, userId)).limit(1);
  if (v?.status !== 'approved') throw forbidden('articles_lifters_only');
}

async function ownArticle(userId: string, id: string) {
  const [a] = await getDb().select().from(posts).where(and(eq(posts.id, id), eq(posts.kind, 'article'))).limit(1);
  if (!a || a.status === 'removed') throw notFound('article_not_found');
  if (a.author_id !== userId) throw forbidden();
  return a;
}

function derive(html: string) {
  const clean = sanitizeArticleHtml(html);
  const text = htmlToText(clean);
  return { clean, text, readTime: text ? readTimeMinutes(text) : null, excerpt: text ? makeExcerpt(text) : null };
}

export async function createArticle(userId: string, userType: string, input: CreateArticleInput): Promise<PostView> {
  await assertCanWriteArticles(userId, userType);
  const d = derive(input.body_html);
  const coverUrl = input.cover_media_id ? await resolveReadyMediaUrl(userId, input.cover_media_id) : null;
  const trackId = await authorTrackId(userId);

  const id = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(posts)
      .values({
        author_id: userId,
        kind: 'article',
        status: 'draft',
        title: input.title,
        subtitle: input.subtitle ?? null,
        body_text: d.text,
        body_json: input.body_json ?? null,
        body_html: d.clean,
        excerpt: d.excerpt,
        cover_url: coverUrl,
        read_time_minutes: d.readTime,
        content_hash: d.text ? contentHash(d.text) : null,
        role_track_id: trackId,
      })
      .returning({ id: posts.id });
    await syncTags(tx, row!.id, [...input.tags, ...extractHashtags(d.text)]);
    return row!.id;
  });
  const [view] = await hydratePosts([id], userId, { includeHtml: true, includePendingMedia: true });
  return view!;
}

export async function updateArticle(userId: string, id: string, input: UpdateArticleInput): Promise<PostView> {
  const a = await ownArticle(userId, id);
  const patch: Partial<typeof posts.$inferInsert> = { updated_at: new Date() };

  if (input.title !== undefined) patch.title = input.title;
  if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
  if (input.body_json !== undefined) patch.body_json = input.body_json;
  if (input.cover_media_id !== undefined) {
    patch.cover_url = input.cover_media_id ? await resolveReadyMediaUrl(userId, input.cover_media_id) : null;
  }
  let text = a.body_text;
  if (input.body_html !== undefined) {
    const d = derive(input.body_html);
    // Drafts are private and checked at publish time; a live article must pass the same rules on every edit.
    if (a.status === 'published') await assertContentAllowed(userId, `${input.title ?? a.title ?? ''}\n${d.clean}`, 'article');
    text = d.text;
    Object.assign(patch, { body_html: d.clean, body_text: d.text, excerpt: d.excerpt, read_time_minutes: d.readTime, content_hash: d.text ? contentHash(d.text) : null });
  }

  await getDb().transaction(async (tx) => {
    await tx.update(posts).set(patch).where(eq(posts.id, id));
    if (input.tags !== undefined || input.body_html !== undefined) {
      const existing = input.tags ?? (await tx.execute(sql`SELECT tag FROM post_tags WHERE post_id = ${id}`)).rows.map((r) => String((r as { tag: string }).tag));
      await syncTags(tx, id, [...existing, ...extractHashtags(text)]);
    }
  });
  const [view] = await hydratePosts([id], userId, { includeHtml: true, includePendingMedia: true });
  return view!;
}

/** Slug is generated once, at first publish, and never changes afterwards (links stay valid). */
export async function publishArticle(userId: string, userType: string, id: string): Promise<PostView> {
  const a = await ownArticle(userId, id);
  await assertCanWriteArticles(userId, userType);
  if (a.status === 'published') {
    const [v] = await hydratePosts([id], userId, { includeHtml: true });
    return v!;
  }
  if (!a.title?.trim()) throw badRequest('article_title_required');
  if (wordCount(a.body_text) < 1) throw badRequest('article_body_required');
  await assertContentAllowed(userId, `${a.title ?? ''}\n${a.body_html ?? ''}`, 'article');
  await assertCanPublishNow(userId, null);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await getDb().transaction(async (tx) => {
        await tx
          .update(posts)
          .set({ status: 'published', published_at: new Date(), scheduled_at: null, slug: a.slug ?? slugWithSuffix(a.title!), updated_at: new Date() })
          .where(eq(posts.id, id));
        await writeAudit(userId, 'ARTICLE_PUBLISHED', 'posts', id, { kind: 'article' }, tx);
      });
      break;
    } catch (err) {
      const code = (err as { code?: string; cause?: { code?: string } }).code ?? (err as { cause?: { code?: string } }).cause?.code;
      if (code !== '23505' || attempt === 4) throw err;
    }
  }
  await enqueueModeration(id);
  const [view] = await hydratePosts([id], userId, { includeHtml: true });
  return view!;
}

export async function getPreview(userId: string, id: string): Promise<PostView> {
  await ownArticle(userId, id);
  const [view] = await hydratePosts([id], userId, { includeHtml: true, includePendingMedia: true });
  return view!;
}

/** Authenticated read by slug: carries the viewer's like/bookmark state. */
export async function getArticleBySlug(viewerId: string, slug: string, isAdminFn: () => Promise<boolean>): Promise<PostView> {
  const [row] = await getDb().select({ id: posts.id, author_id: posts.author_id }).from(posts).where(and(eq(posts.slug, slug), eq(posts.kind, 'article'))).limit(1);
  if (!row) throw notFound('article_not_found');
  const admin = row.author_id !== viewerId ? await isAdminFn() : false;
  const p = await loadVisiblePost(row.id, viewerId, admin);
  const [view] = await hydratePosts([p.id], viewerId, { includeHtml: true });
  return view!;
}

/**
 * Records a share-link visit. Called by the BROWSER (not the SSR fetch), so the visitor's real IP and user agent
 * reach us - otherwise every visitor would look like the web server and collapse into one visit per day.
 */
export async function recordArticleVisit(slug: string, ref: string, ip: string, userAgent: string): Promise<void> {
  const [row] = await getDb()
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.slug, slug), eq(posts.kind, 'article'), eq(posts.status, 'published'), sql`${posts.hidden_at} IS NULL`))
    .limit(1);
  if (!row) throw notFound('article_not_found');
  await trackVisit(row.id, ref, ip, userAgent);
}

/** Public, no-auth read. Only safe fields; includes Open Graph data for link previews. */
export async function getPublicArticle(slug: string, ref: string | undefined, ip: string, userAgent: string) {
  const db = getDb();
  const [row] = await db
    .select({ p: posts, name: users.name, avatar: users.avatar_url, status: users.account_status })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.author_id))
    .where(and(eq(posts.slug, slug), eq(posts.kind, 'article'), eq(posts.status, 'published'), sql`${posts.hidden_at} IS NULL`))
    .limit(1);
  if (!row || row.status !== 'active') throw notFound('article_not_found');
  const p = row.p;

  const [prof] = (await db.execute(sql`SELECT "current_role", "current_company" FROM profiles WHERE user_id = ${p.author_id}`)).rows as Array<{ current_role: string | null; current_company: string | null }>;
  const tags = (await db.execute(sql`SELECT tag, skill_key FROM post_tags WHERE post_id = ${p.id}`)).rows as Array<{ tag: string; skill_key: string | null }>;
  if (ref) void trackVisit(p.id, ref, ip, userAgent);

  const url = canonicalUrl(p);
  const description = p.subtitle || p.excerpt || '';
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    subtitle: p.subtitle,
    excerpt: p.excerpt,
    cover_url: p.cover_url,
    body_html: p.body_html,
    read_time_minutes: p.read_time_minutes,
    published_at: p.published_at?.toISOString() ?? null,
    updated_at: p.updated_at.toISOString(),
    author: { id: p.author_id, name: row.name, avatar_url: row.avatar, headline: buildHeadline(prof?.current_role, prof?.current_company) },
    tags,
    counts: { likes: p.like_count, comments: p.comment_count, shares: p.share_count },
    canonical_url: url,
    og: {
      type: 'article',
      site_name: 'Lyftrr',
      title: p.title,
      description,
      image: p.cover_url,
      url,
      published_time: p.published_at?.toISOString() ?? null,
      author: row.name,
    },
  };
}

