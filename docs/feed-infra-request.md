# Feed: What We Need From the Team (and Why)

**Date:** 1 December 2026
**Feature:** Feed, Posts and Articles
**Status:** Built and tested on a developer machine. Nothing is deployed. Everything below is needed before staging and production.
**Rule followed:** No secret value is ever written in git, docs or chat. Values live only in Secret Manager (staging, production) or the VPS `.env` (dev).

---

## A. Image storage (needed for photo upload)

**Why this is needed.** Posts can carry up to 4 photos and articles have a cover image. To keep the server light, the browser uploads the file **directly** to Google Cloud Storage; our API never touches the file bytes. A background worker then checks that it is a real JPEG/PNG/WebP, removes location data, and creates small WebP copies (400, 800 and 1600 pixels wide). Without the items below, every upload fails with a clear "uploads not configured" message and the Feed still works without photos.

### A1. Two buckets
| Setting | Purpose | Access |
|---|---|---|
| `GCS_BUCKET` | Public bucket. Holds the safe, processed images under `feed/`. | Readable by everyone (same as the existing uploads bucket) |
| `GCS_PRIVATE_BUCKET` | Private bucket. Raw uploads land here first, **before** the safety check, and are deleted after processing. | Not public |

Both may already exist (an uploads bucket and a support-attachments bucket are in use today). If so, we only need their **names for each environment** and permission to use the `feed/` folders. A separate test bucket is recommended for local testing.

### A2. CORS rule on the private bucket
**Why.** The browser sends the file straight to Google, from our website's address. Google blocks that unless the bucket explicitly allows our addresses. Without it, uploads fail inside the browser even though the API is fine.

Save as `cors.json`:
```json
[
  {
    "origin": ["https://app.lyftrr.com", "https://staging.lyftrr.com"],
    "method": ["PUT"],
    "responseHeader": ["Content-Type", "x-goog-content-length-range"],
    "maxAgeSeconds": 3600
  }
]
```
Apply with:
```
gcloud storage buckets update gs://<PRIVATE_BUCKET> --cors-file=cors.json
```
For a local **test** bucket only, also add `"http://localhost:3003"` to `origin`. Never add localhost to a production bucket.

### A3. Permissions for the service account that runs the API and the worker
| Role | On what | Why |
|---|---|---|
| `roles/iam.serviceAccountTokenCreator` | The service account **itself** | Creating the signed upload link requires signing. Our workloads use no key files (rule 6), so signing is done through IAM. |
| `roles/storage.objectAdmin` | Both buckets | Create the raw upload, read it, publish the processed copies, delete the raw file |

### A4. Google credentials for local testing only
Use your own login (`gcloud auth application-default login`) against the **test** bucket, or a key issued by the team. Never in chat or git.

---

## B. Database change (staging first)

**Why.** The Feed and webinars add 18 new tables and 5 new audit-log action names. This is four migrations: **0086** (only the new audit action names), **0087** (all tables, indexes and rules), **0088** (two small moderation tables: restricted users and blocked link domains) and **0089** (webinars: sessions, topic tags and registrations, see `docs/webinars-api.md`). They are additive: no existing table or data changes. (0085 belongs to another change on `develop`; these four follow it.) They were tested on an empty database and on the full migration history.

**What is needed.** Run them through the existing migration job, on staging first:
```
gcloud run jobs execute lyftrr-migrate --wait
```
Migrations must run **before** the new API and worker images go live (existing rule). Production only after a staging test.

---

## C. Worker service (`lyftrr-worker`)

**Why.** In production the API runs with `WORKERS_ENABLED=false` (existing rule). Four new background jobs therefore run on the worker service: image scan, scheduled posts, share-link tracking, and the optional moderation check.

**What is needed.**
- The worker has the same Redis connection and the same bucket settings as the API.
- **Memory check:** image processing needs room (a large photo is decoded in memory). Please confirm the worker has **at least 1 GiB**, or raise it.
- Keep the worker at **max 1 instance** (existing rule 7). Scheduled posts are protected by a database check every 60 seconds, so a Redis restart cannot lose them.

---

## D. Optional settings (safe defaults already built in)

Set only if the default is wrong. All are runtime variables on the API and worker.

| Setting | Default | Why it matters |
|---|---|---|
| `FEED_PUBLIC_BASE_URL` | `https://lyftrr.com` | **The address inside share links and article preview cards.** Please confirm it is the right public address. If articles should live on another domain, tell us now. |
| `FEED_ARTICLES_VERIFIED_LIFTERS_ONLY` | `true` | Only verified Lifters write articles (keeps quality high). Set `false` to open it up later. |
| `FEED_REPORT_HIDE_THRESHOLD` | `3` | Reports that hide content automatically until an admin reviews it |
| `FEED_POSTS_PER_HOUR` | `10` | Spam guard: posts per person per rolling hour |
| `FEED_MODERATION_ENABLED` | off | Simple spam-pattern check by the worker. Never blocks posting. |
| `FEED_VISITOR_HASH_SALT` | built-in | Used to count share-link visitors without storing IP addresses. Set a private value per environment. |

---

## E. Public pages

Public articles live at `/a/<name>` and must open **without login**. The website already allows this path. Please make sure Cloudflare or any firewall rule does not block `/a/*`; otherwise LinkedIn cannot read the preview card.

---

## F. Business inputs

| Item | Why |
|---|---|
| **Who can see the Feed** (all signed-in users, or Accelerate plan only) | An earlier release limited it to Accelerate. The Feed is now open to everyone. Please confirm. |
| **15 to 20 starter articles** | An empty feed feels dead at launch |
| **Admin screen for reports** | The review system exists but there is no screen yet. Build now or after launch? |
| **Mobile team** | They need `docs/feed-api.md` (written, covers every endpoint) to start |

---

## G. Not needed

AI keys (Vertex, Exa, Langfuse), email, payment, video and push keys, and any new vendor or third-party key.

---

## H. One decision for later: serving images through Cloudflare

**Today:** image links point straight at Google Cloud Storage. This works and is the cheapest to set up.

**Later (optional):** the original plan caches images through Cloudflare for lower cost at scale. That needs a media address such as `media.lyftrr.com` pointing at the public bucket, plus a small code change so the safety filter accepts that address. Not needed for launch.
