import { DashboardShell } from '@/components/dashboard/DashboardShell';
import type { ReactNode } from 'react';
import { Inter, Montserrat } from 'next/font/google';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-dash-body',
});

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-dash-display',
});

export default function DashboardProfileLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${inter.variable} ${montserrat.variable}`}>
      <DashboardShell>{children}</DashboardShell>
    </div>
  );
}
