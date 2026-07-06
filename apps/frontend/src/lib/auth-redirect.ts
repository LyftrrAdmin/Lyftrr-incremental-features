import { config } from '@/config';

/**
 * Single source of truth for "where does a signed-in user land". Every auth success
 * path (password, OTP, 2FA, forgot-password, OAuth, the /auth guard, the landing-page
 * menu) must call this instead of hardcoding a path — that duplication is what caused
 * multiple call sites to keep sending users to the retired /dashboard page after the
 * high-fidelity dashboard shipped.
 */
export function getPostAuthRedirect(onboardingComplete: unknown): string {
  return onboardingComplete ? config.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL : '/onboarding';
}
