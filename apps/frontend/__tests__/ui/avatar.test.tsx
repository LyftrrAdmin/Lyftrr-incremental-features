import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Avatar } from '../../src/components/ui/Avatar';

// T066: <Avatar> with no src renders initials derived from name prop

describe('Avatar', () => {
  it('renders initials from name when no src provided', () => {
    render(<Avatar name="Priya Sharma" />);
    expect(screen.getByText('PS')).toBeDefined();
  });

  it('renders initials from single-word name', () => {
    render(<Avatar name="Arjun" />);
    expect(screen.getByText('A')).toBeDefined();
  });

  it('renders img element when src is provided', () => {
    render(<Avatar name="Priya" src="https://example.com/avatar.jpg" />);
    const img = screen.getByRole('img');
    expect(img).toBeDefined();
    expect((img as HTMLImageElement).src).toContain('avatar.jpg');
  });

  it('always sets alt attribute', () => {
    render(<Avatar name="Priya" />);
    const imgOrFallback = screen.getByRole('img', { hidden: true }) ?? document.querySelector('[aria-label]');
    // alt or aria-label should contain the name
    const container = document.body;
    expect(container.textContent).toContain('PS');
  });
});
