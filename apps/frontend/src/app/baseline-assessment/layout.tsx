import type { ReactNode } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

export default function BaselineAssessmentLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DashboardTopBar hideNav />
      {children}
    </>
  );
}
