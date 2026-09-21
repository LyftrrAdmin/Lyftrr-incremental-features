'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ComponentProps } from 'react';

type LinkProps = ComponentProps<typeof Link>;

function RoleAwareLinkInner({ href, ...rest }: LinkProps) {
  const roleParam = useSearchParams().get('role');
  const finalHref = roleParam && typeof href === 'string' ? `${href}?role=${roleParam}` : href;
  return <Link href={finalHref} {...rest} />;
}

/**
 * Drop-in replacement for next/link between settings-family pages (Profile
 * <-> Edit, Refer & Earn <-> Invite Friends) — forwards whatever ?role= is
 * already on the URL so a dual-role user's current-role context survives
 * the hop instead of falling back to the Riser topbar on the other side.
 * See useTopBarRole in @/lib/topbar-role for how the destination reads it.
 */
export function RoleAwareLink(props: LinkProps) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <RoleAwareLinkInner {...props} />
    </Suspense>
  );
}
