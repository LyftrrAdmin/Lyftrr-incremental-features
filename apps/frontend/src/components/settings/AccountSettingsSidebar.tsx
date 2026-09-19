'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';

const ACCOUNT_SETTINGS_NAV = [
  { label: 'Profile', href: '/settings/profile' },
  { label: 'Subscription', href: '/settings/subscription' },
  // Lifter's own Session Offerings manager (title/price/duration/format,
  // availability) — not booking history, which lives under the top-nav
  // "Sessions" link instead (`/dashboard-lifter/sessions-upcoming`).
  { label: 'My Sessions', href: '/settings/my-sessions' },
  { label: 'Payouts', href: '/settings/payment-methods' },
  { label: 'Notifications', href: '/settings/notifications' },
  { label: 'Support', href: '/settings/support' },
  { label: 'Refer & Earn', href: '/refer-and-earn' },
  // 'Add a Role' (/settings/add-role) added in sprint-7 (commit d130ad2) alongside the
  // dual-role backend work (POST /api/users/:id/role merges roles additively) — real,
  // working feature, but it never went through a Figma design pass. Hidden from nav for
  // now pending a design decision; the route itself is untouched and still reachable
  // directly if needed.
  // { label: 'Add a Role', href: '/settings/add-role' },
] as const;

function isActive(pathname: string, href: string) {
  if (href === '/refer-and-earn') {
    return (
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      pathname.startsWith('/invite-friends')
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const ACCOUNT_SETTINGS_SIDEBAR_SHELL_CLASS =
  'absolute left-[40px] top-[245px] z-10 box-border h-[713px] w-[302px] shrink-0 overflow-hidden rounded-[20px] bg-dash-input-bg opacity-100';

/**
 * Flow-layout variant for pages already converted off the absolute-pixel Figma dump
 * (see dashboard-design-system skill, "Settings family" addendum). Pass via `className`
 * until every settings-* page is converted — the plain default above stays absolute so
 * still-unconverted pages that render `<AccountSettingsSidebar />` with no override keep working.
 *
 * Sticky only kicks in at `lg:` — below that breakpoint the sidebar sits in normal flow
 * stacked above the page content (see each page's `flex flex-col lg:flex-row` wrapper),
 * where "stuck to the viewport" would trap it above content the user is trying to scroll to.
 * `lg:top-[97px]` clears the sticky `DashboardTopBar` (73px) plus the page's own top padding.
 */
export const ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS =
  'relative z-10 box-border w-full shrink-0 overflow-hidden rounded-[20px] bg-dash-input-bg lg:sticky lg:top-[97px] lg:w-[302px] lg:max-h-[calc(100vh-97px)] lg:overflow-y-auto';

const NAV_ITEM_ROW_CLASS =
  'box-border flex w-full items-center gap-[10px] px-[10px] py-[18px]';

const NAV_ITEM_INACTIVE_CLASS = NAV_ITEM_ROW_CLASS;

const NAV_ITEM_ACTIVE_SHELL_CLASS =
  'relative box-border flex w-full items-center gap-[10px] overflow-hidden rounded-[10px] py-[18px] pl-[14px] pr-[10px] transition-opacity [background:linear-gradient(270deg,rgba(6,70,85,0)_0%,#064655_100%)] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[4px] before:content-[""] before:[background:linear-gradient(349.84deg,#0B9BC1_16.73%,#16F3A2_99.91%)] hover:opacity-90';

const NAV_ITEM_ACTIVE_TEXT_CLASS =
  'box-border flex h-[24px] w-full min-w-0 items-center text-[16px] font-[300] leading-[24px] tracking-[0] text-white [font-family:var(--font-outfit)]';

const NAV_ITEM_INACTIVE_TEXT_CLASS =
  'box-border flex h-[24px] w-full items-center text-[16px] font-[300] leading-[24px] tracking-[0] text-dash-filter-label transition-colors [font-family:var(--font-outfit)] hover:text-white';

function AccountSettingsSidebarInner({ className }: { className?: string }) {
  const pathname = usePathname();
  const { user } = useUser();
  // Forwarded onto every link below so a dual-role Lifter navigating within
  // this sidebar (Profile -> Notifications -> ...) keeps the role context
  // that got them here, instead of falling back to the Riser topbar
  // mid-flow. Set by LifterTopBar's own links into this family.
  const roleParam = useSearchParams().get('role');
  const isRiserOnly = user?.publicMetadata?.userType === 'riser';
  const isLifterOnly = user?.publicMetadata?.userType === 'lifter';

  // Payouts is the Lifter payout-account manager — Risers have no saved-card feature
  // anywhere in this app (Razorpay checkout takes card details per-transaction), so
  // there's nothing real to show them here. My Sessions is Lifter/both-only too.
  const RISER_HIDDEN_LABELS = new Set(['Payouts', 'My Sessions']);
  // Subscription is the Riser plan-upgrade page — Lifters have no subscription
  // plan of their own to manage here.
  const LIFTER_HIDDEN_LABELS = new Set(['Subscription']);
  const visibleNav = isRiserOnly
    ? ACCOUNT_SETTINGS_NAV.filter((navItem) => !RISER_HIDDEN_LABELS.has(navItem.label))
    : isLifterOnly
      ? ACCOUNT_SETTINGS_NAV.filter((navItem) => !LIFTER_HIDDEN_LABELS.has(navItem.label))
      : ACCOUNT_SETTINGS_NAV;

  return (
    <aside
      className={className ?? ACCOUNT_SETTINGS_SIDEBAR_SHELL_CLASS}
      aria-label="Account settings"
    >
      <nav className="flex flex-col gap-[10px] px-[19px] py-6">
        {visibleNav.map((navItem) => {
          const active = isActive(pathname, navItem.href);
          const href = roleParam ? `${navItem.href}?role=${roleParam}` : navItem.href;
          if (active) {
            return (
              <Link key={navItem.label} href={href} className={NAV_ITEM_ACTIVE_SHELL_CLASS}>
                <span className={NAV_ITEM_ACTIVE_TEXT_CLASS}>{navItem.label}</span>
              </Link>
            );
          }

          return (
            <Link key={navItem.label} href={href} className={NAV_ITEM_INACTIVE_CLASS}>
              <span className={NAV_ITEM_INACTIVE_TEXT_CLASS}>{navItem.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

export function AccountSettingsSidebar({ className }: { className?: string }) {
  return (
    <Suspense fallback={<aside className={className ?? ACCOUNT_SETTINGS_SIDEBAR_SHELL_CLASS} aria-label="Account settings" />}>
      <AccountSettingsSidebarInner className={className} />
    </Suspense>
  );
}
