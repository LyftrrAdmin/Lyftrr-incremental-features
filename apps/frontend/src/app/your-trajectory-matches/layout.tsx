import type { ReactNode } from 'react';
import { Outfit, Urbanist } from 'next/font/google';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-outfit',
});

const urbanist = Urbanist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-urbanist',
});

export default function YourTrajectoryMatchesLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${outfit.variable} ${urbanist.variable} h-[993px] bg-dash-header-bg`}>
      <DashboardTopBar hideNav />
      {children}
    </div>
  );
}
