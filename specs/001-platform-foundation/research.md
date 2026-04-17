# Research: Platform Foundation

**Branch**: `001-platform-foundation` | **Date**: 2026-04-17

---

## Decision 1: Structured Logging Library

**Decision**: `pino` + `pino-http` for Express structured logging.

**Rationale**: pino is the fastest Node.js logger (4-5x faster than winston), outputs
natively as JSON (machine-readable), and `pino-http` is a one-line Express middleware
integration that auto-attaches request ID, method, path, status, and response time to
every log line. Aligns with constitution Principle XIV (observability on all routes).

**Alternatives considered**:
- `winston`: More configurable but slower, requires manual JSON transport setup.
- `morgan`: HTTP-only, no structured output, no custom field support.

---

## Decision 2: Redis-Backed Rate Limiting Library

**Decision**: `rate-limiter-flexible` with Redis backend.

**Rationale**: `rate-limiter-flexible` is the most battle-tested Node.js rate limiting
library with native Redis support. Supports per-route configuration, sliding window
algorithm, and returns precise `msBeforeNext` values for the `Retry-After` header.
Works directly with the same ioredis/Upstash connection used by BullMQ — no second
Redis client needed.

**Alternatives considered**:
- `express-rate-limit` with `rate-limit-redis`: Simpler but less precise, fixed window
  only, and the Redis store is a separate package with more overhead.
- Custom implementation: No justification when a maintained library exists.

---

## Decision 3: Design Token Linting — ESLint + Stylelint

**Decision**: `eslint-plugin-no-restricted-syntax` (custom rule) for TSX/JS + `stylelint`
with a custom `declaration-property-value-no-unknown` disallow list for CSS/SCSS.

**Rationale**:
- For TSX components: a custom ESLint rule using `no-restricted-syntax` with AST
  selectors can flag any JSX `className` or `style` prop containing raw hex values,
  px/rem literals that aren't token references, or raw font family strings.
- For CSS: Stylelint with a `declaration-property-value-disallowed-list` rule blocks
  specific raw values and a custom plugin can enforce that only CSS custom property
  references (`var(--token-name)`) are used for colours and spacing.

**Alternatives considered**:
- Manual code review only: Unreliable, not scalable, misses violations.
- CI-only grep: Catches violations too late (after commit), not in IDE.

---

## Decision 4: Drizzle ORM Migration Strategy

**Decision**: Drizzle Kit (`drizzle-kit generate` + `drizzle-kit migrate`) with
PostgreSQL trigger for audit_logs append-only enforcement.

**Rationale**: Drizzle Kit generates SQL migration files from schema definitions.
The audit_logs trigger cannot be expressed in Drizzle's TypeScript schema DSL,
so it will be added as a raw SQL migration file alongside the Drizzle-generated
files. This is explicitly permitted by constitution Principle VII for cases where
the ORM lacks native support.

**PostgreSQL trigger pattern**:
```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: UPDATE and DELETE are not permitted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();
```

**Alternatives considered**:
- Row-level security (RLS): Effective but requires role separation; adds complexity
  for Sprint 1 before roles are fully defined.
- Application-level guard: Weaker — bypassable via direct DB access; rejected per
  SOC 2 requirements.

---

## Decision 5: NX Monorepo Shared Library Setup

**Decision**: NX `@nx/js` library generator for `libs/types`, `libs/constants`,
and `libs/auth`.

**Rationale**: The monorepo already uses NX. Using `nx g @nx/js:library` creates
properly configured TypeScript libraries with build targets, test setup, and path
aliases (`@lyftrr/types`, `@lyftrr/constants`, `@lyftrr/auth`) that both
`apps/frontend` and `apps/backend` can import cleanly.

**Path alias configuration** (tsconfig.base.json):
```json
{
  "paths": {
    "@lyftrr/types": ["libs/types/src/index.ts"],
    "@lyftrr/constants": ["libs/constants/src/index.ts"],
    "@lyftrr/auth": ["libs/auth/src/index.ts"]
  }
}
```

**Alternatives considered**:
- Plain `libs/` folder without NX library: Works but loses build caching, test
  isolation, and affected-graph tracking.

---

## Decision 6: Tailwind 4 Design Token Architecture

**Decision**: CSS custom properties defined in `globals.css` under `:root`, mapped
to Tailwind 4 utility classes via `@theme` block in `tailwind.config.ts`.

**Tailwind 4 approach** (breaking change from v3):
```css
/* globals.css */
:root {
  --color-base: #121212;
  --color-card: #1c1c1e;
  --color-elevated: #2c2c2e;
  --color-accent-cyan: #4ECDC4;
  /* ... */
}
```
```ts
// tailwind.config.ts — Tailwind 4 @theme syntax
export default {
  theme: {
    extend: {
      colors: {
        base: 'var(--color-base)',
        card: 'var(--color-card)',
        'accent-cyan': 'var(--color-accent-cyan)',
        // ...
      }
    }
  }
}
```

**Rationale**: Defining tokens as CSS custom properties enables runtime theming
(swap values without rebuild). Tailwind 4 maps them to utility classes (`bg-card`,
`text-accent-cyan`). The Stylelint rule then disallows any hardcoded values,
enforcing token-only usage.

**Alternatives considered**:
- Hardcoded values in Tailwind config: No runtime theming, no enforcement path.
- CSS Modules only: Loses Tailwind utility ergonomics.

---

## Decision 7: Auth Adapter Pattern

**Decision**: Interface-first adapter in `libs/auth/src/adapter.ts` with a
Clerk implementation and a stub/mock implementation for testing.

**Pattern**:
```ts
export interface AuthAdapter {
  getCurrentUser(request: Request): Promise<AuthUser | null>;
  verifyToken(token: string): Promise<AuthUser | null>;
  getSession(request: Request): Promise<Session | null>;
}
```

**Rationale**: Programming to an interface means switching from Clerk to custom JWT
is a matter of writing a new implementation class — zero changes to feature code.
The stub implementation enables unit testing without Clerk dependency.

---

## Decision 8: Config Module Pattern

**Decision**: Single validated config object per app, using `zod` to parse and
validate `process.env` at startup. App crashes with a clear error if required
env vars are missing.

**Pattern**:
```ts
// apps/backend/src/config.ts
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string(),
  CLERK_SECRET_KEY: z.string(),
  PORT: z.coerce.number().default(3001),
});

export const config = schema.parse(process.env);
```

**Rationale**: Zod validation at startup gives a fast-fail on misconfiguration before
any requests are served. ESLint rule blocks `process.env` access anywhere except
`config.ts`.
