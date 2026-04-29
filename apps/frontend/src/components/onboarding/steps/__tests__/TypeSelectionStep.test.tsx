import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TypeSelectionStep } from '../TypeSelectionStep';

describe('TypeSelectionStep', () => {
  it('renders 3 options', () => {
    render(<TypeSelectionStep userId="test-user" onComplete={vi.fn()} />);
    const options = screen.getAllByRole('radio');
    expect(options).toHaveLength(3);
  });

  it('no option is selected by default', () => {
    render(<TypeSelectionStep userId="test-user" onComplete={vi.fn()} />);
    const options = screen.getAllByRole('radio');
    options.forEach((opt) => expect(opt).not.toBeChecked());
  });

  it('"Continue" is disabled until a selection is made', () => {
    render(<TypeSelectionStep userId="test-user" onComplete={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).toBeDisabled();
  });

  it('selecting Riser calls onComplete with path: riser', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<TypeSelectionStep userId="test-user" onComplete={onComplete} />);
    const riserRadio = screen.getByLabelText('I want to grow');
    await user.click(riserRadio);
    const btn = screen.getByRole('button', { name: /continue/i });
    await waitFor(() => expect(btn).not.toBeDisabled());
    await user.click(btn);
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ path: 'riser' }));
  });

  it('selecting Both calls onComplete with path: both_riser_phase', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<TypeSelectionStep userId="test-user" onComplete={onComplete} />);
    const bothRadio = screen.getByLabelText('Both');
    await user.click(bothRadio);
    const btn = screen.getByRole('button', { name: /continue/i });
    await waitFor(() => expect(btn).not.toBeDisabled());
    await user.click(btn);
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ path: 'both_riser_phase' }));
  });
});
