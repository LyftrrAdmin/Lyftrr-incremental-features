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

// Hrefs must point at routes that exist — this config is consumed by
// DashboardSidebar. /dashboardrise and /dashboardprofile are interim names:
// when the wired /rise and /profile pages migrate into the dashboard shell,
// these hrefs revert to /rise and /profile and the duplicates are deleted.
// Sessions returns in P3 when the /sessions route ships.
export const navConfig: NavConfig = {
  sidebar: [
    { id: 'home',    icon: 'Home',    label: 'Home',    href: '/dashboard',        roles: ['all'] },
    { id: 'rise',    icon: 'TrendingUp', label: 'Rise', href: '/dashboardrise',    roles: ['riser', 'both'] },
    { id: 'legacy',  icon: 'Heart',   label: 'Legacy',  href: '/rise',             roles: ['lifter', 'both'] },
    { id: 'connect', icon: 'Users',   label: 'Connect', href: '/connect',          roles: ['all'] },
    { id: 'profile', icon: 'User',    label: 'Profile', href: '/dashboardprofile', roles: ['all'] },
    { id: 'settings',icon: 'Settings',label: 'Settings',href: '/settings',         roles: ['all'] },
  ],
  bottomNav: [
    { id: 'home-m',    icon: 'Home',     label: 'Home',    href: '/dashboard',        roles: ['all'] },
    { id: 'rise-m',    icon: 'TrendingUp',label:'Rise',    href: '/dashboardrise',    roles: ['riser', 'both'] },
    { id: 'connect-m', icon: 'Users',    label: 'Connect', href: '/connect',          roles: ['all'] },
    { id: 'profile-m', icon: 'User',     label: 'Profile', href: '/dashboardprofile', roles: ['all'] },
  ],
};
