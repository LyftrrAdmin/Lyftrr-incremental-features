import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CareerGoalStep } from '../CareerGoalStep';

describe('CareerGoalStep', () => {
  it('renders career_ambition textarea', () => {
    render(<CareerGoalStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/career ambition/i)).toBeTruthy();
  });

  it('renders target_timeline select', () => {
    render(<CareerGoalStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/target timeline/i)).toBeTruthy();
  });

  it('career_ambition is optional — step can advance without it', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<CareerGoalStep onComplete={onComplete} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).not.toBeDisabled();
    await user.click(btn);
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
  });

  it('calls onComplete with career_ambition when filled', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<CareerGoalStep onComplete={onComplete} onBack={vi.fn()} />);
    await user.type(screen.getByLabelText(/career ambition/i), 'Lead distributed systems team');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({ career_ambition: 'Lead distributed systems team' })
      )
    );
  });

  it('renders target_role input or chip area', () => {
    render(<CareerGoalStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/target role/i)).toBeTruthy();
  });
});
