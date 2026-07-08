import { describe, it, expect } from 'vitest';
import { validateNavConfig } from '../../src/nav.config';
import type { NavConfig } from '../../src/nav.config';

// T044: validateNavConfig throws Error for invalid role

describe('validateNavConfig', () => {
  it('throws descriptive Error when an item references an invalid role', () => {
    const invalidConfig: NavConfig = {
      sidebar: [
        { id: 'test', icon: 'Home', label: 'Test', href: '/', roles: ['admin' as never] },
      ],
      bottomNav: [],
    };
    expect(() => validateNavConfig(invalidConfig)).toThrowError(/invalid role/i);
    expect(() => validateNavConfig(invalidConfig)).toThrowError('admin');
  });

  it('does NOT throw for a valid config with all role types', () => {
    const validConfig: NavConfig = {
      sidebar: [
        { id: 'home',    icon: 'Home',    label: 'Home',    href: '/home',    roles: ['riser'] },
        { id: 'rise',    icon: 'Rise',    label: 'Rise',    href: '/rise',    roles: ['riser', 'both'] },
        { id: 'connect', icon: 'Connect', label: 'Connect', href: '/connect', roles: ['lifter', 'both'] },
      ],
      bottomNav: [
        { id: 'home-m',    icon: 'Home',    label: 'Home',    href: '/home',    roles: ['riser', 'lifter', 'both'] },
        { id: 'profile-m', icon: 'Profile', label: 'Profile', href: '/profile', roles: ['riser', 'lifter', 'both'] },
      ],
    };
    expect(() => validateNavConfig(validConfig)).not.toThrow();
  });
});
