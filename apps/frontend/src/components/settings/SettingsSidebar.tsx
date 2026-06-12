'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useClerk } from '@clerk/nextjs';

const NAV_ITEMS = [
  { label: 'Subscription', href: '/settings' },
  { label: 'Account', href: '/settings/account' },
  { label: 'Payment Methods', href: '/settings/payment-methods' },
  { label: 'Notifications', href: '/settings/notifications' },
  { label: 'Privacy', href: '/settings/privacy' },
  { label: 'Theme', href: '/settings/theme' },
  { label: 'Support', href: '/settings/support' },
];

function isActive(pathname: string, href: string) {
  if (href === '/settings') return pathname === '/settings';
  return pathname.startsWith(href);
}

export function SettingsSidebar() {
  const pathname = usePathname();
  const { signOut } = useClerk();

  return (
    <aside
      className="flex h-full w-[200px] shrink-0 flex-col border-r border-[#3A3A3D] py-8"
      aria-label="Settings navigation"
    >
      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                'flex w-full items-center border-l-2 py-2.5 pl-3 pr-3 text-sm font-medium transition-colors',
                active
                  ? 'border-accent-cyan bg-accent-cyan/20 text-[#4ECDC4]'
                  : 'border-transparent text-text-secondary hover:bg-elevated hover:text-text-primary',
              ].join(' ')}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-5 h-px w-full bg-[#3A3A3D]" aria-hidden />

      <button
        type="button"
        onClick={() => signOut({ redirectUrl: '/' })}
        className="mt-2 w-full px-3 py-2 text-left text-sm font-medium text-accent-red transition-colors hover:bg-accent-red/10"
      >
        Sign Out
      </button>
    </aside>
  );
}
