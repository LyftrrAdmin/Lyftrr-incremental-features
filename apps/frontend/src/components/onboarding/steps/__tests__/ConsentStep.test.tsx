import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConsentStep } from '../ConsentStep';

// authedFetch() resolves a Clerk bearer token via clerkBearer(), which polls
// window.Clerk for ~2s when unmocked — well past waitFor's default 1s timeout.
vi.mock('@/lib/clerk-token', () => ({
  clerkBearer: () => Promise.resolve('test-token'),
}));

// Mock fetch
globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, headers: new Headers(), json: async () => ({ success: true, consentRecordId: 'cid' }) });

describe('ConsentStep', () => {
  it('checkbox is unchecked by default', () => {
    const onComplete = vi.fn();
    render(<ConsentStep userId="user_123" onComplete={onComplete} />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
  });

  it('"Continue" button is disabled when checkbox is unchecked', () => {
    const onComplete = vi.fn();
    render(<ConsentStep userId="user_123" onComplete={onComplete} />);
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).toBeDisabled();
  });

  it('"Continue" button is enabled after checking the checkbox', () => {
    const onComplete = vi.fn();
    render(<ConsentStep userId="user_123" onComplete={onComplete} />);
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).not.toBeDisabled();
  });

  it('calls onComplete after submitting', async () => {
    const onComplete = vi.fn();
    render(<ConsentStep userId="user_123" onComplete={onComplete} />);
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    fireEvent.click(continueBtn);
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
  });

  it('renders text containing PRIVACY_NOTICE_VERSION', () => {
    render(<ConsentStep userId="user_123" onComplete={vi.fn()} />);
    expect(screen.getByText(/1\.0\.0/)).toBeTruthy();
  });
});
