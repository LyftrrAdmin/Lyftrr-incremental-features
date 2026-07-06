import { config } from '@/config';

/** Where an admin always lands — never a riser/lifter screen. Keep in sync with proxy.ts. */
export const ADMIN_HOME_URL = '/admin/verification';

/**
 * Single source of truth for "where does a signed-in user land". Every auth success
 * path (password, OTP, 2FA, forgot-password, OAuth, the /auth guard, the landing-page
 * menu) must call this instead of hardcoding a path — that duplication is what caused
 * multiple call sites to keep sending users to the retired /dashboard page after the
 * high-fidelity dashboard shipped.
 *
 * `isAdmin` reads `publicMetadata.isAdmin` (client-readable, unlike privateMetadata) —
 * an admin always goes to the admin screens, never the riser/lifter product surface.
 * proxy.ts enforces this same rule server-side on every request as the authoritative
 * backstop, so even a stale client-side redirect can't land an admin on /dashboard*.
 */
export function getPostAuthRedirect(onboardingComplete: unknown, isAdmin?: unknown): string {
  if (isAdmin === true) return ADMIN_HOME_URL;
  return onboardingComplete ? config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL : '/onboarding';
}
