import { config } from '@/config';
import { REDIRECT_PATHS } from '@lyftrr/constants';

/** Where an admin always lands — never a riser/lifter screen. Keep in sync with proxy.ts. */
export const ADMIN_HOME_URL = '/admin/verification';

/**
 * Where a Lifter lands post-auth — never the Riser dashboard. Sourced from
 * @lyftrr/constants so the backend (routing.service.ts, link-confirm.ts, the
 * AuthCallbackOutcome contract) can never drift from this value the way it
 * once did when everyone inlined their own copy of the path.
 */
export const LIFTER_HOME_URL: string = REDIRECT_PATHS.LIFTER_HOME;

/** Where a Riser lands — same value getPostAuthRedirect falls through to by default. */
export const RISER_HOME_URL: string = REDIRECT_PATHS.RISER_HOME;

/**
 * The Riser roadmap ("Rise") page. Sourced from @lyftrr/constants so every nav
 * link, post-checkout/post-refine/post-generation redirect, and topbar/sidebar
 * active-route matcher references one value instead of each inlining its own
 * copy of the path.
 */
export const RISE_HOME_URL: string = REDIRECT_PATHS.RISE;

/**
 * Single source of truth for "where does a signed-in user land". Every auth success
 * path (password, OTP, 2FA, forgot-password, OAuth, the /auth guard, the landing-page
 * menu) must call this instead of hardcoding a path — that duplication is what caused
 * multiple call sites to keep sending users to the retired /dashboard page after the
 * high-fidelity dashboard shipped, and later what sent Lifters to the Riser dashboard.
 *
 * `isAdmin`/`userType` read `publicMetadata.isAdmin`/`publicMetadata.userType`
 * (client-readable, unlike privateMetadata) — an admin always goes to the admin
 * screens, a Lifter to their own home, never the other role's dashboard. proxy.ts
 * enforces the admin half of this server-side on every request as the authoritative
 * backstop, so even a stale client-side redirect can't land an admin on /dashboard*.
 */
export function getPostAuthRedirect(
  onboardingComplete: unknown,
  isAdmin?: unknown,
  userType?: unknown,
): string {
  if (isAdmin === true) return ADMIN_HOME_URL;
  if (!onboardingComplete) return '/onboarding';
  if (userType === 'lifter') return LIFTER_HOME_URL;
  return config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL;
}
