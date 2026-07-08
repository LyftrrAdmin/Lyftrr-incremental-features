import type { ReactNode } from 'react';
import { Outfit, Urbanist } from 'next/font/google';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  display: 'swap',
  variable: '--font-outfit',
});

const urbanist = Urbanist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-urbanist',
});

export default function SettingsNotificationsSettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${outfit.variable} ${urbanist.variable} min-h-screen overflow-x-hidden bg-dash-header-bg`}>
      {children}
    </div>
  );
}
