import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NavItem as NavItemComponent } from '../../src/components/nav/NavItem';
import type { NavItem } from '../../src/nav.config';

// T045: nav item with badge property renders badge without any nav component file changes

describe('NavItem badge rendering', () => {
  it('renders badge label when badge prop is present', () => {
    const itemWithBadge: NavItem = {
      id: 'sessions',
      icon: 'Sessions',
      label: 'Sessions',
      href: '/sessions',
      roles: ['riser', 'lifter', 'both'],
      badge: { label: 'New', variant: 'cyan' },
    };
    render(<NavItemComponent item={itemWithBadge} currentUserType="riser" />);
    expect(screen.getByText('New')).toBeDefined();
    expect(screen.getByText('Sessions')).toBeDefined();
  });

  it('renders without badge when badge prop is absent', () => {
    const itemWithoutBadge: NavItem = {
      id: 'home',
      icon: 'Home',
      label: 'Home',
      href: '/home',
      roles: ['riser', 'lifter', 'both'],
    };
    render(<NavItemComponent item={itemWithoutBadge} currentUserType="riser" />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
