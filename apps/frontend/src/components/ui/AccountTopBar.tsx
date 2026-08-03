'use client';

import { useUser } from '@/lib/clerk-react';
import { DashboardTopBar } from './DashboardTopBar';
import { LifterTopBar } from './LifterTopBar';

/**
 * Picks the correct topbar for whoever is actually signed in. For routes reachable by
 * both Risers and Lifters at the same URL (the settings-* family, refer-and-earn,
 * invite-friends) the page itself can't hardcode a role the way dashboardlifter/* or
 * dashboardsubscriptionuser can — so this reads the signed-in user directly, same
 * source DashboardSidebar already uses (`publicMetadata.userType`). A 'both' user
 * defaults to the Riser topbar, matching getPostAuthRedirect's default.
 */
export function AccountTopBar() {
  const { user } = useUser();
  if (user?.publicMetadata?.userType === 'lifter') return <LifterTopBar />;
  return <DashboardTopBar />;
}
