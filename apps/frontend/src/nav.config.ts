import { RISE_HOME_URL } from '@/lib/auth-redirect';

export type NavRole = 'riser' | 'lifter' | 'both';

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

export const VALID_ROLES: NavRole[] = ['riser', 'lifter', 'both'];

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
// DashboardSidebar. Sessions returns in P3 when the /sessions route ships.
export const navConfig: NavConfig = {
  sidebar: [
    { id: 'home',    icon: 'Home',    label: 'Home',    href: '/dashboard',        roles: VALID_ROLES },
    { id: 'rise',    icon: 'TrendingUp', label: 'Rise', href: RISE_HOME_URL,    roles: ['riser', 'both'] },
    { id: 'legacy',  icon: 'Heart',   label: 'Legacy',  href: '/dashboardlifter',  roles: ['lifter', 'both'] },
    { id: 'connect', icon: 'Users',   label: 'Connect', href: '/connect',          roles: VALID_ROLES },
    { id: 'messages', icon: 'MessageCircle', label: 'Messages', href: '/messages', roles: ['riser', 'both'] },
    { id: 'profile', icon: 'User',    label: 'Profile', href: '/dashboardprofile', roles: VALID_ROLES },
    { id: 'settings',icon: 'Settings',label: 'Settings',href: '/settings-subscription', roles: VALID_ROLES },
  ],
  bottomNav: [
    { id: 'home-m',    icon: 'Home',     label: 'Home',    href: '/dashboard',        roles: VALID_ROLES },
    { id: 'rise-m',    icon: 'TrendingUp',label:'Rise',    href: RISE_HOME_URL,    roles: ['riser', 'both'] },
    { id: 'legacy-m',  icon: 'Heart',    label: 'Legacy',  href: '/dashboardlifter',  roles: ['lifter', 'both'] },
    { id: 'connect-m', icon: 'Users',    label: 'Connect', href: '/connect',          roles: VALID_ROLES },
    { id: 'profile-m', icon: 'User',     label: 'Profile', href: '/dashboardprofile', roles: VALID_ROLES },
  ],
};
