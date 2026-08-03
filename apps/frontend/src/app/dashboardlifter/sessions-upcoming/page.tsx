import { Suspense } from 'react';
import { MySessionsPage } from '@/components/ui/MySessionsPage';

export default function LifterSessionsUpcomingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-dash-header-bg">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      }
    >
      <MySessionsPage initialTab="Upcoming" role="lifter" />
    </Suspense>
  );
}
