'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { AccountMenu } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { NotificationBell } from './NotificationBell';
import { RISE_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';
import { usePlan } from '@/contexts/PlanContext';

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

export function DashboardTopBar({ hideNav = false }: { hideNav?: boolean } = {}) {
  const pathname = usePathname();
  const { user } = useUser();
  const { isAccelerate } = usePlan();
  const displayName = user?.fullName || user?.firstName || 'Alex Smith';
  const isBoth = user?.publicMetadata?.userType === 'both';

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/dashboardsubscriptionuser" className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[26px] w-auto object-contain" />
        </Link>

        {!hideNav && (
          <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
            {NAV_LINKS.map((link) => {
              const active = navIsActive(pathname, link.href);
              // Feeds (Community access) is Accelerate-only. Until the plan is
              // confirmed as Accelerate, render a locked, non-navigating label
              // instead of a working link — never a clickable /feeds-all link
              // for a Discover/Rise user, even momentarily while plan is loading.
              if (link.href === '/feeds-all' && !isAccelerate) {
                return (
                  <span
                    key={link.label}
                    className="flex cursor-not-allowed items-center gap-1.5 font-outfit text-sm font-medium text-text-secondary/50"
                    title="Upgrade to Accelerate to unlock Feeds"
                  >
                    {link.label}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/profile-metric-padlock-icon.png"
                      alt=""
                      className="h-3 w-3 object-contain opacity-60"
                      aria-hidden
                    />
                  </span>
                );
              }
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
        )}

        <div className="flex shrink-0 items-center gap-3">
          {isBoth && <DashboardRoleSwitch active="riser" />}
          <NotificationBell />
          <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
        </div>
      </div>
    </header>
  );
}
