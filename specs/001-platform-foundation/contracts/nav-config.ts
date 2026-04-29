/**
 * NavItem contract — apps/frontend/src/nav.config.ts
 *
 * The nav config is the single source of truth for all navigation items.
 * Navigation components MUST NOT hardcode items — they read from this config.
 * Role visibility is enforced at render time by the nav component (FR-003/FR-004).
 */

export type NavRole = 'riser' | 'lifter' | 'both' | 'all';

export interface NavBadge {
  label: string;
  variant: 'cyan' | 'gold' | 'green' | 'purple' | 'red';
}

export interface NavItem {
  /** Unique identifier used for active state detection */
  id: string;
  /** Icon component name (from icon library) */
  icon: string;
  /** Display label */
  label: string;
  /** Destination route path */
  href: string;
  /**
   * Which user roles can see this item.
   * - 'riser': only Riser users
   * - 'lifter': only Lifter users
   * - 'both': users with both roles
   * - 'all': all authenticated users regardless of role
   */
  roles: NavRole[];
  /** Optional badge displayed next to the label */
  badge?: NavBadge;
}

export interface NavConfig {
  /** Items shown in the 240px left sidebar on desktop */
  sidebar: NavItem[];
  /** Items shown in the 68px bottom navigation bar on mobile */
  bottomNav: NavItem[];
}

/**
 * Validation: nav config is validated at app startup.
 * Any item referencing an invalid role fails startup — not silently renders incorrectly.
 * (Edge case from spec.md)
 */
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
