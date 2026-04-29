import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SummaryStep } from '../SummaryStep';

describe('SummaryStep (Riser, path=riser)', () => {
  const riserData = {
    current_role: 'Software Engineer',
    current_company: 'Acme Corp',
    target_role: 'Staff Engineer',
    career_ambition: 'Lead distributed systems',
    industry: 'Technology',
    professional_function: 'Engineering',
    current_skills: ['typescript', 'react'],
  };

  it('renders Riser Profile section with riserData fields', () => {
    render(<SummaryStep path="riser" riserData={riserData} onConfirm={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByText('Software Engineer')).toBeTruthy();
    expect(screen.getByText('Acme Corp')).toBeTruthy();
    expect(screen.getByText('Staff Engineer')).toBeTruthy();
    expect(screen.getByText('Technology')).toBeTruthy();
  });

  it('"Confirm" button is present and enabled', () => {
    render(<SummaryStep path="riser" riserData={riserData} onConfirm={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /confirm/i });
    expect(btn).not.toBeDisabled();
  });

  it('back button is present', () => {
    render(<SummaryStep path="riser" riserData={riserData} onConfirm={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByRole('button', { name: /back/i })).toBeTruthy();
  });

  it('calls onBack when Back button is clicked', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<SummaryStep path="riser" riserData={riserData} onConfirm={vi.fn()} onBack={onBack} />);
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(onBack).toHaveBeenCalled();
  });

  it('calls onConfirm when Confirm button is clicked', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<SummaryStep path="riser" riserData={riserData} onConfirm={onConfirm} onBack={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
  });

  it('both_riser_phase shows Confirm (not Submit for Verification)', () => {
    render(<SummaryStep path="both_riser_phase" riserData={riserData} onConfirm={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByRole('button', { name: /confirm/i })).toBeTruthy();
  });
});
