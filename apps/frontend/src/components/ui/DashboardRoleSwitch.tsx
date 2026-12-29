'use client';

import Link from 'next/link';
import { LIFTER_HOME_URL, RISER_HOME_URL } from '@/lib/auth-redirect';

// Shown only for user_type='both' accounts, in place of a plain nav link — a toggle
// communicates "you have two dashboards" far better than one more item buried in the list.
export function DashboardRoleSwitch({ active }: { active: 'riser' | 'lifter' }) {
  return (
    <div
      role="tablist"
      aria-label="Switch dashboard"
      className="flex shrink-0 items-center rounded-full bg-black p-1 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
    >
      <Link
        href={RISER_HOME_URL}
        role="tab"
        aria-selected={active === 'riser'}
        className={`rounded-full px-2 py-1 font-outfit text-[11px] sm:px-3 sm:text-xs font-semibold transition-colors ${
          active === 'riser' ? 'brand-gradient-bg text-black' : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        Riser
      </Link>
      <Link
        href={LIFTER_HOME_URL}
        role="tab"
        aria-selected={active === 'lifter'}
        className={`rounded-full px-2 py-1 font-outfit text-[11px] sm:px-3 sm:text-xs font-semibold transition-colors ${
          active === 'lifter' ? 'brand-gradient-bg text-black' : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        Lifter
      </Link>
    </div>
  );
}
