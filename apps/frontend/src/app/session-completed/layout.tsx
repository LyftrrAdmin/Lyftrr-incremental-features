import type { ReactNode } from 'react';
import { Inter, Montserrat, Outfit, Plus_Jakarta_Sans, Urbanist } from 'next/font/google';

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
  weight: ['300', '400', '500', '600'],
  display: 'swap',
  variable: '--font-outfit',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400'],
  display: 'swap',
  variable: '--font-plus-jakarta-sans',
});

const urbanist = Urbanist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-urbanist',
});

export default function SessionCompletedLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 bg-[#060E16]" aria-hidden />
      <div
        className={`${inter.variable} ${montserrat.variable} ${outfit.variable} ${plusJakartaSans.variable} ${urbanist.variable} relative min-h-screen min-h-dvh w-full overflow-x-clip bg-[#060E16]`}
      >
        {children}
      </div>
    </>
  );
}
