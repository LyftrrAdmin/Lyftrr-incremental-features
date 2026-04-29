import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExperienceLinkedInStep } from '../ExperienceLinkedInStep';

describe('ExperienceLinkedInStep', () => {
  it('renders linkedin_url input and years_experience input', () => {
    render(<ExperienceLinkedInStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/linkedin/i)).toBeTruthy();
    expect(screen.getByLabelText(/years.*experience/i)).toBeTruthy();
  });

  it('rejects non-LinkedIn URL with inline error', async () => {
    const user = userEvent.setup();
    render(<ExperienceLinkedInStep onComplete={vi.fn()} onBack={vi.fn()} />);
    await user.type(screen.getByLabelText(/linkedin/i), 'https://twitter.com/x');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await waitFor(() => expect(screen.getByText(/linkedin\.com/i)).toBeTruthy());
  });

  it('accepts valid LinkedIn URL and calls onComplete', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<ExperienceLinkedInStep onComplete={onComplete} onBack={vi.fn()} />);
    await user.type(screen.getByLabelText(/linkedin/i), 'https://linkedin.com/in/testuser');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ linkedin_url: 'https://linkedin.com/in/testuser' })
    ));
  });

  it('years_experience input has min=0 attribute (prevents negative via HTML)', () => {
    render(<ExperienceLinkedInStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const yearsInput = screen.getByLabelText(/years.*experience/i) as HTMLInputElement;
    expect(yearsInput.min).toBe('0');
  });
});
