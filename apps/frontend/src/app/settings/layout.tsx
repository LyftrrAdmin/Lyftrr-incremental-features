import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { SettingsSidebar } from '@/components/settings/SettingsSidebar';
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

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${inter.variable} ${montserrat.variable}`}>
      <DashboardShell>
        <div className="flex h-full">
          <SettingsSidebar />
          <div className="min-w-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      </DashboardShell>
    </div>
  );
}
