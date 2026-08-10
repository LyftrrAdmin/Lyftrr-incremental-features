'use client';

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
  { label: 'Feeds', href: '/feeds-all' },
  { label: 'My Risers', href: '/dashboardlifter/risers' },
  { label: 'Profile & Settings', href: '/dashboardlifter/profile-settings' },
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
    </header>
  );
}
