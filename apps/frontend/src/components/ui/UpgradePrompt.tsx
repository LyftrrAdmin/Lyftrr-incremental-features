'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';

/** Shown wherever real content is gated behind a paid plan — never fabricate
 * fallback content for a gated section, point the Riser at the upgrade path
 * instead. Uses the `dash-*` design system; `dashboard/page.tsx` has its own
 * differently-styled version for the older, ungated-token page family.
 *
 * `icon`, if given, sits inline with the message's own text line — not as a
 * sibling of this whole (message + link) block, which would align it to the
 * block's top edge instead of the first line once the message wraps or the
 * link pushes the block past one line. */
export function UpgradePrompt({ message, icon }: { message: string; icon?: ReactNode }) {
  return (
    <div className="mt-4 space-y-2">
      <p className="flex items-center gap-2 font-outfit text-[14px] text-dash-text-description">
        {icon}
        {message}
      </p>
      <Link href="/settings/subscription" className="inline-block font-outfit text-[13px] font-medium text-brand-cyan hover:underline">
        Upgrade to Rise →
      </Link>
    </div>
  );
}
