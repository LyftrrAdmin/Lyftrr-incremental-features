'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Redirects away as soon as `shouldRedirect` becomes true — for pages that should
 * only ever be reached by one role, in case an upstream bug (a stale post-login
 * redirect, a hand-typed URL, a stale bookmark) lands the wrong role here anyway.
 * `router.replace` doesn't block the current render, so the caller's own render
 * path should still show a neutral "Redirecting…" state for the brief window
 * before this effect fires.
 */
export function useRedirectAwayIfWrongRole(shouldRedirect: boolean, destination: string): void {
  const router = useRouter();
  useEffect(() => {
    if (shouldRedirect) router.replace(destination);
  }, [shouldRedirect, destination, router]);
}
