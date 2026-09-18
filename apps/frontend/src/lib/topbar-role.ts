'use client';

import { useSearchParams } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';

/**
 * Resolves which role/topbar variant to render on a page reachable by both
 * Risers and Lifters at one URL (the settings-* family, refer-and-earn,
 * invite-friends). This app has no persisted "current role" for a dual-role
 * ('both') user — route = role is the norm — so shared pages instead read it
 * off the link that got them here (?role=lifter|riser), falling back to
 * Clerk's userType when the param is absent (matches getPostAuthRedirect's
 * riser-first default).
 */
export function useTopBarRole() {
  const searchParams = useSearchParams();
  const { user } = useUser();
  const roleParam = searchParams.get('role');
  const isLifter =
    roleParam === 'lifter'
      ? true
      : roleParam === 'riser'
        ? false
        : (user?.publicMetadata?.userType as string | undefined) === 'lifter';
  return { isLifter };
}
