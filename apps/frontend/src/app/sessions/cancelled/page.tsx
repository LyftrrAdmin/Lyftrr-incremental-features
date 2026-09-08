import { Suspense } from 'react';
import { MySessionsPage } from '@/components/ui/MySessionsPage';

export default function SessionCancelledPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-dash-header-bg">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      }
    >
      <MySessionsPage initialTab="Cancelled" role="riser" />
    </Suspense>
  );
}
