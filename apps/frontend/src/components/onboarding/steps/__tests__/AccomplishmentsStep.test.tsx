import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AccomplishmentsStep } from '../AccomplishmentsStep';

describe('AccomplishmentsStep', () => {
  it('renders key_achievements textarea', () => {
    render(<AccomplishmentsStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/key achievements/i)).toBeTruthy();
  });

  it('renders accomplishment_tags chip multi-select', () => {
    render(<AccomplishmentsStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText(/accomplishment tags/i)).toBeTruthy();
  });

  it('renders certifications input', () => {
    render(<AccomplishmentsStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText(/certifications/i)).toBeTruthy();
  });

  it('"Continue" enabled even when fields are empty (all optional)', () => {
    render(<AccomplishmentsStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).not.toBeDisabled();
  });
});
