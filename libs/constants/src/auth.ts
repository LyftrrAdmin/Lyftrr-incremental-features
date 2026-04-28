export const OAUTH_PROVIDERS = ['google', 'linkedin', 'apple'] as const;
export type OAuthProvider = typeof OAUTH_PROVIDERS[number];

export const PLAN_TIERS = ['discover', 'rise', 'accelerate'] as const;
export type PlanTier = typeof PLAN_TIERS[number];

export const REDIRECT_PATHS = {
  ONBOARDING:   '/onboarding',
  HOME:         '/home',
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
