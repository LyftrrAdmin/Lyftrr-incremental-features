'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { useAuth, useClerk, useUser } from '@/lib/clerk-react';
import { navConfig, type NavItem, type NavRole } from '@/nav.config';
import { config } from '@/config';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import { fetchMyPlanStatus } from '@/lib/razorpay-checkout';

const PLAN_LABELS: Record<string, string> = {
  discover: 'Discover',
  rise: 'Rise',
  accelerate: 'Accelerate',
};

function usePlanDisplay() {
  const { getToken } = useAuth();
  const [label, setLabel] = useState<string>('—');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [token, plansRes] = await Promise.all([
          getToken(),
          fetch(`${config.NEXT_PUBLIC_API_URL}/api/payments/plans`),
        ]);
        if (cancelled) return;

        const planStatus = token ? await fetchMyPlanStatus(token) : null;
        const tier = planStatus?.plan ?? 'discover';
        const tierName = PLAN_LABELS[tier] ?? tier;

        if (tier === 'discover') {
          setLabel(`${tierName} · Free`);
          return;
        }

        if (plansRes.ok) {
          const { plans } = await plansRes.json() as { plans: { slug: string; price_inr: number }[] };
          const monthlyPlan = plans.find(p => p.slug === `${tier}-monthly`);
          if (monthlyPlan) {
            setLabel(`${tierName} · ₹${monthlyPlan.price_inr.toLocaleString('en-IN')}/mo`);
            return;
          }
        }

        setLabel(tierName);
      } catch {
        // leave as dash until resolved
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [getToken]);

  return label;
}

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center text-current" aria-hidden>
      {children}
    </span>
  );
}

// Icon components keyed by the icon names used in nav.config.ts.
const ICONS: Record<string, ReactNode> = {
  Home: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-5 w-5">
        <rect x="5" y="5" width="5" height="5" />
        <rect x="14" y="5" width="5" height="5" />
        <rect x="5" y="14" width="5" height="5" />
        <rect x="14" y="14" width="5" height="5" />
      </svg>
    </NavIcon>
  ),
  TrendingUp: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 5l7 14H5l7-14z" />
      </svg>
    </NavIcon>
  ),
  Heart: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.5l-7.5-7.7a4.6 4.6 0 016.5-6.5l1 1 1-1a4.6 4.6 0 016.5 6.5L12 20.5z" />
      </svg>
    </NavIcon>
  ),
  Users: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l2.2 6.8H21l-5.5 4 2.1 6.7L12 16.2 6.4 20.5l2.1-6.7L3 9.8h6.8L12 3z" />
      </svg>
    </NavIcon>
  ),
  Calendar: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <circle cx="12" cy="12" r="8" />
        <path strokeLinecap="round" d="M12 8v4l2.5 2.5" />
      </svg>
    </NavIcon>
  ),
  MessageCircle: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 20l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
      </svg>
    </NavIcon>
  ),
  User: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    </NavIcon>
  ),
  Settings: (
    <NavIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.604.852 1 1.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    </NavIcon>
  ),
};

function visibleFor(item: NavItem, role: NavRole): boolean {
  return item.roles.includes(role);
}

function isActive(pathname: string, href: string) {
  if (href === '/dashboard') return pathname === '/dashboard';
  if (href === RISE_HOME_URL) return pathname.startsWith(RISE_HOME_URL) || pathname.startsWith('/roi');
  if (href === '/connect-lifter') return pathname.startsWith('/connect') || pathname.startsWith('/lifter');
  return pathname.startsWith(href);
}

// No caller currently passes `role` explicitly — it defaults to the signed-in user's
// own Clerk userType, so a 'both' account gets both the Rise and Legacy (Lifter) links
// without every one of the six layouts that render this sidebar having to plumb it through.
export function DashboardSidebar({ role }: { role?: NavRole }) {
  const pathname = usePathname();
  const { user } = useUser();
  const { signOut } = useClerk();
  const planLabel = usePlanDisplay();
  const resolvedRole: NavRole = role ?? (user?.publicMetadata?.userType as NavRole | undefined) ?? 'riser';
  const items = navConfig.sidebar.filter((item) => visibleFor(item, resolvedRole));

  const displayName = user?.fullName || user?.firstName || user?.primaryEmailAddress?.emailAddress || 'Account';
  const email = user?.primaryEmailAddress?.emailAddress;
  const initials =
    [user?.firstName, user?.lastName].filter(Boolean).map((n) => n![0]).join('').toUpperCase() ||
    email?.[0]?.toUpperCase() ||
    '?';

  return (
    <aside
      className="absolute left-0 top-0 flex h-full w-[200px] flex-col border-r border-white/10 bg-surface-2"
      aria-label="Dashboard navigation"
    >
      <div className="px-5 pt-6 pb-8">
        <Link href="/dashboard" className="inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-6 w-auto object-contain" />
          <span className="mt-1 block h-0.5 w-[calc(100%+10px)] bg-accent-cyan" />
        </Link>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.id}
              href={item.href}
              className={[
                'flex w-full items-center gap-3 px-5 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'border-l-2 border-accent-cyan bg-accent-cyan/20 text-accent-cyan'
                  : 'text-text-secondary hover:bg-elevated hover:text-text-primary',
              ].join(' ')}
            >
              {ICONS[item.icon] ?? null}
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto px-4 pt-2 pb-4">
        <Link
          href="/settings/subscription"
          className="mb-3 block rounded-lg border border-white/[0.08] bg-elevated px-4 pt-2 pb-1.5 transition-colors hover:border-accent-cyan/30"
        >
          <p className="text-[10px] font-medium tracking-wider text-text-muted">Current Plan</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-accent-cyan">{planLabel}</p>
        </Link>

        {/* Account + sign out */}
        <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-elevated px-3 py-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-cyan text-xs font-bold text-base">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-text-primary">{displayName}</p>
            {email && <p className="truncate text-[10px] text-text-muted">{email}</p>}
          </div>
          <button
            type="button"
            onClick={() => void signOut({ redirectUrl: '/' })}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-2 hover:text-accent-red"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  );
}
