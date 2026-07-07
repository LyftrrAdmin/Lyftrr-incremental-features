import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NavItem as NavItemComponent } from '../../src/components/nav/NavItem';
import type { NavItem } from '../../src/nav.config';

// T043: nav item roles: ['riser'] renders for Riser, not for Lifter

const riserOnlyItem: NavItem = {
  id: 'home',
  icon: 'Home',
  label: 'Home',
  href: '/home',
  roles: ['riser'],
};

describe('NavItem role visibility', () => {
  it('renders for a Riser user when roles includes riser', () => {
    render(<NavItemComponent item={riserOnlyItem} currentUserType="riser" />);
    expect(screen.getByText('Home')).toBeDefined();
  });

  it('does NOT render for a Lifter user when roles is riser-only', () => {
    const { container } = render(
      <NavItemComponent item={riserOnlyItem} currentUserType="lifter" />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders for all user types when roles lists every role', () => {
    const allUsersItem: NavItem = { ...riserOnlyItem, id: 'all', roles: ['riser', 'lifter', 'both'] };
    render(<NavItemComponent item={allUsersItem} currentUserType="lifter" />);
    expect(screen.getByText('Home')).toBeDefined();
  });
});
