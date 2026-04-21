import { navConfig } from '../../nav.config';
import { NavItem } from './NavItem';
import type { UserType } from '@lyftrr/types';

interface BottomNavProps {
  currentUserType: UserType;
}

export function BottomNav({ currentUserType }: BottomNavProps) {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 h-[68px] bg-card border-t border-elevated flex items-center justify-around px-4 lg:hidden"
      aria-label="Bottom navigation"
    >
      {navConfig.bottomNav.map((item) => (
        <NavItem key={item.id} item={item} currentUserType={currentUserType} />
      ))}
    </nav>
  );
}
