'use client';

import Link from 'next/link';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';

// Root-level not-found boundary — Next.js renders this for any unmatched
// route app-wide instead of its bare, unbranded default 404. Deliberately
// doesn't reuse DashboardTopBar/LifterTopBar/AdminTopBar: this page can be
// reached by a signed-out visitor (a stale bookmark, a mistyped URL) who has
// no role for those to render around.
export default function NotFound() {
  const { isSignedIn, user } = useUser();
  const homeHref = isSignedIn ? getPostAuthRedirectForUser(user) : '/';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--color-base)] px-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-8 w-auto object-contain" />
      <div className="flex flex-col gap-2">
        <h1 className="font-outfit text-2xl font-semibold text-text-primary">Page not found</h1>
        <p className="font-outfit text-sm text-text-secondary">
          The page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
      </div>
      <Link
        href={homeHref}
        className="brand-gradient-bg rounded-lg px-6 py-2.5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90"
      >
        {isSignedIn ? 'Go to Dashboard' : 'Go home'}
      </Link>
    </div>
  );
}
