import {
  pgTable, uuid, text, integer, smallint, jsonb, timestamp, index, uniqueIndex, primaryKey, check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';
import { skills } from './skills';
import { roleTracks } from './role-taxonomy';

// Posts AND articles share one table (kind). Text + CHECK instead of Postgres
// enums (migrations apply in one transaction; new enum values break it - 55P04).
export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    author_id: uuid('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('draft'),
    title: text('title'),
    subtitle: text('subtitle'),
    slug: text('slug'),
    body_text: text('body_text').notNull().default(''),
    body_json: jsonb('body_json'),
    body_html: text('body_html'),
    excerpt: text('excerpt'),
    cover_url: text('cover_url'),
    read_time_minutes: smallint('read_time_minutes'),
    role_track_id: text('role_track_id').references(() => roleTracks.track_id, { onDelete: 'set null' }),
    content_hash: text('content_hash'),
    scheduled_at: timestamp('scheduled_at', { withTimezone: true }),
    published_at: timestamp('published_at', { withTimezone: true }),
    // Set by auto-hide (report threshold) or moderation; hidden from everyone but author/admin.
    hidden_at: timestamp('hidden_at', { withTimezone: true }),
    removed_reason: text('removed_reason'),
    like_count: integer('like_count').notNull().default(0),
    comment_count: integer('comment_count').notNull().default(0),
    share_count: integer('share_count').notNull().default(0),
    bookmark_count: integer('bookmark_count').notNull().default(0),
    impression_count: integer('impression_count').notNull().default(0),
    report_count: integer('report_count').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('posts_kind_check', sql`${t.kind} IN ('post','article')`),
    check('posts_status_check', sql`${t.status} IN ('draft','scheduled','published','removed')`),
    check('posts_article_title_check', sql`${t.kind} = 'post' OR ${t.title} IS NOT NULL`),
    check('posts_scheduled_at_check', sql`${t.status} <> 'scheduled' OR ${t.scheduled_at} IS NOT NULL`),
    check('posts_published_at_check', sql`${t.status} <> 'published' OR ${t.published_at} IS NOT NULL`),
    check(
      'posts_counters_check',
      sql`${t.like_count} >= 0 AND ${t.comment_count} >= 0 AND ${t.share_count} >= 0 AND ${t.bookmark_count} >= 0 AND ${t.impression_count} >= 0 AND ${t.report_count} >= 0`,
    ),
    uniqueIndex('posts_slug_unique').on(t.slug).where(sql`${t.slug} IS NOT NULL`),
    index('posts_status_published_idx').on(t.status, t.published_at.desc()),
    index('posts_kind_status_published_idx').on(t.kind, t.status, t.published_at.desc()),
    index('posts_author_kind_published_idx').on(t.author_id, t.kind, t.published_at.desc()),
    index('posts_scheduled_due_idx').on(t.scheduled_at).where(sql`${t.status} = 'scheduled'`),
    index('posts_author_hash_idx').on(t.author_id, t.content_hash),
    index('posts_role_track_idx').on(t.role_track_id),
  ],
);

// Hashtags parsed from the body; skill_key is set when the tag matches a catalogue skill.
export const postTags = pgTable(
  'post_tags',
  {
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
    skill_key: text('skill_key').references(() => skills.key, { onDelete: 'set null' }),
  },
  (t) => [
    primaryKey({ columns: [t.post_id, t.tag] }),
    check('post_tags_tag_check', sql`${t.tag} = lower(${t.tag}) AND length(${t.tag}) BETWEEN 1 AND 64`),
    index('post_tags_tag_idx').on(t.tag),
    index('post_tags_skill_idx').on(t.skill_key).where(sql`${t.skill_key} IS NOT NULL`),
  ],
);

// post_id is NULL between upload and attach (upload-url flow); owner_id gates attaching.
export const postMedia = pgTable(
  'post_media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    post_id: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }),
    owner_id: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    media_type: text('media_type').notNull().default('image'), // 'video' reserved, not built
    storage_key: text('storage_key').notNull(),
    url: text('url'),
    variants: jsonb('variants').$type<Record<string, string>>(),
    mime_type: text('mime_type'),
    size_bytes: integer('size_bytes'),
    width: integer('width'),
    height: integer('height'),
    position: smallint('position').notNull().default(0),
    status: text('status').notNull().default('pending'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('post_media_type_check', sql`${t.media_type} IN ('image','video')`),
    check('post_media_status_check', sql`${t.status} IN ('pending','ready','rejected')`),
    check('post_media_size_check', sql`${t.size_bytes} IS NULL OR ${t.size_bytes} BETWEEN 1 AND 5242880`),
    uniqueIndex('post_media_storage_key_unique').on(t.storage_key),
    index('post_media_post_idx').on(t.post_id, t.position),
    index('post_media_owner_idx').on(t.owner_id, t.created_at.desc()),
  ],
);
