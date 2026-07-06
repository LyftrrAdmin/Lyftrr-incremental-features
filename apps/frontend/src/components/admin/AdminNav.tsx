'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { label: 'Plans', href: '/admin/plans', icon: '◈' },
  { label: 'Verification', href: '/admin/verification', icon: '✓' },
  { label: 'Promo Codes', href: '/admin/promo-codes', icon: '🏷' },
  { label: 'Skills', href: '/admin/skills', icon: '⬡' },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav
      className="w-56 shrink-0 border-r border-elevated flex flex-col py-4 gap-1 bg-card"
      aria-label="Admin navigation"
    >
      {NAV_ITEMS.map((item) => {
        const isActive = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={[
              'flex items-center gap-3 px-4 py-2.5 mx-2 rounded-md text-sm font-medium transition-colors',
              isActive
                ? 'bg-accent-cyan/10 text-accent-cyan'
                : 'text-text-secondary hover:text-text-primary hover:bg-elevated',
            ].join(' ')}
          >
            <span aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
