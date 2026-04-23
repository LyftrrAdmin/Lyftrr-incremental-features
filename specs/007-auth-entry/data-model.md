# Data Model: Auth Entry

**Branch**: `spec-kit/v2` | **Date**: 2026-04-23

All schema changes use Drizzle ORM migration files. No raw SQL or `drizzle-kit push`.

---

## New Tables

### `oauth_providers`

Stores each OAuth provider linked to a user. A user may have multiple rows (one per
linked provider). The row created at account creation has `is_primary = true`.

```ts
export const oauthProviders = pgTable('oauth_providers', {
  id:          uuid('id').primaryKey().defaultRandom(),
  userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider:    varchar('provider', { length: 20 }).notNull(),  // 'google' | 'linkedin' | 'apple'
  providerId:  varchar('provider_id', { length: 255 }).notNull(),
  email:       varchar('email', { length: 255 }),              // null for Apple relay
  isPrimary:   boolean('is_primary').notNull().default(false),
  linkedAt:    timestamp('linked_at').notNull().defaultNow(),
}, (t) => ({
  uniqueProviderKey: unique().on(t.provider, t.providerId),    // no duplicate provider+id pairs
  uniquePrimaryPerUser: index('idx_oauth_primary_user').on(t.userId, t.isPrimary),
}));
```

**Constraints**:
- `(provider, provider_id)` UNIQUE — prevents duplicate OAuth entries for the same provider account
- `email` is nullable — Apple relay addresses are stored as `null` to avoid cross-provider dedup mismatches
- `is_primary = true` for exactly one row per user (enforced at application layer)

---

### `plan_selections` (ephemeral, Path B)

Stores the in-flight plan selection for Path B users. Deleted on successful sign-in/sign-up
(converted to subscription intent on the upgrade confirmation screen).

```ts
export const planSelections = pgTable('plan_selections', {
  id:          uuid('id').primaryKey().defaultRandom(),
  oauthState:  varchar('oauth_state', { length: 512 }).notNull().unique(), // the CSRF nonce portion
  planTier:    varchar('plan_tier', { length: 20 }).notNull(),             // 'rise' | 'accelerate'
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  expiresAt:   timestamp('expires_at').notNull(),                          // createdAt + 30 minutes
});
```

**Constraints**:
- `oauth_state` UNIQUE — one plan selection per OAuth flow
- `expires_at` enforced at application layer (stale rows cleaned up by a nightly job)

---

## Modified Tables

### `users` — no new columns needed

The `users` table (created in spec 001) already has: `id`, `clerk_id`, `email`, `name`,
`avatar_url`, `user_type`, `created_at`, `updated_at`.

Auth entry adds no new columns to `users`. Provider links live in `oauth_providers`.

### `audit_logs` — no schema change

The `audit_logs` table (created in spec 001) covers all auth events. New event types
added to the `action` enum for this spec:

| Event type | When written |
|---|---|
| `sign_in` | Successful returning-user sign-in |
| `sign_up` | Successful new-user account creation |
| `auth_failure` | Any failed OAuth callback (provider error, state mismatch, rate limit) |
| `account_linked` | Successful provider link via Link Account flow |
| `link_attempted` | Link Account flow initiated (for partial-failure audit trail) |

---

## Entity Relationships

```
users (1) ──── (many) oauth_providers
users (1) ──── (many) audit_logs        [actor_user_id; nullable for auth_failure]
plan_selections (1) ─── (1) oauth_state  [ephemeral; FK not needed — state is the join key]
```

---

## Migration Files

| File | Change |
|---|---|
| `NNNN_create_oauth_providers.sql` | CREATE TABLE oauth_providers |
| `NNNN_create_plan_selections.sql` | CREATE TABLE plan_selections |
| `NNNN_extend_audit_log_action_enum.sql` | ALTER TYPE to add new action values |
