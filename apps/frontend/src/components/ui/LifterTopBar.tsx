'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { AccountMenu } from './AccountMenu';

const NAV_LINKS = [
  { label: 'Dashboard', href: LIFTER_HOME_URL },
  { label: 'Payments', href: '/dashboardlifter/payments' },
] as const;

// Lifter-facing pages ship here as they're added (Sessions, Offerings, ...).
export function LifterTopBar() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Lifter';

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href={LIFTER_HOME_URL} className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-logo.png" alt="" className="h-[26px] w-[26px] object-contain" aria-hidden />
          <span className="font-display text-[20px] font-extrabold tracking-[0.08em] text-white">LYFTRR</span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.label}
                href={link.href}
                className={`relative font-outfit text-sm font-medium transition-colors ${
                  active ? 'brand-gradient-text font-semibold' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <AccountMenu displayName={displayName} settingsHref="/settings-notifications-settings" />
        </div>
      </div>
    </header>
  );
}
