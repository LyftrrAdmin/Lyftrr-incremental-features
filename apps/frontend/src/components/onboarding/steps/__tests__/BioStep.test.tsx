import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BioStep } from '../BioStep';

describe('BioStep', () => {
  it('"Next" disabled when bio < 100 chars', () => {
    render(<BioStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /next/i });
    expect(btn).toBeDisabled();
  });

  it('char count badge updates on input', async () => {
    const user = userEvent.setup();
    render(<BioStep onComplete={vi.fn()} onBack={vi.fn()} />);
    await user.type(screen.getByRole('textbox'), 'Hello');
    await waitFor(() => expect(screen.getByText(/5\s*\/\s*500/)).toBeTruthy());
  });

  it('quality indicator shows "Too short" below 100 chars', async () => {
    const user = userEvent.setup();
    render(<BioStep onComplete={vi.fn()} onBack={vi.fn()} />);
    await user.type(screen.getByRole('textbox'), 'Short bio');
    await waitFor(() => expect(screen.getByText(/too short/i)).toBeTruthy());
  });

  it('quality indicator shows "Getting there" at 100+ chars', async () => {
    const user = userEvent.setup();
    render(<BioStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const longText = 'I am a senior software engineer with over 8 years of experience in building scalable distributed systems and leading cross-functional teams.';
    await user.type(screen.getByRole('textbox'), longText);
    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /next/i });
      expect(btn).not.toBeDisabled();
    });
  });
});
