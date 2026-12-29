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

// Typed explicitly (not `as const`) so the null-href "Coming Soon" branch
// below still type-checks while Feeds is commented out — re-adding that
// entry needs no other change.
const NAV_LINKS: { label: string; href: string | null }[] = [
  { label: 'Dashboard', href: LIFTER_HOME_URL },
  { label: 'Session Requests', href: '/dashboard-lifter/session-requests' },
  { label: 'Sessions', href: '/dashboard-lifter/sessions-upcoming' },
  // ?role=lifter carries current-role context to the shared /connect-lifter
  // page — without it, a dual-role (user_type='both') Lifter clicking this
  // from here would land back on Riser-mode content and the Riser topbar,
  // since Clerk's userType is just "both" with no notion of "right now".
  { label: 'Connect', href: '/connect-lifter?role=lifter' },
  // ?role=lifter keeps the Lifter header on the shared /feeds page (same reason as Connect above).
  { label: 'Feeds', href: '/feeds?role=lifter' },
  // ?role=lifter keeps the Lifter header on the shared /webinars pages.
  { label: 'Webinars', href: '/webinars?role=lifter' },
  { label: 'My Risers', href: '/dashboard-lifter/risers' },
  { label: 'Payments', href: '/dashboard-lifter/payments' },
];

function navIsActive(pathname: string, href: string) {
  // usePathname() never includes the query string, so a href carrying one
  // (Connect's ?role=lifter, below) needs it stripped before comparing —
  // otherwise this tab would never highlight as active.
  const hrefPath = href.split('?')[0]!;
  if (hrefPath === '/dashboard-lifter/sessions-upcoming') {
    return pathname.startsWith('/dashboard-lifter/sessions-upcoming') || pathname.startsWith('/dashboard-lifter/session-completed');
  }
  if (hrefPath === '/feeds') return pathname.startsWith('/feeds');
  if (hrefPath === '/webinars') return pathname.startsWith('/webinars') || pathname.startsWith('/host-webinar') || pathname.startsWith('/my-webinars');
  return pathname === hrefPath;
}

function NavUnderline() {
  return (
    <span
      aria-hidden
      className="brand-gradient-bg pointer-events-none absolute -bottom-[6px] left-1/2 h-[5px] w-[calc(100%+28px)] -translate-x-1/2 rounded-b-full"
    />
  );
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
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link href={LIFTER_HOME_URL} className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[20px] w-auto object-contain sm:h-[26px]" />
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

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {isBoth && (
            <div className="hidden min-[375px]:block">
              <DashboardRoleSwitch active="lifter" />
            </div>
          )}
          <NotificationBell />
          {isLoaded ? (
            // ?role=lifter carries current-role context into the shared
            // settings-* pages, same reason as the Connect link above.
            <AccountMenu displayName={displayName} settingsHref={`${SETTINGS_HOME_URL}?role=lifter`} />
          ) : (
            <AccountMenuSkeleton />
          )}
          <MobileMenuButton open={mobileNavOpen} onToggle={() => setMobileNavOpen((open) => !open)} />
        </div>
      </div>

      <MobileNavOverlay open={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
        {isBoth && (
          <div className="flex px-4 py-3 min-[375px]:hidden">
            <DashboardRoleSwitch active="lifter" />
          </div>
        )}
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
