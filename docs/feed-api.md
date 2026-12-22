# Feed API (posts, articles, comments, bookmarks, analytics, trending, sharing)

Backend for the **Feeds** page. All routes live in `apps/backend`. This document is the contract for the web and
mobile teams (there is no Postman file by decision).

- Base URL: `https://api.lyftrr.com` (staging: `https://api-staging.lyftrr.com`)
- Auth: `Authorization: Bearer <Clerk JWT>` on **every** route except `GET /api/articles/:slug/public`.
- JSON in, JSON out. Keys are `snake_case`. IDs are UUIDs. Times are ISO-8601 UTC.
- Pagination: **cursor only**. Send `?cursor=<next_cursor>`; a response with `next_cursor: null` is the last page.
  Cursors are opaque - never build or parse them. `limit` is optional (defaults below).
- A malformed UUID in a path returns `404 { "error": "not_found" }`.

## Errors

Same envelope as the rest of the API:

```json
{ "error": "<machine_code>" }
```

| Status | When | Body |
|---|---|---|
| 400 | invalid body | `{ "error": "invalid_body", "issues": [ZodIssue...] }` |
| 400 | invalid query | `{ "error": "invalid_query", "issues": [...] }` |
| 400 | domain rule | `{ "error": "empty_post" \| "invalid_media" \| "too_many_images" \| "invalid_schedule_time" \| "duplicate_poll_options" \| "invalid_poll_end" \| "cannot_report_own_content" \| "article_title_required" \| "article_body_required" \| "file_too_large" \| "media_rejected" \| "invalid_cursor" }` |
| 401 | missing / bad token | `{ "error": "unauthorized" }` |
| 403 | not allowed | `{ "error": "forbidden" \| "articles_lifters_only" }` |
| 404 | not found **or not visible to you** (hidden/removed/draft of someone else) | `{ "error": "post_not_found" \| "comment_not_found" \| "article_not_found" \| "media_not_found" \| "poll_not_found" \| "option_not_found" \| "report_not_found" \| "not_found" }` |
| 409 | conflict | `{ "error": "duplicate_content" \| "already_reported" \| "already_voted" \| "poll_closed" \| "post_already_published" \| "media_not_ready" \| "report_already_resolved" \| "already_removed" }` |
| 429 | per-user content limit (browsers can read `Retry-After`; it is in the CORS exposed headers) | `{ "success": false, "error": { "code": "RATE_LIMIT_EXCEEDED", "message": "..." } }` + `Retry-After` header |
| 429 | hourly post cap | `{ "error": "hourly_post_limit" }` |
| 503 | storage not configured | `{ "error": "uploads_not_configured" }` |
| 500 | unexpected | `{ "error": "internal_error" }` |

Note the two 429 shapes: the per-action limiter reuses the global `{success,error:{code,message}}` shape; the hourly
cap is a plain `{error}`. Clients should key off the status code.

### Content rate limits (per **user**, not IP)

| Action | Limit |
|---|---|
| create post | 10 / hour |
| comment / reply | 30 / minute |
| like, bookmark, share, poll vote | 120 / minute |
| report | 10 / hour |
| impressions batch | 60 / minute |
| upload URL | 20 / hour |

Plus: at most **10 published/scheduled posts+articles per user per rolling hour** (drafts exempt) and a **duplicate-text
check** (same normalised text by the same author within 24 h -> `409 duplicate_content`).

## Shared shapes

### `PostView` (posts **and** articles)

```json
{
  "id": "uuid",
  "kind": "post | article",
  "status": "draft | scheduled | published | removed",
  "title": null,
  "subtitle": null,
  "slug": null,
  "body": "Completed SQL Advanced milestone today! #SQL",
  "excerpt": "first ~200 chars",
  "cover_url": null,
  "read_time_minutes": null,
  "published_at": "2026-11-25T10:00:00.000Z",
  "scheduled_at": null,
  "created_at": "...",
  "updated_at": "...",
  "author": {
    "id": "uuid", "name": "Priya Kapoor", "avatar_url": "https://...",
    "headline": "Product Designer, Swiggy", "current_role": "Product Designer", "current_company": "Swiggy"
  },
  "tags": [{ "tag": "sql", "skill_key": "sql" }, { "tag": "ai/ml", "skill_key": null }],
  "media": [{ "id": "uuid", "media_type": "image", "url": "https://...", "variants": { "w400": "...", "w800": "..." }, "width": 800, "height": 533, "status": "ready" }],
  "poll": null,
  "counts": { "likes": 100, "comments": 30, "shares": 10, "bookmarks": 4 },
  "viewer": { "liked": false, "bookmarked": false, "is_author": false }
}
```

- `body` is the plain text of a **post** (hashtags included). For an **article** `body` is `""`; the HTML is in
  `body_html` and only appears on detail/preview/publish responses (`GET /api/articles/:slug`, `/preview`, create, update,
  publish), never in feed lists.
- `headline` = `profiles.current_role` + `, ` + `profiles.current_company` (either may be missing -> `null`).
- `counts.impressions` is added **only when `viewer.is_author`**.
- `media` shows only `ready` images to everyone except the author, who also sees `pending` ones.
- `tags[].skill_key` is set when the hashtag matches a catalogue skill (by key or label, ignoring case and punctuation).
- `poll` (when present): `{ id, ends_at, closed, total_votes, my_vote_option_id, options: [{ id, label, vote_count }] }`.
- "x min read" -> `read_time_minutes` (articles; words / 200, minimum 1). "2 hr" is computed by the client from `published_at`.

### Visibility

A post is publicly visible only when `status = published`, it is not hidden by moderation, and the author's account is
active. Drafts, scheduled, removed and report-hidden content is returned **only to the author** (and admins) - everyone
else gets `404`.

## Feed

### `GET /api/feed?tab=for-you|posts|articles&cursor=&limit=`
`limit` 1-30 (default 10). Response: `{ "items": [PostView], "next_cursor": "..." | null }`.

- `posts` / `articles`: published content of that kind, newest first.
- `for-you`: one SQL score (no ML):
  `3 x skills in common (post tags that are skills in the viewer's skills/trajectory) + 2 x same role track + 1 x author is a connection (accepted peer connect or completed session) + ln(1 + likes + 2*comments + 2*saves + shares) - min(0.5 x age_in_days, 10)`.
  Pages are stable (the cursor pins the time the scores were computed at).

### `GET /api/feed/trending?type=articles&range=7d&limit=5`
Articles ranked by engagement **earned in the last 7 days** (`likes + 2*comments + 2*saves + shares`).
```json
{ "range": "7d", "items": [{ "id": "uuid", "slug": "5-pm-interview-mistakes-1a2b3c", "title": "...", "read_time_minutes": 5, "likes": 100, "cover_url": null, "author": { "id": "uuid", "name": "..." }, "engagement_7d": 42 }] }
```

### `GET /api/feed/permissions`
`{ "can_write_articles": true }` - use it to show or hide the "Article" entry of the Create menu. `true` only for verified Lifters
(`user_type` lifter/both **and** `verification_status = approved`); do not infer it from Clerk metadata.

### `GET /api/feed/analytics/me`
"My Analytics" - counts **received** on the caller's own **published** content.
```json
{ "impressions": 1200, "posts": 24, "articles": 18, "comments": 100, "likes": 180, "saves": 14 }
```
Format `1200` as `1.2k` in the UI.

### `GET /api/feed/suggestions?limit=3`
Right column. Risers come from the existing peer-match code, Lifters from the existing lifter-match code, so `match_score`
is the same "% Match" shown on Connect. Lifter-only users get empty lists.
```json
{
  "risers":  [{ "id": "uuid", "name": "Madhari Roy", "avatar_url": null, "headline": "...", "match_score": 94, "connect_status": "none | pending_sent | pending_received | connected" }],
  "lifters": [{ "id": "uuid", "name": "Mukesh Sharma", "avatar_url": null, "headline": "...", "match_score": 94 }]
}
```
- **+Connect** = the existing `POST /api/peer-connect/requests { "recipient_id": "<risers[].id>" }`.
- **View Profile** = the existing `GET /api/connect/lifters/:id`.

### `POST /api/feed/impressions`
Send the ids of cards that were visible (client: >50 % for ~1 s), batched. Body `{ "post_ids": ["uuid", ...] }` (1-50).
Response `{ "recorded": 2 }` = **new** impressions. De-duplicated per viewer + post + day; the author's own views never count.

## Posts

### `POST /api/posts` -> 201 `PostView`
```json
{ "body": "What are the best PM books? #ProductDesign #AI/ML", "media_ids": ["uuid"], "poll": { "options": ["React", "Vue"], "ends_at": "2026-12-01T00:00:00Z" }, "scheduled_at": "2026-12-01T09:00:00Z", "save_as_draft": false }
```
- `body` <= 3000 chars. A post needs text, an image or a poll.
- `media_ids`: up to 4 images you uploaded (see Media). Others' / rejected / already-attached ids -> `400 invalid_media`.
- `poll`: 2-4 unique options (<= 80 chars each), single choice. `ends_at` optional, must be in the future.
- `scheduled_at`: 1 minute to 90 days ahead -> status `scheduled`, published automatically (delayed job + a 60 s sweep; the database is the source of truth). `save_as_draft` and `scheduled_at` together -> `400`.
- Hashtags are parsed (max 10), lower-cased and stored in `tags`; matches to catalogue skills get `skill_key`.
- Video is **not** supported (the media table reserves the type only).

### `GET /api/posts/mine?status=draft|scheduled|published&kind=post|article&cursor=&limit=`
Your own content, most recently updated first -> `{ items: [PostView], next_cursor }`. Use `status=draft` for "Save as Draft".

### `GET /api/posts/:id` -> `PostView`
Visible content, or your own non-removed content.

### `PATCH /api/posts/:id` -> `PostView`  (posts only - articles use `/api/articles/:id`)
Author only (`403` otherwise). Fields: `body`, `media_ids`, `poll` (or `null`), `scheduled_at` (or `null` = back to draft), `publish_now`.
A **published** post only accepts `body` edits; anything else -> `409 post_already_published`.

### `DELETE /api/posts/:id` -> 204
Author, or an admin. Soft delete (the row is kept for reports/audit).

### `POST /api/posts/:id/like` -> `{ "liked": true, "like_count": 101 }` (toggle)
### `POST /api/posts/:id/bookmark` -> `{ "bookmarked": true, "bookmark_count": 5 }` (toggle)
### `POST /api/posts/:id/share` body `{ "channel": "linkedin|x|whatsapp|facebook|email|copy_link|other" }`
```json
{ "ref_code": "li_9f3a1c2b", "share_url": "https://lyftrr.com/a/5-pm-interview-mistakes-1a2b3c?ref=li_9f3a1c2b", "share_count": 11 }
```
Articles share `https://lyftrr.com/a/<slug>`; posts share `https://lyftrr.com/feeds/posts/<id>` (web route to be built by the UI team).
### `POST /api/posts/:id/poll/vote` body `{ "option_id": "uuid" }` -> `{ "poll": {...} }`. One vote per user (`409 already_voted`), no changing.
### `POST /api/posts/:id/report` -> 201 `{ "reported": true, "report_id": "uuid" }`
Body `{ "reason": "spam|harassment|misinformation|inappropriate|off_topic|other", "details"?: "<=500" }`. One report per user per item (`409 already_reported`); cannot report your own content. At **3** distinct open reports (`FEED_REPORT_HIDE_THRESHOLD`) the item is auto-hidden pending admin review.

## Comments

Threads are **one level deep**: a reply to a reply is attached to the thread's root comment.

`CommentView`:
```json
{ "id": "uuid", "post_id": "uuid", "parent_id": null, "body": "Loved the article.", "created_at": "...", "author": { "id": "uuid", "name": "Akash Rai", "avatar_url": null, "headline": null, "current_role": null, "current_company": null }, "like_count": 100, "reply_count": 2, "viewer": { "liked": false, "is_author": false }, "replies": [CommentView] }
```
- `GET /api/posts/:id/comments?cursor=&limit=20` -> `{ items: [CommentView (with first 3 replies, oldest first)], next_cursor }` - top-level, newest first.
- `POST /api/posts/:id/comments` body `{ "body": "1-2000 chars" }` -> 201 `CommentView`.
- `GET /api/comments/:id/replies?cursor=&limit=` -> `{ items: [CommentView], next_cursor }` (oldest first).
- `POST /api/comments/:id/replies` body `{ "body" }` -> 201 `CommentView`.
- `POST /api/comments/:id/like` -> `{ "liked": true, "like_count": 101 }` (toggle).
- `DELETE /api/comments/:id` -> 204 (author or admin).
- `POST /api/comments/:id/report` (same body/response as post reports; hidden at the same threshold).

## Bookmarks (Saved Articles)

### `GET /api/bookmarks?type=article|post|all&cursor=&limit=` -> `{ items: [PostView], next_cursor }`
Newest saved first; only content that is still visible. Toggle with `POST /api/posts/:id/bookmark`.

## Media (images)

Direct-to-storage upload; the API never receives the bytes. JPEG / PNG / WebP, **max 5 MB**, **max 4 per post**.

1. `POST /api/media/upload-url` `{ "content_type": "image/png", "size_bytes": 123456, "purpose": "post|article_cover|article_inline" }` -> 201
   ```json
   { "media_id": "uuid", "upload_url": "https://storage.googleapis.com/...", "method": "PUT", "headers": { "Content-Type": "image/png", "x-goog-content-length-range": "1,5242880" }, "expires_in": 600, "max_bytes": 5242880 }
   ```
2. `PUT` the file to `upload_url` with **exactly** those headers.
3. `POST /api/media/:id/complete` -> 202 (queues the scan + resize job).
4. Poll `GET /api/media/:id` -> `{ media_id, status: "pending|ready|rejected", url, variants, width, height }`.
   The worker checks the **real** file type (the declared type is not trusted), strips EXIF/location data and publishes WebP
   variants (`w400`, `w800`, `w1600`; never upscaled). Anything that is not a real JPEG/PNG/WebP is `rejected`.
5. Pass `media_id` in `media_ids` (posts) or `cover_media_id` (articles - must already be `ready`, else `409 media_not_ready`).
   For an image inside an article body use the `url` of a `ready` upload in an `<img>`.

## Articles

**Who may write:** verified Lifters only - `users.user_type in ('lifter','both')` **and** `verification_status.status = 'approved'`
(otherwise `403 articles_lifters_only`). Controlled by `FEED_ARTICLES_VERIFIED_LIFTERS_ONLY`.

### `POST /api/articles` -> 201 `PostView` (status `draft`, includes `body_html`)
```json
{ "title": "5 PM Interview mistakes", "subtitle": "optional", "body_json": { "type": "doc", "content": [] }, "body_html": "<h2>..</h2><p>..</p>", "cover_media_id": "uuid", "tags": ["ProductDesign"] }
```
`body_html` is **always re-sanitised on the server**; `body_json` (TipTap) is stored only so the editor can reload it and is never rendered.
Allowed HTML: `h1-h4, p, br, hr, blockquote, pre, code, strong/b, em/i, u, s/strike/del, span, div, ul, ol, li` (checklists:
`<ul data-type="taskList" class="lyftrr-checklist"><li data-checked="true"><label><input type="checkbox"></label>..`),
links (`https` only; `rel="noopener noreferrer nofollow" target="_blank"` forced; unsafe links become plain text), images
(only from our own storage), and the **Button** block = `<a class="lyftrr-button" href="https://...">`.
Inline styles are whitelisted: `text-align` (left/right/center/justify), `color` (`#rgb`, `#rrggbb`, `rgb()`),
`font-family` (Arial, Helvetica, Georgia, Times New Roman, Courier New, Verdana, Trebuchet MS, Outfit, Inter, sans-serif, serif, monospace),
`line-height` (1, 1.15, 1.5, 2, 2.5, 3), `margin-left` / `text-indent` (px/em). Everything else is dropped.

### `PATCH /api/articles/:id` -> `PostView`
Author only. Any of `title, subtitle (nullable), body_json (nullable), body_html, cover_media_id (nullable), tags`. Works on drafts and published articles (slug never changes).

### `POST /api/articles/:id/publish` -> `PostView`
Requires a title and a non-empty body. Generates the **slug once** (`<title-slug>-<6 hex>`), sets `published`, writes an `ARTICLE_PUBLISHED` audit row. Idempotent.

### `GET /api/articles/:id/preview` -> `PostView` - author only (`403` otherwise); works for drafts.
### `GET /api/articles/:slug` -> `PostView` - signed-in read with `viewer.liked/bookmarked` and `body_html`.

### `GET /api/articles/:slug/public?ref=li_9f3a1c2b`  **(no auth)**
Safe fields only; cached 60 s (`Cache-Control: public, max-age=60, stale-while-revalidate=300`). `?ref=` records a visit
against the share that issued the code (unknown codes are ignored; one visit per visitor per day).
```json
{
  "id": "uuid", "slug": "...", "title": "...", "subtitle": null, "excerpt": "...", "cover_url": "https://...", "body_html": "<p>...</p>",
  "read_time_minutes": 5, "published_at": "...", "updated_at": "...",
  "author": { "id": "uuid", "name": "Priya Kapoor", "avatar_url": null, "headline": "Product Designer, Swiggy" },
  "tags": [{ "tag": "sql", "skill_key": "sql" }],
  "counts": { "likes": 100, "comments": 30, "shares": 10 },
  "canonical_url": "https://lyftrr.com/a/<slug>",
  "og": { "type": "article", "site_name": "Lyftrr", "title": "...", "description": "...", "image": "https://...", "url": "https://lyftrr.com/a/<slug>", "published_time": "...", "author": "Priya Kapoor" }
}
```
### `POST /api/articles/:slug/visit`  **(no auth)**
Body `{ "ref": "li_9f3a1c2b" }` -> `204`. Call this **from the visitor's browser** (a tiny client component) when the page URL has `?ref=`.
Do **not** rely on `?ref=` on the public GET from a server-side render: the API would see the web server's IP/user-agent, so every
visitor would collapse into one visit per day. Unknown refs are ignored silently; one visit per visitor per ref per 24 h; `400` for a
malformed `ref`; `404` for an unknown/unpublished slug. Server-render the public GET **without** `?ref=` so it stays cacheable.

The "Book a session" button uses `author.id` with the existing `GET /api/connect/lifters/:id`. Unpublished, hidden or removed articles -> `404`.
The frontend must allow `/a/*` as a public route (`apps/frontend/src/proxy.ts`).

## Admin (existing admin auth: Clerk `role=admin` or `users.is_admin`)

### `GET /api/admin/reports?status=open|resolved_removed|resolved_dismissed|all&cursor=&limit=20`
```json
{ "items": [{ "id": "uuid", "status": "open", "reason": "spam", "details": null, "created_at": "...", "reviewed_at": null, "total_reports": 3,
  "reporter": { "id": "uuid", "name": "..." },
  "target": { "type": "post|comment", "id": "uuid", "kind": "post|article|comment", "status": "published", "hidden": true, "snippet": "...", "author": { "id": "uuid", "name": "..." } } }],
  "next_cursor": null }
```
### `PATCH /api/admin/reports/:id` body `{ "action": "remove" | "dismiss", "note"?: "<=500" }`
Resolves **every** open report on the same target. `remove` takes the content down (`removed`); `dismiss` restores auto-hidden content.
Writes `CONTENT_REMOVED` / `CONTENT_RESTORED` and `CONTENT_REPORT_RESOLVED` rows to `audit_logs`; notifies reporters (and the author on removal).
Response `{ "id": "uuid", "status": "resolved_removed|resolved_dismissed", "reports_resolved": 3 }`.

### Anti-spam moderation controls (admin panel: `/admin/feed-moderation`)
`target.author` on each report item also carries `account_created_at`, `account_status`, `removed_posts`, `open_reports`, `restricted` so an admin can spot fake or repeat-offender accounts.

| Method + path | Purpose |
|---|---|
| `GET /api/admin/feed/stats` | `{ open_reports, system_hidden, active_restrictions, blocked_domains }` |
| `GET /api/admin/feed/restrictions?active=true&limit=50` | restrictions (`kind` = `muted` or `no_links`), newest first |
| `POST /api/admin/feed/restrictions` `{ user_id, kind, reason (3-500), days?: 1-365 }` | omit `days` for permanent. 409 `restriction_already_active`, 400 `cannot_restrict_admin`. Notifies the user. |
| `DELETE /api/admin/feed/restrictions/:id` | lifts it (404 `restriction_not_found` if already lifted) |
| `GET /api/admin/feed/blocked-domains` | `{ built_in: [...shorteners], items: [{ domain, reason, created_at }] }` |
| `POST /api/admin/feed/blocked-domains` `{ domain, reason? }` | 409 `domain_already_blocked`, 400 `invalid_domain`. Subdomains are blocked too. |
| `DELETE /api/admin/feed/blocked-domains/:domain` | |
| `GET /api/admin/feed/hidden?limit=30` | posts hidden by the system (no open report) awaiting review |
| `PATCH /api/admin/feed/hidden/:id` `{ action: "restore" \| "remove", note? }` | writes `CONTENT_RESTORED` / `CONTENT_REMOVED` audit rows |

Site-wide blocking of an account is the existing `POST /api/admin/users/:id/suspend`.

**Rules enforced when content is published, scheduled, edited while live, or commented** (error codes in `{ error }`):

| Code | Status | When |
|---|---|---|
| `feed_restricted` | 403 | the user has an active `muted` restriction (reading and liking still work) |
| `links_not_allowed` | 403 | the user has an active `no_links` restriction |
| `new_account_links_blocked` | 403 | account younger than `FEED_NEW_ACCOUNT_DAYS` and not an approved Lifter posts a link |
| `new_account_post_limit` | 429 | such an account publishes more than `FEED_NEW_ACCOUNT_POSTS_PER_DAY` in 24h |
| `blocked_link` | 422 | link to a URL shortener or an admin-blocked domain (also in articles) |
| `too_many_links` | 422 | more than `FEED_MAX_LINKS_PER_POST` links in a post or comment |

A scheduled post whose author is muted before it goes live is returned to drafts instead of publishing. Drafts are private and not checked.

## Notifications (existing in-app + push pipeline; never email)

Types: `feed_post_liked` (grouped while unread: "Asha and 4 others liked your post"), `feed_post_commented`, `feed_comment_replied`,
`feed_comment_liked`, `feed_post_shared`, `feed_post_published` (scheduled post went live), `feed_report_outcome`.
Category: `communityActivity` (report outcome: `systemAlerts`). Payload carries `post_id` / `comment_id`.

## Account deletion

On self-serve deletion the user's posts are removed (`removed_reason = author_deleted`), comments become `[deleted]`/removed, and
every like, bookmark, comment-like and poll vote they made is withdrawn so other people's counters stay correct.

## Configuration (all optional, safe defaults)

| Env var | Default | Meaning |
|---|---|---|
| `FEED_ARTICLES_VERIFIED_LIFTERS_ONLY` | `true` | `false` opens articles to everyone |
| `FEED_REPORT_HIDE_THRESHOLD` | `3` | open reports that auto-hide content |
| `FEED_POSTS_PER_HOUR` | `10` | published/scheduled posts+articles per user per rolling hour |
| `FEED_MAX_IMAGES_PER_POST` | `4` | |
| `FEED_MAX_IMAGE_BYTES` | `5242880` | 5 MB |
| `FEED_UPLOAD_URL_TTL_SECONDS` | `600` | signed upload URL lifetime |
| `FEED_PUBLIC_BASE_URL` | `https://lyftrr.com` | origin for canonical / share URLs |
| `FEED_MODERATION_ENABLED` | `false` | rule-based spam screen in the worker (never blocks posting) |
| `FEED_SCHEDULE_SWEEP_SECONDS` | `60` | scheduled-post safety sweep interval |
| `FEED_VISITOR_HASH_SALT` | `lyftrr-feed` | salt for hashing share-link visitors |
| `FEED_NEW_ACCOUNT_DAYS` | `3` | accounts younger than this (and not approved Lifters) get the new-account limits; `0` turns them off |
| `FEED_NEW_ACCOUNT_POSTS_PER_DAY` | `3` | posts per rolling 24h for such accounts |
| `FEED_MAX_LINKS_PER_POST` | `3` | links allowed in one post or comment |
| `GCS_BUCKET` / `GCS_PRIVATE_BUCKET` | existing | public bucket for processed variants (`feed/...`), private bucket for unscanned uploads (`feed/pending/...`) - **both required for uploads** |

Cloud Run reminder (CLAUDE.md rule 4): the **worker** service (`lyftrr-worker`) runs the media-scan, scheduled-publish,
share-attribution and content-moderation workers; the production API keeps `WORKERS_ENABLED=false`. Keep `lyftrr-worker` at max 1.
