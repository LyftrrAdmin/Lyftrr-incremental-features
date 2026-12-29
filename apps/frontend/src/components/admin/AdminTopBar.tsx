'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { AccountMenu, AccountMenuSkeleton } from '@/components/ui/AccountMenu';
import { MobileMenuButton, MobileNavLinkItem, MobileNavOverlay } from '@/components/ui/TopBarMobileMenu';
import { ADMIN_HOME_URL } from '@/lib/auth-redirect';

// Verification/Skills only — Plans and Promo Codes are intentionally off; re-enable by
// uncommenting here when they're ready to expose again.
const NAV_LINKS = [
  // { label: 'Plans', href: '/admin/plans' },
  { label: 'Metrics', href: '/admin/metrics' },
  { label: 'Verification', href: '/admin/verification' },
  { label: 'Accounts', href: '/admin/users' },
  { label: 'Disputes', href: '/admin/disputes' },
  { label: 'Feed', href: '/admin/feed-moderation' },
  { label: 'Payouts', href: '/admin/payout-reconciliation' },
  // { label: 'Promo Codes', href: '/admin/promo-codes' },
  { label: 'Skills', href: '/admin/skills' },
  { label: 'Support Tickets', href: '/admin/support-tickets' },
  { label: 'Referrals', href: '/admin/referral-reward-tiers' },
  { label: 'Admins', href: '/admin/admins' },
] as const;

function navIsActive(pathname: string, href: string) {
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

export function AdminTopBar() {
  const pathname = usePathname();
  const { user, isLoaded } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Admin';
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg">
      <div className="mx-auto flex h-[73px] max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link href={ADMIN_HOME_URL} className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[20px] w-auto object-contain sm:h-[26px]" />
          <span className="ml-1 rounded-md bg-dash-badge-purple px-2 py-0.5 font-outfit text-xs font-semibold text-white">
            Admin
          </span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Admin">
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

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {isLoaded ? (
            <AccountMenu displayName={displayName} signOutRedirectUrl="/" />
          ) : (
            <AccountMenuSkeleton />
          )}
          <MobileMenuButton open={mobileNavOpen} onToggle={() => setMobileNavOpen((open) => !open)} />
        </div>
      </div>

      <MobileNavOverlay open={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
        {NAV_LINKS.map((link) => {
          const active = navIsActive(pathname, link.href);
          return (
            <MobileNavLinkItem
              key={link.label}
              href={link.href}
              active={active}
              onClick={() => setMobileNavOpen(false)}
            >
              {link.label}
            </MobileNavLinkItem>
          );
        })}
      </MobileNavOverlay>
    </header>
  );
}
