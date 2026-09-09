'use client';

import { useParams } from 'next/navigation';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { SessionCompletedHero } from '@/components/ui/SessionCompletedHero';

export default function SessionCompletedPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? '';

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />
      <SessionCompletedHero sessionId={sessionId} role="riser" homeHref={RISER_HOME_URL} />
    </div>
  );
}
