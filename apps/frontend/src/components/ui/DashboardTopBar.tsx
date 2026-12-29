'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { AccountMenu, AccountMenuSkeleton } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { NotificationBell } from './NotificationBell';
import { TopBarNavPopup } from './TopBarNavPopup';
import { MobileMenuButton, MobileNavLinkItem, MobileNavOverlay } from './TopBarMobileMenu';
import { RISE_HOME_URL, RISER_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';

// Typed explicitly (not `as const`) so the null-href "Coming Soon" branch
// below still type-checks while Feeds is commented out — re-adding that
// entry needs no other change.
const NAV_LINKS: { label: string; href: string | null }[] = [
  { label: 'Dashboard', href: RISER_HOME_URL },
  { label: 'Rise', href: RISE_HOME_URL },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/feeds' },
  { label: 'Webinars', href: '/webinars' },
  { label: 'Sessions', href: '/sessions/upcoming' },
];

/**
 * Settings-family routes (settings-*, refer-and-earn, invite-friends) are their own
 * section reached via the avatar/account menu, not from this main nav — so none of
 * these tabs should show as active while on one of them, rather than falsely lighting
 * up "Dashboard".
 */
const SETTINGS_FAMILY_PREFIXES = [
  '/settings/notifications',
  '/settings/profile',
  '/settings/subscription',
  '/settings/payment-methods',
  '/settings/support',
  '/refer-and-earn',
  '/invite-friends',
] as const;

function isSettingsFamilyRoute(pathname: string) {
  return SETTINGS_FAMILY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function navIsActive(pathname: string, href: string) {
  if (href.includes('#')) return false;
  if (isSettingsFamilyRoute(pathname)) return false;
  if (href === RISER_HOME_URL) {
    return pathname === RISER_HOME_URL;
  }
  if (href === RISE_HOME_URL) {
    return (
      pathname.startsWith(RISE_HOME_URL) ||
      pathname.startsWith('/dashboardrise') ||
      pathname.startsWith('/roi')
    );
  }
  if (href === '/connect-lifter') return pathname.startsWith('/connect') || pathname.startsWith('/lifter');
  if (href === '/feeds') return pathname.startsWith('/feeds');
  if (href === '/webinars') return pathname.startsWith('/webinars') || pathname.startsWith('/host-webinar') || pathname.startsWith('/my-webinars');
  if (href === '/sessions/upcoming') {
    return pathname.startsWith('/sessions/upcoming') || pathname.startsWith('/sessions/completed');
  }
  return pathname.startsWith(href);
}

function NavUnderline() {
  return (
    <span
      aria-hidden
      className="brand-gradient-bg pointer-events-none absolute -bottom-[6px] left-1/2 h-[5px] w-[calc(100%+28px)] -translate-x-1/2 rounded-b-full"
    />
  );
}

export function DashboardTopBar({ hideNav = false }: { hideNav?: boolean } = {}) {
  const pathname = usePathname();
  const { user, isLoaded } = useUser();
  const displayName = user?.fullName || user?.firstName || 'User Name';
  const isBoth = user?.publicMetadata?.userType === 'both';
  const [feedsComingSoonOpen, setFeedsComingSoonOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const openFeedsComingSoon = () => {
    setMobileNavOpen(false);
    setFeedsComingSoonOpen(true);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link href={RISER_HOME_URL} className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[20px] w-auto object-contain sm:h-[26px]" />
        </Link>

        {!hideNav && (
          <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
            {NAV_LINKS.map((link) => {
              if (link.href === null) {
                return (
                  <button
                    key={link.label}
                    type="button"
                    onClick={openFeedsComingSoon}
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
                  className={`relative flex h-[73px] items-center font-outfit text-sm font-medium transition-colors ${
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

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {!hideNav && isBoth && (
            <div className="hidden min-[375px]:block">
              <DashboardRoleSwitch active="riser" />
            </div>
          )}
          <NotificationBell />
          {isLoaded ? (
            <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
          ) : (
            <AccountMenuSkeleton />
          )}
          {!hideNav && (
            <MobileMenuButton open={mobileNavOpen} onToggle={() => setMobileNavOpen((open) => !open)} />
          )}
        </div>
      </div>

      {!hideNav && (
        <MobileNavOverlay open={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
          {isBoth && (
            <div className="flex px-4 py-3 min-[375px]:hidden">
              <DashboardRoleSwitch active="riser" />
            </div>
          )}
          {NAV_LINKS.map((link) => {
            const active = link.href !== null && navIsActive(pathname, link.href);
            return (
              <MobileNavLinkItem
                key={link.label}
                href={link.href}
                active={active}
                onClick={link.href === null ? openFeedsComingSoon : () => setMobileNavOpen(false)}
              >
                {link.label}
              </MobileNavLinkItem>
            );
          })}
        </MobileNavOverlay>
      )}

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
