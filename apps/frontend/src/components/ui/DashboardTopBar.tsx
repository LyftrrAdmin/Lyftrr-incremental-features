'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { AccountMenu } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { NotificationBell } from './NotificationBell';
import { TopBarNavPopup } from './TopBarNavPopup';
import { RISE_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: RISE_HOME_URL },
  { label: 'Connect', href: '/connect-lifter' },
  // Feeds isn't built yet — no backend route exists at all, so this is never
  // a real link regardless of plan. Mirrors LifterTopBar's identical Feeds
  // treatment (null href -> "Coming Soon" popup).
  { label: 'Feeds', href: null },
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
  if (href === '/sessions-upcoming') {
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
  const displayName = user?.fullName || user?.firstName || 'Alex Smith';
  const isBoth = user?.publicMetadata?.userType === 'both';
  const [feedsComingSoonOpen, setFeedsComingSoonOpen] = useState(false);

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
        )}

        <div className="flex shrink-0 items-center gap-3">
          {isBoth && <DashboardRoleSwitch active="riser" />}
          <NotificationBell />
          <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
        </div>
      </div>

      <TopBarNavPopup
        open={feedsComingSoonOpen}
        onClose={() => setFeedsComingSoonOpen(false)}
        title="Feeds — Coming Soon"
      >
        This feature isn&apos;t available yet. We&apos;re working on it — check back soon.
      </TopBarNavPopup>
    </header>
  );
}
