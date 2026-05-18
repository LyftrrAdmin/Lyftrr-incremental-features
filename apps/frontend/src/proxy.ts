// eslint-disable-next-line no-restricted-imports
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { config as appConfig } from '@/config';

const isPublicRoute = createRouteMatcher([
  '/',                // landing page — must be publicly accessible (spec 007)
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/auth(.*)',        // OAuth provider selection, error, link-account screens
  '/onboarding(.*)',
  '/sso-callback(.*)',
  '/status',          // system health / db-status page — no auth required
  '/api(.*)',
  '/_next(.*)',
  '/favicon.ico',
]);

export default clerkMiddleware(async (auth, request) => {
  // Public routes pass through without any auth check
  if (isPublicRoute(request)) return NextResponse.next();

  const { userId, sessionClaims } = await auth();

  if (!userId) {
    // Send unauthenticated users to our custom auth page (not Clerk's hosted UI)
    const authUrl = new URL('/auth', request.url);
    authUrl.searchParams.set('redirect_url', request.url);
    return NextResponse.redirect(authUrl);
  }

  let onboardingComplete = (sessionClaims?.publicMetadata as Record<string, unknown> | undefined)?.onboardingComplete;

  // JWT public metadata may lag behind by up to 60s after onboarding completes.
  // Fall back to a direct Clerk API check so newly-onboarded users aren't blocked.
  if (!onboardingComplete) {
    try {
      const { createClerkClient } = await import('@clerk/backend');
      const clerkAdmin = createClerkClient({ secretKey: appConfig.CLERK_SECRET_KEY });
      const user = await clerkAdmin.users.getUser(userId);
      onboardingComplete = (user.publicMetadata as Record<string, unknown>)?.onboardingComplete;
      // Admins bypass onboarding — they never go through the user onboarding flow
      if ((user.privateMetadata as Record<string, unknown>)?.role === 'admin') {
        return NextResponse.next();
      }
    } catch {
      // If the API call fails, fall through to the redirect
    }
  }

  if (!onboardingComplete) {
    return NextResponse.redirect(new URL('/onboarding', request.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    // Run on all routes except Next.js internals and static files
    '/((?!_next/static|_next/image|_next/webpack-hmr|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|woff2?|ttf|ico)).*)',
  ],
};
