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
 * The account-menu "Settings" destination for both topbars (DashboardTopBar, LifterTopBar).
 * One shared constant so the two never drift to different pages again.
 */
export const SETTINGS_HOME_URL = '/settings/profile';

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

type ClerkUserLike = { publicMetadata?: Record<string, unknown> | null } | null | undefined;

/**
 * Reads the three getPostAuthRedirect() fields off a Clerk user object and returns
 * the destination in one call. Every auth-completion call site (password, 2FA, OTP,
 * forgot-password, OAuth) needs this exact same extraction right after `setActive()` —
 * centralizing it here is what stops a call site from silently reverting to a
 * hardcoded literal, which is exactly how Lifters kept ending up on the Riser
 * dashboard (see getPostAuthRedirect's own doc comment above).
 *
 * Pass the live user explicitly where you already have one (e.g. `useUser()`'s
 * `user`, or `useClerk()`'s `clerk.user`). Omit it only in a plain event handler
 * with no reactive user value in scope — it then falls back to the global
 * `window.Clerk.user`, which is already populated synchronously by the time
 * `setActive()` resolves.
 */
export function getPostAuthRedirectForUser(user?: ClerkUserLike): string {
  const clerkUser =
    user ?? (globalThis as { Clerk?: { user?: ClerkUserLike } }).Clerk?.user;
  const publicMetadata = clerkUser?.publicMetadata ?? undefined;
  return getPostAuthRedirect(
    publicMetadata?.['onboardingComplete'],
    publicMetadata?.['isAdmin'],
    publicMetadata?.['userType'],
  );
}
