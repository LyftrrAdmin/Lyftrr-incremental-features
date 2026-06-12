import type { ReactNode } from 'react';
import { DashboardSidebar } from './DashboardSidebar';

interface DashboardShellProps {
  children: ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  return (
    <div className="relative h-screen w-full">
      <DashboardSidebar />
      <main className="absolute left-[205px] right-0 top-0 h-full overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
