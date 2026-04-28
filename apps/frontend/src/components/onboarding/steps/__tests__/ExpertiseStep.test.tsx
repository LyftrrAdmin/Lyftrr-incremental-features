import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExpertiseStep } from '../ExpertiseStep';

describe('ExpertiseStep', () => {
  it('renders expertise area chips', () => {
    render(<ExpertiseStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const headings = screen.getAllByText(/expertise areas/i);
    expect(headings.length).toBeGreaterThan(0);
  });

  it('shows counter "0/5 selected" initially', () => {
    render(<ExpertiseStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText(/0\/5/)).toBeTruthy();
  });

  it('disables further selection after 5 chips selected and shows 5/5', async () => {
    const user = userEvent.setup();
    render(<ExpertiseStep onComplete={vi.fn()} onBack={vi.fn()} />);

    const chips = screen.getAllByRole('button', { name: /^(?!Continue|Back|Next)/ });
    // Click first 5 chips
    for (let i = 0; i < Math.min(5, chips.length); i++) {
      await user.click(chips[i]);
    }

    await waitFor(() => {
      expect(screen.getByText(/5\/5/)).toBeTruthy();
    });

    // 6th chip should be disabled
    if (chips.length > 5) {
      expect(chips[5]).toBeDisabled();
    }
  });
});
