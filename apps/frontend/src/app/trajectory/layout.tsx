import { AppTopBar } from '@/components/ui/AppTopBar';
import type { ReactNode } from 'react';

export default function TrajectoryLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-base">
      <AppTopBar hideNav />
      <main className="flex-1 flex flex-col">{children}</main>
    </div>
  );
}
