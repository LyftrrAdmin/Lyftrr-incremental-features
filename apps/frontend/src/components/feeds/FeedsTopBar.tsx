'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterTopBar } from '@/components/ui/LifterTopBar';

/**
 * Feeds is shared by Risers and Lifters, so the header must match the viewer's role - otherwise a Lifter
 * would get the Riser menu (and its Dashboard link would bounce them). Same rule as /connect-lifter:
 * an explicit ?role= wins (LifterTopBar's Feeds link sets ?role=lifter, which matters for dual-role
 * "both" accounts); otherwise Clerk's userType decides ('both' defaults to Riser).
 */
function RoleAwareTopBar() {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const roleParam = searchParams.get('role');
  const isLifter =
    roleParam === 'lifter' ? true :
    roleParam === 'riser' ? false :
    (user?.publicMetadata?.userType as string | undefined) === 'lifter';
  return isLifter ? <LifterTopBar /> : <DashboardTopBar />;
}

export function FeedsTopBar() {
  return (
    <Suspense fallback={<DashboardTopBar />}>
      <RoleAwareTopBar />
    </Suspense>
  );
}
