'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { AccountMenu } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { RISE_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: RISE_HOME_URL },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/feeds-all' },
  { label: 'Sessions', href: '/sessions-upcoming' },
] as const;

/**
 * Settings-family routes (settings-*, refer-and-earn, invite-friends) are their own
 * section reached via the avatar/account menu, not from this main nav — so none of
 * these tabs should show as active while on one of them, rather than falsely lighting
 * up "Dashboard".
 */
const SETTINGS_FAMILY_PREFIXES = [
  '/settings-notifications-settings',
  '/settings-profile',
  '/settings-subscription',
  '/settings-payment-methods',
  '/settings-support',
  '/refer-and-earn',
  '/invite-friends',
] as const;

function isSettingsFamilyRoute(pathname: string) {
  return SETTINGS_FAMILY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function navIsActive(pathname: string, href: string) {
  if (href.includes('#')) return false;
  if (isSettingsFamilyRoute(pathname)) return false;
  if (href === '/dashboardsubscriptionuser') {
    return pathname === '/dashboardsubscriptionuser';
  }
  if (href === RISE_HOME_URL) {
    return (
      pathname.startsWith(RISE_HOME_URL) ||
      pathname.startsWith('/dashboardrise') ||
      pathname.startsWith('/roi')
    );
  }
  if (href === '/connect-lifter') return pathname.startsWith('/connect') || pathname.startsWith('/lifter');
  if (href === '/feeds-all') {
    return (
      pathname.startsWith('/feeds-all') ||
      pathname.startsWith('/feeds-post') ||
      pathname.startsWith('/feeds-articles') ||
      pathname.startsWith('/feeds-details') ||
      pathname.startsWith('/create-post') ||
      pathname.startsWith('/create-article')
    );
  }  if (href === '/sessions-upcoming') {
    return pathname.startsWith('/sessions-upcoming') || pathname.startsWith('/session-completed');
  }
  return pathname.startsWith(href);
}

function NavUnderline() {
  return (
    <span
      aria-hidden
      className="brand-gradient-bg pointer-events-none absolute -bottom-2 left-0 h-[3px] w-full rounded-sm"
    />
  );
}

export function DashboardTopBar() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Alex Smith';
  const isBoth = user?.publicMetadata?.userType === 'both';

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/dashboardsubscriptionuser" className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-logo.png" alt="" className="h-[26px] w-[26px] object-contain" aria-hidden />
          <span className="font-display text-[20px] font-extrabold tracking-[0.08em] text-white">LYFTRR</span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
          {NAV_LINKS.map((link) => {
            const active = navIsActive(pathname, link.href);
            return (
              <Link
                key={link.label}
                href={link.href}
                className={`relative font-outfit text-sm font-medium transition-colors ${
                  active ? 'brand-gradient-text font-semibold' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {link.label}
                {active && <NavUnderline />}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          {isBoth && <DashboardRoleSwitch active="riser" />}
          <button
            type="button"
            aria-label="Notifications"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-text-primary transition-colors hover:bg-surface"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .53-.21 1.04-.59 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </button>
          <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
        </div>
      </div>
    </header>
  );
}
