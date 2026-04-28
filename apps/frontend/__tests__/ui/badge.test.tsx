import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Badge } from '../../src/components/ui/Badge';

// T065: <Badge variant="cyan"> renders with var(--color-accent-cyan) — no hardcoded value

describe('Badge', () => {
  it('renders label text', () => {
    render(<Badge variant="cyan">New</Badge>);
    expect(screen.getByText('New')).toBeDefined();
  });

  it('applies variant class using design token (not hardcoded colour)', () => {
    const { container } = render(<Badge variant="cyan">New</Badge>);
    const badge = container.firstChild as HTMLElement;
    // Should use token class like text-accent-cyan or bg-accent-cyan
    expect(badge.className).toMatch(/accent-cyan/);
    // Should NOT contain hardcoded hex
    expect(badge.className).not.toMatch(/#[0-9a-fA-F]{3,6}/);
  });

  it('renders gold variant with accent-gold class', () => {
    const { container } = render(<Badge variant="gold">Pro</Badge>);
    const badge = container.firstChild as HTMLElement;
    expect(badge.className).toMatch(/accent-gold/);
  });
});
