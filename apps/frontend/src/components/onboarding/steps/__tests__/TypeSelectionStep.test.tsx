import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TypeSelectionStep } from '../TypeSelectionStep';

vi.mock('@/lib/clerk-react', () => ({
  useUser: () => ({ isLoaded: true, isSignedIn: true, user: { firstName: 'Test' } }),
}));

// authedFetch() resolves a Clerk bearer token via clerkBearer(), which polls
// window.Clerk for ~2s when unmocked — well past waitFor's default 1s timeout.
vi.mock('@/lib/clerk-token', () => ({
  clerkBearer: () => Promise.resolve('test-token'),
}));

beforeEach(() => {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => ({ success: true }),
  });
});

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
    const { container } = render(<TypeSelectionStep userId="test-user" onComplete={onComplete} />);
    await user.click(screen.getByRole('checkbox'));
    const riserRadio = container.querySelector('input[type="radio"][value="riser"]');
    expect(riserRadio).toBeTruthy();
    await user.click(riserRadio!);
    const btn = screen.getByRole('button', { name: /continue/i });
    await waitFor(() => expect(btn).not.toBeDisabled());
    await user.click(btn);
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ path: 'riser' }));
  });

  it('selecting Both calls onComplete with path: both_riser_phase', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    const { container } = render(<TypeSelectionStep userId="test-user" onComplete={onComplete} />);
    await user.click(screen.getByRole('checkbox'));
    const bothRadio = container.querySelector('input[type="radio"][value="both_riser_phase"]');
    expect(bothRadio).toBeTruthy();
    await user.click(bothRadio!);
    const btn = screen.getByRole('button', { name: /continue/i });
    await waitFor(() => expect(btn).not.toBeDisabled());
    await user.click(btn);
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ path: 'both_riser_phase' }));
  });
});
