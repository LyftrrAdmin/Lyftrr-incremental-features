'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { LIFTER_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';
import { AccountMenu } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { NotificationBell } from './NotificationBell';

const NAV_LINKS = [
  { label: 'Dashboard', href: LIFTER_HOME_URL },
  { label: 'Session Requests', href: '/dashboardlifter/session-requests' },
  { label: 'Sessions', href: '/dashboardlifter/sessions-upcoming' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: null },
  { label: 'My Risers', href: '/dashboardlifter/risers' },
  { label: 'Payments', href: '/dashboardlifter/payments' },
] as const;

function navIsActive(pathname: string, href: string) {
  if (href === '/dashboardlifter/sessions-upcoming') {
    return pathname.startsWith('/dashboardlifter/sessions-upcoming') || pathname.startsWith('/dashboardlifter/session-completed');
  }
  return pathname === href;
}

// Lifter-facing pages ship here as they're added (Offerings, ...).
export function LifterTopBar() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Lifter';
  const isBoth = user?.publicMetadata?.userType === 'both';
  const [feedsComingSoonOpen, setFeedsComingSoonOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href={LIFTER_HOME_URL} className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[26px] w-auto object-contain" />
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => {
            if (link.href === null) {
              return (
                <button
                  key={link.label}
                  type="button"
                  onClick={() => setFeedsComingSoonOpen(true)}
                  className="relative font-outfit text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
                >
                  {link.label}
                </button>
              );
            }

            const active = pathname ? navIsActive(pathname, link.href) : false;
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
          {isBoth && <DashboardRoleSwitch active="lifter" />}
          <NotificationBell />
          <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
        </div>
      </div>

      {feedsComingSoonOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-[20px] bg-dash-card-bg p-6 text-center">
            <h3 className="font-outfit text-lg font-semibold text-white">Feeds — Coming Soon</h3>
            <p className="mt-2 font-urbanist text-sm text-dash-text-faint">
              This feature isn&apos;t available yet. We&apos;re working on it — check back soon.
            </p>
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setFeedsComingSoonOpen(false)}
                className="rounded-[10px] bg-dash-primary-btn-bg px-6 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
