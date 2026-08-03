import type { ReactNode } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

export default function RiseLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DashboardTopBar />
      {children}
    </>
  );
}
