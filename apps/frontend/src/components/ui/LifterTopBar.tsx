'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { LIFTER_HOME_URL, SETTINGS_HOME_URL } from '@/lib/auth-redirect';
import { AccountMenu, AccountMenuSkeleton } from './AccountMenu';
import { DashboardRoleSwitch } from './DashboardRoleSwitch';
import { NotificationBell } from './NotificationBell';
import { TopBarNavPopup } from './TopBarNavPopup';
import { MobileMenuButton, MobileNavLinkItem, MobileNavOverlay } from './TopBarMobileMenu';

const NAV_LINKS = [
  { label: 'Dashboard', href: LIFTER_HOME_URL },
  { label: 'Session Requests', href: '/dashboard-lifter/session-requests' },
  { label: 'Sessions', href: '/dashboard-lifter/sessions-upcoming' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: null },
  { label: 'My Risers', href: '/dashboard-lifter/risers' },
  { label: 'Payments', href: '/dashboard-lifter/payments' },
] as const;

function navIsActive(pathname: string, href: string) {
  if (href === '/dashboard-lifter/sessions-upcoming') {
    return pathname.startsWith('/dashboard-lifter/sessions-upcoming') || pathname.startsWith('/dashboard-lifter/session-completed');
  }
  return pathname === href;
}

// Lifter-facing pages ship here as they're added (Offerings, ...).
export function LifterTopBar() {
  const pathname = usePathname();
  const { user, isLoaded } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Lifter';
  const isBoth = user?.publicMetadata?.userType === 'both';
  const [feedsComingSoonOpen, setFeedsComingSoonOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const openFeedsComingSoon = () => {
    setMobileNavOpen(false);
    setFeedsComingSoonOpen(true);
  };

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
                  onClick={openFeedsComingSoon}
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
          {isLoaded ? (
            <AccountMenu displayName={displayName} settingsHref={SETTINGS_HOME_URL} />
          ) : (
            <AccountMenuSkeleton />
          )}
          <MobileMenuButton open={mobileNavOpen} onToggle={() => setMobileNavOpen((open) => !open)} />
        </div>
      </div>

      <MobileNavOverlay open={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
        {NAV_LINKS.map((link) => {
          const active = link.href !== null && !!pathname && navIsActive(pathname, link.href);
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
