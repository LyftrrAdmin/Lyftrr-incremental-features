'use client';

import { useParams } from 'next/navigation';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { SessionCompletedHero } from '@/components/ui/SessionCompletedHero';

export default function LifterSessionCompletedDetailPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? '';

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <LifterTopBar />
      <SessionCompletedHero sessionId={sessionId} role="lifter" homeHref="/dashboard-lifter" />
    </div>
  );
}
