import type { ReactNode } from 'react';
import { Inter, Montserrat, Outfit, Plus_Jakarta_Sans } from 'next/font/google';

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

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-outfit',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400'],
  display: 'swap',
  variable: '--font-plus-jakarta-sans',
});

export default function DashboardSubscriptionUserLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${inter.variable} ${montserrat.variable} ${outfit.variable} ${plusJakartaSans.variable} min-h-screen bg-base`}
    >
      {children}
    </div>
  );
}
