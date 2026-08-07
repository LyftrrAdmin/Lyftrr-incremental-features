'use client';

import Link from 'next/link';

/** Shown wherever real content is gated behind a paid plan — never fabricate
 * fallback content for a gated section, point the Riser at the upgrade path
 * instead. Uses the `dash-*` design system; `dashboard/page.tsx` has its own
 * differently-styled version for the older, ungated-token page family. */
export function UpgradePrompt({ message }: { message: string }) {
  return (
    <div className="mt-4 space-y-2">
      <p className="font-outfit text-[14px] text-dash-text-description">{message}</p>
      <Link href="/settings-subscription" className="inline-block font-outfit text-[13px] font-medium text-brand-cyan hover:underline">
        Upgrade to Rise →
      </Link>
    </div>
  );
}
