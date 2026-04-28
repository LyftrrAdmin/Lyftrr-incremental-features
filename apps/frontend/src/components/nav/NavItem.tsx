import Link from 'next/link';
import type { NavItem as NavItemConfig, NavRole } from '../../nav.config';
import type { UserType } from '@lyftrr/types';

interface NavItemProps {
  item: NavItemConfig;
  currentUserType: UserType;
}

function roleMatches(itemRoles: NavRole[], userType: UserType): boolean {
  return itemRoles.some(
    (role) => role === 'all' || role === userType || (role === 'both' && userType === 'both')
  );
}

export function NavItem({ item, currentUserType }: NavItemProps) {
  if (!roleMatches(item.roles, currentUserType)) return null;

  return (
    <Link href={item.href} className="flex items-center gap-3 px-4 py-3 rounded-md hover:bg-elevated transition-colors">
      <span className="text-text-secondary" aria-hidden="true">{item.icon}</span>
      <span className="text-text-primary text-sm font-medium">{item.label}</span>
      {item.badge && (
        <span
          role="status"
          className={`ml-auto text-xs px-2 py-0.5 rounded-full bg-accent-${item.badge.variant} text-base`}
        >
          {item.badge.label}
        </span>
      )}
    </Link>
  );
}
