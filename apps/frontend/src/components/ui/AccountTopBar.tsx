'use client';

import { Suspense } from 'react';
import { useTopBarRole } from '@/lib/topbar-role';
import { DashboardTopBar } from './DashboardTopBar';
import { LifterTopBar } from './LifterTopBar';

function AccountTopBarInner() {
  const { isLifter } = useTopBarRole();
  return isLifter ? <LifterTopBar /> : <DashboardTopBar />;
}

/**
 * Picks the correct topbar for whoever is actually signed in. For routes reachable by
 * both Risers and Lifters at the same URL (the settings-* family, refer-and-earn,
 * invite-friends) the page itself can't hardcode a role the way dashboard-lifter/* or
 * the riser dashboard can, and this app has no persisted "current role" for a dual-role
 * ('both') user (route = role is the norm) — so this reads it off the link that got the
 * user here (?role=lifter|riser, set by LifterTopBar/DashboardTopBar's own links into
 * this family), falling back to the signed-in user's Clerk userType when absent. A
 * 'both' user with no role param defaults to the Riser topbar, matching
 * getPostAuthRedirect's default. See useTopBarRole in @/lib/topbar-role.
 */
export function AccountTopBar() {
  return (
    <Suspense fallback={null}>
      <AccountTopBarInner />
    </Suspense>
  );
}
