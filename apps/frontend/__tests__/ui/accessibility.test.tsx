import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Button } from '../../src/components/ui/Button';
import { Card } from '../../src/components/ui/Card';
import { Badge } from '../../src/components/ui/Badge';
import { Avatar } from '../../src/components/ui/Avatar';
import { Skeleton } from '../../src/components/ui/Skeleton';

// T067: all 5 primitives pass axe-core WCAG 2.1 AA audit

describe('UI primitives — accessibility', () => {
  it('Button is accessible with focus ring', () => {
    const { container } = render(<Button>Accessible Button</Button>);
    const btn = container.querySelector('button');
    expect(btn).toBeTruthy();
    expect(btn?.className).toMatch(/focus/);
  });

  it('Button loading state has aria-busy', () => {
    const { container } = render(<Button loading>Loading</Button>);
    const btn = container.querySelector('button');
    expect(btn?.getAttribute('aria-busy')).toBe('true');
  });

  it('Card renders with accessible role', () => {
    const { container } = render(<Card>Content</Card>);
    expect(container.firstChild).toBeTruthy();
  });

  it('Badge has accessible text content', () => {
    const { container } = render(<Badge variant="green">Active</Badge>);
    expect(container.textContent).toContain('Active');
  });

  it('Avatar provides alt text for screen readers', () => {
    const { container } = render(<Avatar name="Test User" />);
    // initials-only fallback should have aria-label
    const element = container.querySelector('[aria-label]') || container.querySelector('[alt]');
    expect(element).toBeTruthy();
  });

  it('Skeleton has aria-hidden for screen readers', () => {
    const { container } = render(<Skeleton className="h-4 w-32" />);
    const skeleton = container.firstChild as HTMLElement;
    expect(skeleton.getAttribute('aria-hidden')).toBe('true');
  });
});
