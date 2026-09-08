// eslint-disable-next-line no-restricted-imports
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { config as appConfig } from '@/config';
import { ADMIN_HOME_URL, LIFTER_HOME_URL, RISER_HOME_URL, getPostAuthRedirect } from '@/lib/auth-redirect';

const isPublicRoute = createRouteMatcher([
  '/',                // landing page — must be publicly accessible (spec 007)
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/auth(.*)',        // OAuth provider selection, error, link-account screens
  '/sso-callback(.*)',
  '/r/(.*)',          // referral link redirector — clicked by signed-out visitors
  '/status',          // system health / db-status page — no auth required
  '/terms(.*)',       // legal pages — linked from the pre-auth Register screen
  '/privacy(.*)',
  '/dpdpa(.*)',
  '/product(.*)',     // landing-page footer marketing pages (Discover, Rise, For a Riser/Lifter, Roadmap)
  '/about(.*)',       // landing-page footer Company pages (Coming Soon placeholders)
  '/blog(.*)',
  '/careers(.*)',
  '/contact(.*)',
  '/api(.*)',
  '/_next(.*)',
  '/favicon.ico',
]);

// Pages that only make sense for a Riser (or a "both" user acting as one) — a pure
// Lifter landing here is always a routing bug (a stale post-login redirect, a
// hand-typed URL, an old bookmark), never a legitimate visit. Kept as an explicit
// list rather than a blanket rule, matched against known pages that already had
// their own client-side riser_only/isLifter guard — see the e2e bug writeup this
// list was extracted from for the full inventory.
// NOTE: /connect-lifter was removed from this list — it's no longer Riser-only.
// The page now legitimately serves Lifters too (a "Risers" discovery tab,
// alongside the original Riser-facing "Lifters" tab); its own client-side guard
// already correctly blocks a Lifter from the Lifters-tab content specifically.
const isRiserOnlyRoute = createRouteMatcher([
  // Exact match + a slash-prefixed wildcard, not '/dashboard(.*)': that
  // pattern's bare (.*) suffix has no separator requirement, so it would also
  // match '/dashboardlifter', '/dashboardrise' and '/dashboardprofile' (same
  // class of bug '/connect' below is already guarding against).
  '/dashboard',
  '/dashboard/(.*)',
  '/rise(.*)',
  // Split into an exact match + a slash-prefixed wildcard rather than
  // '/connect(.*)': that pattern's bare (.*) suffix has no separator
  // requirement, so it also matches '/connect-lifter' (a different,
  // unrelated route) — the exact regression this route list exists to
  // avoid. '/connect/(.*)' only matches real sub-paths of /connect.
  '/connect',
  '/connect/(.*)',
  '/roi(.*)',
  '/stage-details(.*)',
  '/edit-roadmap(.*)',
  '/change-career-goal',
]);

// Mirror of the above for the one Lifter-only page — a pure Riser (not "both")
// landing here is the reciprocal routing bug.
const isLifterOnlyRoute = createRouteMatcher(['/dashboardlifter(.*)']);

export default clerkMiddleware(async (auth, request) => {
  // Public routes pass through without any auth check
  if (isPublicRoute(request)) return NextResponse.next();

  const { userId, sessionClaims } = await auth();

  if (!userId) {
    // Send unauthenticated users to our custom auth page (not Clerk's hosted UI).
    // Built from appConfig.NEXT_PUBLIC_APP_URL, not request.url (DRIFT-045): behind
    // this project's reverse proxy (without trusted forwarded headers), request.url's
    // origin can resolve to the server's own internal container hostname/port rather
    // than the real public site — every redirect in this file uses the same explicit
    // base for that reason. The embedded redirect_url query value is a relative path
    // regardless (Clerk's own convention — RedirectUrlProp accepts "Full URL or path").
    const authUrl = new URL('/auth', appConfig.NEXT_PUBLIC_APP_URL);
    authUrl.searchParams.set('redirect_url', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(authUrl);
  }

  // Admins never see the riser/lifter product surface — always the admin screens,
  // never onboarding, never /dashboard*. This is the authoritative, server-side
  // enforcement of that rule (see CLAUDE.md "Admin Routing Invariant"): even a stale
  // client-side redirect or a hand-typed URL can't land an admin outside /admin.
  //
  // This Clerk instance's session token has NO publicMetadata claim at all (verified
  // by decoding a live token — claims are azp/exp/fva/iat/iss/jti/nbf/pla/plan/sid/
  // sts/sub/userId/userType/v, nothing metadata-shaped), so `sessionClaims.publicMetadata`
  // below is ALWAYS undefined and this always falls through to the live Backend API
  // fetch — that fetch is the real check, not a rare fallback. Do not assume the fast
  // path here actually fires; if a custom JWT template ever adds a publicMetadata
  // claim, this still works unchanged since undefined just means "check below instead".
  const fastIsAdmin = (sessionClaims?.publicMetadata as Record<string, unknown> | undefined)?.isAdmin === true;
  if (fastIsAdmin) {
    if (!request.nextUrl.pathname.startsWith('/admin')) {
      return NextResponse.redirect(new URL(ADMIN_HOME_URL, appConfig.NEXT_PUBLIC_APP_URL));
    }
    return NextResponse.next();
  }

  let onboardingComplete = (sessionClaims?.publicMetadata as Record<string, unknown> | undefined)?.onboardingComplete;
  let userType = (sessionClaims?.publicMetadata as Record<string, unknown> | undefined)?.userType;
  let onboardingPhase = (sessionClaims?.publicMetadata as Record<string, unknown> | undefined)?.onboarding_phase;

  // JWT public metadata may lag behind by up to 60s after onboarding completes.
  // Fall back to a direct Clerk API check so newly-onboarded users aren't blocked.
  // (In practice this branch always runs — see the comment above.)
  if (!onboardingComplete) {
    try {
      const { createClerkClient } = await import('@clerk/backend');
      const clerkAdmin = createClerkClient({ secretKey: appConfig.CLERK_SECRET_KEY });
      const user = await clerkAdmin.users.getUser(userId);
      onboardingComplete = (user.publicMetadata as Record<string, unknown>)?.onboardingComplete;
      userType = (user.publicMetadata as Record<string, unknown>)?.userType;
      onboardingPhase = (user.publicMetadata as Record<string, unknown>)?.onboarding_phase;

      // Two admin conventions coexist — current (publicMetadata.isAdmin, DB-synced)
      // and legacy (privateMetadata.role). Either qualifies; both route the same way.
      const isAdmin =
        (user.publicMetadata as Record<string, unknown>)?.isAdmin === true ||
        (user.privateMetadata as Record<string, unknown>)?.role === 'admin';
      if (isAdmin) {
        if (!request.nextUrl.pathname.startsWith('/admin')) {
          return NextResponse.redirect(new URL(ADMIN_HOME_URL, appConfig.NEXT_PUBLIC_APP_URL));
        }
        return NextResponse.next();
      }
    } catch {
      // If the API call fails, fall through to the redirect
    }
  }

  const isOnboardingRoute = request.nextUrl.pathname.startsWith('/onboarding');

  if (!onboardingComplete) {
    // Not yet onboarded — let them stay on/reach the wizard; force everything else back to it.
    if (!isOnboardingRoute) {
      return NextResponse.redirect(new URL('/onboarding', appConfig.NEXT_PUBLIC_APP_URL));
    }
    // A "both" account that already finished its riser phase must not be able to
    // re-enter and resubmit the riser wizard while doing its lifter phase —
    // onboardingComplete only flips true once BOTH phases are done, so this phase
    // flag (set once by completeBothRiserPhase, read here) is the only signal that
    // distinguishes "riser phase already done" from "nothing done yet".
    if (onboardingPhase === 'both_lifter_phase' && request.nextUrl.pathname.startsWith('/onboarding/riser')) {
      return NextResponse.redirect(new URL('/onboarding/lifter/step-1', appConfig.NEXT_PUBLIC_APP_URL));
    }
  } else if (isOnboardingRoute) {
    // Already onboarded — every /onboarding/** page is a pre-completion wizard/status
    // screen with no legitimate reason to be freshly reached again; never let a
    // completed user re-enter it and resubmit over their existing profile.
    //
    // Exception: an already-onboarded single-role account that just started
    // "Add a Role" (/settings-add-role) — POST /api/users/:id/role sets this
    // phase flag the moment it merges the DB role, specifically so this guard
    // can let them into the *other* role's onboarding subtree instead of
    // bouncing them straight back to their existing dashboard. Cleared by
    // setOnboardingComplete once that role's onboarding actually finishes, so
    // this exception only ever applies while it's genuinely in progress.
    const isAddingLifterRole =
      onboardingPhase === 'adding_lifter_role' && request.nextUrl.pathname.startsWith('/onboarding/lifter');
    const isAddingRiserRole =
      onboardingPhase === 'adding_riser_role' && request.nextUrl.pathname.startsWith('/onboarding/riser');
    if (!isAddingLifterRole && !isAddingRiserRole) {
      return NextResponse.redirect(new URL(getPostAuthRedirect(onboardingComplete, false, userType), appConfig.NEXT_PUBLIC_APP_URL));
    }
  }

  // Server-side backstop for the Riser/Lifter equivalent of the Admin Routing
  // Invariant above — same idea, same live-fetched `userType` (no extra API call,
  // this reuses the fetch that already ran above for every request), just for the
  // other two roles. "both" users pass both checks since they're allowed on either
  // side. This is what stops a client-side routing bug (e.g. a login redirect
  // hardcoding the Riser dashboard) from actually landing a Lifter there — it now
  // gets corrected before the page ever renders, not after.
  if (isRiserOnlyRoute(request) && userType === 'lifter') {
    return NextResponse.redirect(new URL(LIFTER_HOME_URL, appConfig.NEXT_PUBLIC_APP_URL));
  }
  if (isLifterOnlyRoute(request) && userType !== 'lifter' && userType !== 'both') {
    return NextResponse.redirect(new URL(RISER_HOME_URL, appConfig.NEXT_PUBLIC_APP_URL));
  }

  // /dashboardsubscriptionuser is a retired route (renamed to /dashboard — QA
  // flagged the old name as an exposed implementation detail on a free account)
  // kept around only so old links/bookmarks/nav entries don't 404 — it must never
  // render its own stale content, so redirect at the route level, before the page
  // ever loads, instead of touching the page component. Reuses the exact same
  // decision getPostAuthRedirect makes client-side, so the two can't drift.
  if (request.nextUrl.pathname === '/dashboardsubscriptionuser') {
    const dest = getPostAuthRedirect(onboardingComplete, false, userType);
    return NextResponse.redirect(new URL(dest, appConfig.NEXT_PUBLIC_APP_URL));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    // Run on all routes except Next.js internals and static files
    '/((?!_next/static|_next/image|_next/webpack-hmr|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|woff2?|ttf|ico|mp4|webm)).*)',
  ],
};
