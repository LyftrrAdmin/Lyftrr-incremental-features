export const OAUTH_PROVIDERS = ['google', 'linkedin', 'apple'] as const;
export type OAuthProvider = typeof OAUTH_PROVIDERS[number];

export const PLAN_TIERS = ['discover', 'rise', 'accelerate'] as const;
export type PlanTier = typeof PLAN_TIERS[number];

/**
 * Ordinal rank for comparing plan tiers (higher = more capable/expensive).
 * Single source of truth for tier comparisons — e.g. detecting a genuine
 * upgrade vs. a same-tier renewal or a downgrade during billing. Reuse this
 * instead of re-deriving `PLAN_TIERS.indexOf(...)` inline at call sites.
 */
export function planTierRank(tier: PlanTier): number {
  return PLAN_TIERS.indexOf(tier);
}

/**
 * Per-tier feature limits. Single source of truth for tier gating so the
 * numbers (sourced from the product spec) live in one place rather than as
 * magic values scattered across routes.
 *
 * Convention: `null` = unlimited (matches `plans.session_limit`).
 */
export const PLAN_LIMITS: Record<
  PlanTier,
  { pulseInsightsPerWeek: number | null }
> = {
  discover:   { pulseInsightsPerWeek: 0 },
  rise:       { pulseInsightsPerWeek: 3 },
  accelerate: { pulseInsightsPerWeek: null }, // unlimited
} as const;

// Single source of truth for "where does a signed-in user land" — every call
// site (frontend auth-redirect.ts, backend routing.service.ts/link-confirm.ts,
// the AuthCallbackOutcome contract in libs/types) must reference these instead
// of inlining a literal path. That duplication is exactly what let RISER_HOME
// and LIFTER_HOME drift to a retired page (/home) and the wrong role's
// dashboard independently in three different files.
export const REDIRECT_PATHS = {
  ONBOARDING:   '/onboarding',
  RISER_HOME:   '/dashboardsubscriptionuser',
  LIFTER_HOME:  '/dashboardlifter',
  RISE:         '/rise',
  LINK_ACCOUNT: '/auth/link-account',
  AUTH_ERROR:   '/auth/error',
  UPGRADE:      '/upgrade',
  SIGN_OUT:     '/',
} as const;

// Auth endpoints: 5 req/min/IP (FR-019 — uniform across all /api/auth/* routes)
export const RATE_LIMIT_WINDOWS = {
  AUTH_REQUESTS_PER_MINUTE: 5,
  AUTH_WINDOW_MS: 60_000,
  LINK_CONFIRM_REQUESTS_PER_MINUTE: 3,
} as const;
