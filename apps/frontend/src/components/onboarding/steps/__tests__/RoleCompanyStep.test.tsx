import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RoleCompanyStep } from '../RoleCompanyStep';

// authedFetch() resolves a Clerk bearer token via clerkBearer(), which polls
// window.Clerk for ~2s when unmocked — well past waitFor's default 1s timeout.
vi.mock('@/lib/clerk-token', () => ({
  clerkBearer: () => Promise.resolve('test-token'),
}));

// Mock fetch for parse-resume API
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

describe('RoleCompanyStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders current_role and current_company inputs', () => {
    render(<RoleCompanyStep onComplete={vi.fn()} onBack={vi.fn()} />);
    expect(screen.getByLabelText(/current role/i)).toBeTruthy();
    expect(screen.getByLabelText(/current company/i)).toBeTruthy();
  });

  it('renders a resume upload input (file picker)', () => {
    render(<RoleCompanyStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const fileInput = document.querySelector('input[type="file"]');
    expect(fileInput).toBeTruthy();
  });

  it('"Continue" disabled when required fields are empty', () => {
    render(<RoleCompanyStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).toBeDisabled();
  });

  it('calls onComplete with role and company after filling required fields', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<RoleCompanyStep onComplete={onComplete} onBack={vi.fn()} />);

    await user.type(screen.getByLabelText(/current role/i), 'Software Engineer');
    await user.type(screen.getByLabelText(/current company/i), 'Acme Corp');

    const btn = screen.getByRole('button', { name: /continue/i });
    await waitFor(() => expect(btn).not.toBeDisabled());
    await user.click(btn);
    await waitFor(() =>
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({ current_role: 'Software Engineer', current_company: 'Acme Corp' })
      )
    );
  });

  it('auto-fills role and company on successful resume parse', async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => ({ role: 'Product Manager', company: 'BigCo', skills: ['leadership'] }),
    });

    render(<RoleCompanyStep onComplete={vi.fn()} onBack={vi.fn()} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['dummy'], 'resume.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, file);

    await waitFor(() => {
      const roleInput = screen.getByLabelText(/current role/i) as HTMLInputElement;
      expect(roleInput.value).toBe('Product Manager');
    });
    const companyInput = screen.getByLabelText(/current company/i) as HTMLInputElement;
    expect(companyInput.value).toBe('BigCo');
  });
});
