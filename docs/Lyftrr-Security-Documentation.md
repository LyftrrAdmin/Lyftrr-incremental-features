# Lyftrr Platform — Security Documentation

> **Version 1.0 · 22 September 2026 · Prepared for client handover**
> Companion documents: `Lyftrr-System-Architecture-Arc42.md`, `Lyftrr-Monitoring-and-Disaster-Recovery.md`,
> `Lyftrr-Infrastructure-Handover.md` (where every credential lives), `Lyftrr-Infrastructure-KT-Manual.md` (operating recipes).
> Statements below were verified against the codebase (branch `develop`, 22-Sep-2026) and the live GCP project.
> Code references are given as `path:line` so an engineer can confirm them. **No credential values appear in this document.**
> Section 9 lists known gaps honestly, with a recommended priority — it is meant to drive the next security sprint.

---

## 1. Scope and security model

| Layer | Who is responsible | Notes |
|---|---|---|
| Identity (sign-up, sign-in, sessions, MFA, OAuth) | **Clerk** (vendor) | Lyftrr never stores passwords; the platform trusts Clerk-issued JWTs |
| Payments, card data, payouts | **Razorpay / RazorpayX** (vendor, PCI-DSS) | Card data never touches Lyftrr; payout bank details are forwarded, not stored |
| Video media | **100ms** (vendor) | Media flows peer ↔ 100ms; Lyftrr issues short-lived join tokens |
| Email / SMS OTP / in-app purchases / invoicing | Postmark / MSG91 / RevenueCat / Zoho (vendors) | API integrations with signed callbacks |
| Application logic, data model, APIs, admin | **Lyftrr platform** (this document) | Backend, AI service, web app |
| Cloud infrastructure | Google Cloud (physical, hypervisor, managed services) + **Lyftrr platform team** (configuration) | Cloud Run, Cloud SQL, Memorystore, Secret Manager, IAM, network |
| Edge | **Cloudflare** (DNS, TLS termination, DDoS shield) + platform team (Cloud Armor policy) | Origin accepts only Cloudflare |

**Trust boundaries.** Browser/mobile → Cloudflare → Google load balancer → `lyftrr-api` / `lyftrr-frontend` (public);
`lyftrr-api`/`lyftrr-worker` → `lyftrr-ai` (internal ingress + shared key); all services → Cloud SQL and Redis over the
private VPC only; vendors → `/api/webhooks/*` (signature-verified). Environments (dev, staging, production) have separate
databases, Redis instances, service accounts and secrets; dev and staging share Clerk's *development* instance and test-mode
vendor accounts.

---

## 2. Authentication

### 2.1 End users
- **Provider:** Clerk. Methods: email OTP, phone OTP (via MSG91, see 2.2), Google, Apple, LinkedIn; optional second factor
  (SMS/TOTP) — `apps/frontend/src/components/auth/TwoFactorPanel.tsx`.
- **Web route protection:** Clerk middleware with an explicit public-route allowlist; unauthenticated users are redirected to
  `/auth` (`apps/frontend/src/proxy.ts:7-27, 64-75`). Admins are forced onto admin routes; role-specific routes redirect
  (`proxy.ts:89-127, 172-177`).
- **API verification:** every request carries `Authorization: Bearer <Clerk JWT>`; the backend verifies the token
  **cryptographically** with `@clerk/backend` `verifyToken` (`apps/backend/src/lib/clerk-auth.ts:12-28`,
  `middleware/trajectory-auth.ts:24-68`) and maps `sub` → `users.clerk_id`. Plain user-id headers are never trusted
  (`trajectory-auth.ts:18-22`). Suspended/deleted accounts are rejected at the same choke point (`:104-112`).
- **Token lifetime:** Clerk session tokens are short-lived (~60 s); the web client fetches a fresh token per call
  (`apps/frontend/src/lib/authed-fetch.ts:22-37`) and per SSE reconnect.
- **Development-only switches** (must stay off in production): a test-user header active only when `NODE_ENV=test`
  (`trajectory-auth.ts:29-39`); lazy user provisioning behind `LOCAL_AUTO_PROVISION_USERS` (`config.ts:283-286`).

### 2.2 Phone OTP (MSG91)
`POST /api/auth/send-otp` / `verify-otp` (`apps/backend/src/routes/auth/otp.ts`): E.164 validation; **sign-in only** — an
unknown number never creates an account (`:126-129`); ambiguous numbers are refused (`:130-136`); on success the server
mints a Clerk sign-in token valid **60 seconds** (`:145`). Abuse controls: 1 send per 30 s and 25 sends per 24 h per phone
(`lib/otp-rate-limit.ts:27-76`). A documented dev-only bypass (`MSG91_DEV_STATIC_OTP`) exists in code and **must never be
set in production** — it is not declared in the production Terraform and is absent from the live services.

### 2.3 Administrators
`requireAdmin` verifies the token, then checks Clerk `privateMetadata.role === 'admin'` **or** `users.is_admin`
(`apps/backend/src/lib/require-admin.ts:13-49`). Promoting/demoting admins is **owner-only** (`:84-116`); the owner
account cannot be deleted (`routes/webhooks/clerk.ts:185-194`). Every admin router applies a guard.

### 2.4 Service-to-service
Backend/worker → AI service: header `X-Internal-Api-Key` with a per-environment secret (`ai-internal-api-key`), checked on
every internal router (`apps/AI/app/routers/internal_*.py`; 503 if unconfigured, 401 on mismatch). The AI service
additionally has **internal-only Cloud Run ingress**, so it is unreachable from the internet regardless of the key.

### 2.5 Operators and automation
- **People:** Google Cloud IAM on project `lyftrr-492808` (console / Cloud Shell). Database access only through **Cloud SQL
  Studio** (browser, IAM-gated) — no public IP, no Auth Proxy, by decision.
- **CI/CD:** GitHub Actions authenticates to GCP with **keyless Workload Identity Federation** as `sa-lyftrr-deployer`;
  no cloud credentials are stored in GitHub. The dev VPS pulls code with a read-only repository deploy key.
- **Queue dashboard:** Bull Board (`/admin/queues`) behind HTTP Basic auth (`bull-board-password` secret) — see gap G4.

---

## 3. Authorisation and access control

### 3.1 Application roles
| Role | Representation | Enforced by |
|---|---|---|
| Riser / Lifter / both | `users.user_type` enum (`riser`, `lifter`, `both`) | `requireRiserOrBoth`, `requireLifterOrBoth` (`middleware/trajectory-auth.ts:119-125`) |
| Admin | `users.is_admin` or Clerk private metadata | `requireAdmin`, `requireAdminUser` |
| Owner | `users.is_owner` | `requireOwnerUser` — admin promotion/demotion only |
| Account status | `active` / `suspended` / `deleted` | rejected at authentication (2.1) |

Ownership checks on resource routes (e.g. `POST /api/users/:id/role` refuses another user's id — `routes/users.ts:557-560`;
device tokens scoped to the caller — `routes/notifications.ts:170-171`). Role changes go through the onboarding flow;
`both` cannot be requested directly (`routes/users.ts:572-575`).

### 3.2 Cloud access model
| Principal | Access | Purpose |
|---|---|---|
| Infrastructure owner (operator) | infra-admin roles (Run, SQL, Secret Manager, IAM SA/WIF admin, networking, monitoring) | operate + Terraform |
| Backend lead | project **Owner** (granted Sep-2026 for cover during leave) + Cloud SQL admin | production support; DB via Cloud SQL Studio (`purush_admin` DB user) |
| Other engineers | Cloud SQL editor / viewer as granted | read-only diagnostics |
| `sa-lyftrr-api` / `-worker` / `-frontend` / `-ai` (+ `-stg`) | Secret Manager **accessor per secret** (Terraform `secrets` map), Vertex AI user, bucket object admin (api only), signBlob on itself (api) | least-privilege runtime identities |
| `sa-lyftrr-deployer` | Cloud Run admin, Artifact Registry writer, act-as on runtime SAs, job execution | CI deploys via WIF |
| `revenuecat` | Pub/Sub editor, Monitoring viewer; **the only user-managed key in the project** (held in RevenueCat's dashboard) | Google Play reporting |
| `allUsers` | object **read** on the public avatar bucket; Cloud Run *invoker* on the AI service (ingress still internal-only) | public avatars; backend → AI calls without ID tokens |

IAM is console-managed and reviewed in the Handover; a quarterly review is recommended (section 9).

### 3.3 Network access
- Cloud SQL and Memorystore: **private IP only** inside VPC `lyftrr` (Private Service Access); no public endpoints.
- Cloud Run: public services accept traffic **only from the load balancer**; worker, Celery and AI services have
  **internal-only ingress**; egress to the VPC via the serverless connector; outbound internet via Cloud NAT.
- Load balancer: Cloud Armor policy `lyftrr-cf-only` admits only Cloudflare's published IP ranges (default deny) — the
  origin cannot be reached by bypassing Cloudflare.
- Dev VPS: SSH by key; Caddy terminates TLS with a Cloudflare origin certificate; dev database reachable only from
  allow-listed addresses.

---

## 4. API security

| Control | Implementation |
|---|---|
| **Transport** | TLS end-to-end: browser → Cloudflare (edge certificate) → load balancer (Google-managed + Cloudflare origin certificates) → Cloud Run (Google-internal TLS). Cloud SQL/Redis traffic stays on the private network (see gap G12) |
| **CORS** | Backend: explicit origin allowlist from `FRONTEND_URL` (`apps/backend/src/index.ts:135-155`). AI service: `CORS_ORIGINS` set per environment (see gap G13) |
| **Browser hardening** | Production CSP on the web app (`apps/frontend/next.config.ts:6-52, 72-90`): `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; `script-src` allows inline/eval for Clerk and Razorpay. No `helmet`-style headers on the API (gap G2) |
| **Rate limiting** | Redis-backed with in-memory insurance (`middleware/rate-limit.ts`): `general-auth` 100/min (global), `general-unauth` 20/min, `skills-search` 40/min, `support-tickets` 5/min, `referral-click` 30/min, `gamification` 60/min, `ifsc-lookup` 30/min; OTP per-phone limits (2.2). Key = Cloudflare's `CF-Connecting-IP` (trustworthy because only Cloudflare reaches the origin) with `req.ip` fallback. `429` responses carry `Retry-After`. See gaps G5/G6 |
| **Input validation** | Zod schemas on request bodies and on all environment variables (process refuses to start on invalid config — `config.ts:291-298`); pydantic models on the AI service |
| **Body size** | Express default 100 kB for JSON; uploads capped separately |
| **Uploads** | 5 MiB, one file per request, in memory (`libs/constants/src/upload-limits.ts`); allowed types — avatar: JPEG/PNG/WebP; resume: PDF/DOCX; attachments/evidence: JPEG/PNG/WebP/PDF |
| **Webhooks** | Raw body captured before JSON parsing; each verified before any processing — see table below |
| **SSE** | Authenticated per stream (Bearer on connect, re-fetched on reconnect); Cloud Run request timeout 3600 s |
| **Error handling** | Structured errors; stack traces never returned to clients |

### 4.1 Inbound webhook verification

| Source | Route | Verification |
|---|---|---|
| Clerk | `/api/webhooks/clerk` | Svix signature (`svix-id`, `svix-timestamp`, `svix-signature`) — `routes/webhooks/clerk.ts:62-74` |
| Razorpay | `/api/webhooks/razorpay` | HMAC-SHA256 of the raw body vs `x-razorpay-signature`; fails closed if the secret is unset — `razorpay.ts:17-41` |
| RazorpayX | `/api/webhooks/razorpayx` | same HMAC-SHA256 — `razorpayx.ts:11-35` |
| RevenueCat | `/api/webhooks/revenuecat` | static bearer secret compared in constant time — `revenuecat.ts:58-81`; sandbox events ignored unless explicitly allowed |
| 100ms | `/api/webhooks/100ms` | shared secret in a configurable header — `hms.ts:10-22` |
| Razorpay checkout callback | `POST /api/sessions/:id/verify-payment`, payments | HMAC-SHA256 over order/payment ids — `routes/payments.ts:642-665` |

Idempotency: user creation uses insert-if-absent; Clerk e-mail events are keyed on `svix-id`; payouts use idempotency keys;
other webhooks rely on state-machine checks (gap G9).

---

## 5. PII and sensitive data handling

### 5.1 Data inventory

| Category | Fields / tables | Sensitivity |
|---|---|---|
| Identity | `users`: Clerk id, e-mail, name, avatar URL, role flags, account status | personal |
| Profile | `profiles`: bio, LinkedIn URL, current role/company, years of experience, skills, goals, target role, industry, achievements, certifications, resume-derived skill estimates, **phone**, **date of birth**, **gender**, languages | personal; DOB/gender/phone = sensitive personal |
| Consent | `consent_records`: purpose, given/withdrawn, privacy-notice version | compliance evidence |
| Career data | trajectories, milestones, activities, questionnaire answers, pulse check-ins | personal (derived) |
| Marketplace | sessions, payments (Razorpay ids, amounts, status), payouts (RazorpayX ids, UTR), disputes, feedback, messages (free text + attachments) | personal / financial references |
| Devices | `device_push_tokens` (APNs/FCM tokens) | device identifiers |
| Operations | `audit_logs` (actor id, action, entity, **no PII in metadata** by convention) | — |

**Deliberately not stored:** passwords (Clerk), card data (Razorpay), **bank account numbers / IFSC / UPI ids** (forwarded to
RazorpayX; only an opaque fund-account id and bank name are kept — `db/schema/lifter-fund-accounts.ts:4-6`), PAN/Aadhaar/GSTIN
(no such columns), resume files (processed in memory, never written to storage — `routes/onboarding.ts:48-54`).

### 5.2 Where personal data flows

| Flow | What leaves the platform | Destination / region | Control |
|---|---|---|---|
| Trajectory generation | **Profile snapshot** — role, target, years, skills, industry, ambition, timeline, proficiency. **No name, e-mail, phone, DOB or user id** (`apps/AI/app/internal_trajectory_schemas.py:28-43`) | Vertex AI Gemini, `global` endpoint | prompt contains career facts only |
| Resume parsing (onboarding) | Extracted resume **text** (may contain name, e-mail, phone) up to 40,000 chars | Vertex AI Gemini | requires recorded consent first (`routes/onboarding.ts:575-577`); file not stored |
| LLM tracing | Full prompt and completion of AI-service calls (the profile snapshot above) | **Langfuse, US region** | environment-tagged; **no masking configured** (gap G7) |
| Transactional e-mail / OTP / push | e-mail address, phone number, device token, message content | Postmark / MSG91 / FCM & APNs | vendor terms |
| Payments, payouts | name, contact, amounts, fund-account details (entered by the Lifter) | Razorpay / RazorpayX (India) | PCI scope at vendor |
| Identity | e-mail, phone, OAuth profile | Clerk | vendor terms |

### 5.3 Protection in place
- **Encryption at rest:** all Google Cloud data stores (Cloud SQL, Memorystore, Cloud Storage, Secret Manager, logs, backups)
  are encrypted with Google-managed keys. No customer-managed keys and no application-level field encryption (gap G11).
- **Encryption in transit:** TLS on every public hop; database and Redis traffic is confined to the private VPC
  (Redis AUTH enabled; see G12 for SSL enforcement on Cloud SQL).
- **Log redaction (backend):** pino redacts `req.body.password/email/name`, `authorization`, `cookie`, `*.token`, `*.secret`;
  request/response serialisers keep only id, method, URL, status (`middleware/logging.ts:35-61`). AI service request logging
  is not redacted at field level (gap G8).
- **Public vs private storage:** avatars in a public-read bucket by design; attachments and dispute evidence in a private
  bucket served through **15-minute signed URLs** (`lib/gcs.ts:80-92`).
- **Audit log immutability:** `audit_logs` rejects UPDATE/DELETE via a database trigger (`db/index.ts:6-35`).
- **Consent:** purpose-based consent records with privacy-notice versioning and withdrawal timestamps; resume parsing is
  blocked without consent. Public `/privacy`, `/dpdpa`, `/gdpr` pages exist.

---

## 6. Secrets management

| Rule | How it is implemented |
|---|---|
| Values live only in **GCP Secret Manager** (prod, staging) or the dev VPS `.env` files | Terraform declares secret *containers* and per-service access; values are added out-of-band by piping (`gcloud secrets versions add --data-file=-`) — never typed into git, chat, tickets or Terraform |
| Least privilege per secret | Each secret lists the runtime service accounts that may read it (`environments.tf` `secrets` map); IAM bindings are generated from that map |
| Composed credentials never leave GCP | Database and Redis URLs are generated by Terraform (random password + private IP) straight into Secret Manager |
| Delivery to workloads | Cloud Run secret environment variables (`:latest`) or file mounts (push-notification keys); resolved at instance start |
| Rotation | New secret version → new revision (KT Manual section 6.6). Previous versions remain for rollback until destroyed |
| No long-lived cloud keys | Keyless WIF for CI; attached service accounts for Cloud Run; the only user-managed key is RevenueCat's (documented, rotation steps in the Handover) |
| Inventory | Complete list of secrets, consumers and purpose: Handover section 5; `.env.prod` snapshot regenerated locally (gitignored) |
| Public-by-design values | Clerk publishable key, Razorpay key id, API URLs are build-time `NEXT_PUBLIC_*` variables — not secrets |

**Repository scan (22-Sep-2026, whole repository excluding build output):** **no live or production credential is committed.**
Matches for live key prefixes are prefix checks, documentation comments, placeholders or vendor SDK source maps.

**Workstation handling:** the infrastructure owner keeps a local `.env.prod` snapshot of production secret values as a
handover artefact; it is git-ignored by an exact rule (`.gitignore`), regenerated from Secret Manager and never mailed or
attached. *Recommended:* store it only in an encrypted location (or drop it once the client team can regenerate it) and
treat any workstation holding it as in scope for disk encryption and screen-lock policy.

**Finding (22-Sep-2026, code scan):** two environment files containing **test-tier** credential values are tracked in git
(`apps/backend/.env.save`, `apps/frontend/.env.server`, last changed June-2026). They hold the Clerk *development*-instance
secret key and webhook secret and Razorpay *test* keys — not production credentials, but the development instance is used by
dev **and** staging. Remediation is gap **G1** (remove from the repository, rotate those test keys, tighten `.gitignore`).

---

## 7. Data retention and deletion

### 7.1 Retention as configured today

| Data | Retention | Mechanism |
|---|---|---|
| User, profile, career, marketplace data | **Indefinite** until account deletion | none scheduled (gap G10) |
| `audit_logs` | Indefinite, immutable | database trigger |
| Application logs | 30 days (`_Default` bucket) | Cloud Logging |
| Cloud admin audit logs | 400 days, locked | Cloud Logging `_Required` |
| Database backups | 14 daily backups + 7 days point-in-time logs | Cloud SQL |
| Deleted storage objects | 7-day soft delete | Cloud Storage |
| Expired plan selections | purged nightly (02:00 UTC job) | `lyftrr-plan-selections-cleanup` |
| Redis caches / state | TTLs: OAuth state 10 min, skills cache 1 h, ROI 24 h, trajectory summary 1 h, derivation 30 days, grounding 7 days, RAG job state 7 days | key TTLs |
| Signed attachment URLs | 15 minutes | expiry |
| Langfuse traces | per Langfuse plan retention | vendor |

### 7.2 Deletion paths

| Path | Effect |
|---|---|
| **Self-service delete** `POST /api/users/me/delete-account` (`DELETE_ACCOUNT_ENABLED`, default on) | **Soft delete**: `account_status=deleted`, `deleted_at`, reason; `USER_DELETED` audit row; Clerk user banned. Personal data remains in the database (gap G10) |
| **Clerk `user.deleted` webhook** | **Hard delete** of the `users` row with cascade (owner account excepted) — the path an admin uses via the Clerk dashboard |
| **Account reset** `DELETE /api/users/me/reset` (`SELF_ACCOUNT_RESET_ENABLED`, default off; on in dev/staging) and admin `DELETE /api/users/:id/reset` | Wipes career and marketplace data across ~30 tables in one transaction; identity row kept |
| **Consent withdrawal** | `consent_records.withdrawn_at`; resume parsing blocked thereafter |

There is **no user-facing data export (DSAR) endpoint** and **no retention schedule** for inactive accounts, messages or
audit data yet (gap G10) — both are DPDP Act 2023 considerations for the client's policy.

---

## 8. Security operations

| Area | Current state |
|---|---|
| Audit trails | `audit_logs` (business events), Cloud Audit Logs (IAM/secret/deploy changes, 400 days), GitHub history, Terraform state versions, Cloud Run revisions |
| Monitoring & alerting | Uptime, 5xx, capacity, job-failure and budget alerts to four recipients — `Lyftrr-Monitoring-and-Disaster-Recovery.md` |
| Incident response | Severity model, triage table, escalation and post-incident record — same document, section 4 |
| Backup & recovery | Daily backups + PITR, versioned state, revision rollback — same document, sections 5–7 |
| Static analysis | CI runs Semgrep (`p/secrets`, `p/security-audit`, `p/owasp-top-ten`, TypeScript and Python rulesets) on every PR and weekly — **non-blocking** by design (gap G3); ESLint and type-check are blocking |
| Dependency management | Single npm lockfile; Python requirements unpinned (gap G3); no automated dependency updates or audit yet |
| Container images | `node:20-alpine`, `python:3.12-slim`; multi-stage builds; run as root inside Cloud Run's sandbox (gap G14) |
| Change control | All code and infrastructure changes via pull request; production deploys only from `main`; Terraform plan reviewed before apply; console changes imported back into Terraform |
| Vulnerability disclosure | `SECURITY.md` is the GitHub template — a real contact and SLA should be added (gap G15) |

---

## 9. Known gaps and recommendations (prioritised)

| # | Gap | Risk | Recommendation | Effort |
|---|---|---|---|---|
| **G1** | Two env files with test-tier secrets tracked in git (`apps/backend/.env.save`, `apps/frontend/.env.server`) | Anyone with repo read access holds the Clerk dev-instance secret + Razorpay test keys (also used by staging) | `git rm` both, add explicit `.gitignore` entries, **rotate** the Clerk development secret/webhook secret and Razorpay test keys, update dev `.env` and staging secrets | small, do now |
| **G2** | No security headers on the API (no HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) | Clickjacking / MIME-sniffing surface on API responses | Add `helmet` (or equivalent) to Express; HSTS can also be set at Cloudflare | small |
| **G3** | Supply chain: no Dependabot/Renovate, no `npm audit` / `pip-audit` in CI, Python dependencies unpinned (`>=` ranges, one GitHub tarball), Semgrep non-blocking | Unnoticed vulnerable dependencies; non-reproducible AI builds | Add Dependabot; pin Python requirements (`pip-compile` lockfile); add `npm audit --audit-level=high` and `pip-audit`; make Semgrep `p/secrets` blocking | medium |
| **G4** | Bull Board falls **open** when `BULL_BOARD_PASSWORD` is unset (`index.ts:403-428`) | Queue dashboard exposed if the secret is ever missing | Fail closed (503) when unset; consider IAM/VPN-only access | small |
| **G5** | Defined limiter categories `auth`, `ai`, `booking` are not applied; legacy auth limiter is in-memory and keys on `x-forwarded-for` | Weaker protection on the most sensitive routes; multi-instance API means in-memory limits do not add up | Apply the Redis limiter to `/api/auth/*`, AI and booking routes; remove the legacy limiter | small |
| **G6** | Rate-limit key is client IP; authenticated users behind one NAT share a bucket | False 429s for teams/offices (observed on dev 22-Sep) | Key authenticated requests on user id, IP only for anonymous routes | small |
| **G7** | Langfuse traces export full prompts without masking; stored in the US | Career data leaves India; if prompts ever gain identifiers they would be traced | Configure the Langfuse `mask` callback (drop or hash free-text fields); confirm plan retention; note in the privacy notice | small |
| **G8** | AI service logs full request bodies (profile snapshots) at INFO; a phone number is logged on one OTP error path (`otp.ts:133`) | Personal data in 30-day logs | Field-level redaction in `request_logging.py`; log a hash instead of the phone | small |
| **G9** | Webhook signature compares for Razorpay/RazorpayX/100ms and the AI internal key are not constant-time; no webhook event de-duplication table | Theoretical timing side-channel; duplicate deliveries handled only by state checks | `crypto.timingSafeEqual` / `hmac.compare_digest`; add a processed-events table keyed on provider event id | small |
| **G10** | Self-service deletion is soft-delete only; no retention schedule; no DSAR export | DPDP Act 2023 obligations (erasure, access) rely on manual work | Define retention policy with the client; scheduled hard-delete/anonymisation N days after soft delete; data-export endpoint | medium (policy + code) |
| **G11** | No application-level encryption of sensitive fields (phone, DOB) | Database-level compromise exposes them in clear | Optional: column-level encryption for phone/DOB, or CMEK for Cloud SQL | medium |
| **G12** | Cloud SQL accepts unencrypted connections inside the VPC (`sslMode: ALLOW_UNENCRYPTED_AND_ENCRYPTED`); Memorystore Basic has no in-transit TLS | Private network is the control today | Set Cloud SQL to require SSL and add `sslmode=require` to the composed URL (Terraform); TLS on Redis needs Standard tier | small / cost |
| **G13** | AI service CORS falls back to `*` with credentials when `CORS_ORIGINS` is empty; FastAPI `/docs` enabled | Mitigated by internal-only ingress | Fail closed on empty origins; disable docs in production | small |
| **G14** | Containers run as root; base images tag-pinned, not digest-pinned | Reduced defence in depth | Add a non-root `USER`; pin digests | small |
| **G15** | `SECURITY.md` template; no quarterly IAM review; backend lead holds project Owner | Governance | Fill in disclosure contact; quarterly IAM review; narrow Owner to Editor + SQL admin when cover period ends | small |
| **G16** | Google-managed certificates on the load balancer cannot renew behind Cloudflare | Expired certificate must never be selected | Remove them before 10-Nov-2026 (tracked) | small |

Items G1, G4, G5, G13 are "fail-open" conditions and should be the first sprint; G2, G7, G8, G9, G14 are one-day fixes;
G3, G10, G11, G12 need a short design discussion with the client.

---

## 10. Compliance notes

- **Applicable regime:** India's Digital Personal Data Protection Act 2023 (users are in India; data at rest in Mumbai).
  Consent is recorded per purpose with notice versioning and withdrawal; deletion and access rights need the G10 work.
- **Data residency exceptions:** Vertex AI Gemini on the `global` endpoint (processing not India-pinned — accepted
  16-Sep-2026); Langfuse (US); Clerk, Postmark, RevenueCat (vendor regions). List these as processors in the privacy notice.
- **Payment data:** card data handled entirely by Razorpay (PCI-DSS); Lyftrr stores only Razorpay identifiers and amounts.
- **Sub-processors:** Google Cloud, Cloudflare, Clerk, Razorpay/RazorpayX, 100ms, Postmark, MSG91, RevenueCat, Zoho Books,
  Langfuse, Exa (web search queries contain role/skill terms, not identities).

---

### Appendix — environment differences that matter for security

| | Dev | Staging | Production |
|---|---|---|---|
| Identity | Clerk development instance (test keys) | same development instance | Clerk production instance |
| Vendor modes | test/sandbox | test/sandbox (mirrors dev since 22-Sep-2026) | test at launch; live keys = vendor wave |
| Database exposure | Cloud SQL public IP with allow-listed addresses | private IP only | private IP only, Cloud SQL Studio only |
| Ingress | Cloudflare → Caddy (VPS) | Cloudflare → LB → Cloud Run | same |
| Self-service account reset | on | on | **off** |
| Email | Postmark token present (dev) | **none** (sends skipped) | Postmark production |
| Secrets | `.env` files on the VPS | Secret Manager `-staging` | Secret Manager |
