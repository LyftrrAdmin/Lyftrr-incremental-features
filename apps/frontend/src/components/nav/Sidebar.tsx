import { navConfig } from '../../nav.config';
import { NavItem } from './NavItem';
import type { UserType } from '@lyftrr/types';

interface SidebarProps {
  currentUserType: UserType;
}

export function Sidebar({ currentUserType }: SidebarProps) {
  return (
    <nav
      className="w-60 h-full bg-card flex flex-col py-6 gap-1"
      aria-label="Main navigation"
    >
      {navConfig.sidebar.map((item) => (
        <NavItem key={item.id} item={item} currentUserType={currentUserType} />
      ))}
    </nav>
  );
}
