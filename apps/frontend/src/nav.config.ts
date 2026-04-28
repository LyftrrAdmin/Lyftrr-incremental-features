export type NavRole = 'riser' | 'lifter' | 'both' | 'all';

export interface NavBadge {
  label: string;
  variant: 'cyan' | 'gold' | 'green' | 'purple' | 'red';
}

export interface NavItem {
  id: string;
  icon: string;
  label: string;
  href: string;
  roles: NavRole[];
  badge?: NavBadge;
}

export interface NavConfig {
  sidebar: NavItem[];
  bottomNav: NavItem[];
}

export const VALID_ROLES: NavRole[] = ['riser', 'lifter', 'both', 'all'];

export function validateNavConfig(config: NavConfig): void {
  const allItems = [...config.sidebar, ...config.bottomNav];
  for (const item of allItems) {
    for (const role of item.roles) {
      if (!VALID_ROLES.includes(role)) {
        throw new Error(
          `NavConfig validation error: item "${item.id}" references invalid role "${role}". ` +
          `Valid roles: ${VALID_ROLES.join(', ')}`
        );
      }
    }
  }
}

export const navConfig: NavConfig = {
  sidebar: [
    { id: 'home',    icon: 'Home',    label: 'Home',    href: '/home',    roles: ['all'] },
    { id: 'rise',    icon: 'TrendingUp', label: 'Rise', href: '/rise',    roles: ['riser', 'both'] },
    { id: 'legacy',  icon: 'Heart',   label: 'Legacy',  href: '/rise',    roles: ['lifter', 'both'] },
    { id: 'connect', icon: 'Users',   label: 'Connect', href: '/connect', roles: ['all'] },
    { id: 'sessions',icon: 'Calendar',label: 'Sessions',href: '/sessions',roles: ['all'] },
    { id: 'profile', icon: 'User',    label: 'Profile', href: '/profile', roles: ['all'] },
    { id: 'settings',icon: 'Settings',label: 'Settings',href: '/settings',roles: ['all'] },
  ],
  bottomNav: [
    { id: 'home-m',    icon: 'Home',     label: 'Home',    href: '/home',    roles: ['all'] },
    { id: 'rise-m',    icon: 'TrendingUp',label:'Rise',    href: '/rise',    roles: ['riser', 'both'] },
    { id: 'connect-m', icon: 'Users',    label: 'Connect', href: '/connect', roles: ['all'] },
    { id: 'sessions-m',icon: 'Calendar', label: 'Sessions',href: '/sessions',roles: ['all'] },
    { id: 'profile-m', icon: 'User',     label: 'Profile', href: '/profile', roles: ['all'] },
  ],
};
