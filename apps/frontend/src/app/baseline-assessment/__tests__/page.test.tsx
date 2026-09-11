/**
 * The drafted-skill-map notice (T18): a synthesized ladder must not present
 * itself as authoritative, and a curated one must look exactly as it did.
 * Only `fetchNextBaselineQuestion` is stubbed — the copy functions stay real,
 * so this exercises the condition and the string together.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { NextBaselineQuestion } from '@/lib/baseline-questionnaire';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/baseline-assessment',
}));

vi.mock('@/lib/clerk-react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'user-1' }),
}));

const fetchNext = vi.fn();
vi.mock('@/lib/baseline-questionnaire', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/baseline-questionnaire')>();
  return {
    ...actual,
    fetchNextBaselineQuestion: (...args: unknown[]) => fetchNext(...args),
    submitBaselineAnswer: vi.fn().mockResolvedValue({ status: 'ok' }),
  };
});

import BaselineAssessmentPage from '../page';

function question(
  overrides: Partial<Extract<NextBaselineQuestion, { status: 'question' }>> = {},
): NextBaselineQuestion {
  return {
    status: 'question',
    skillKey: 'contract_review',
    skillLabel: 'Contract Review',
    domainTrack: 'legal',
    roleTitle: 'Junior Legal Associate',
    suggestedLevel: null,
    totalExpected: 5,
    remainingCount: 4,
    resolvedCount: 1,
    ladder: {
      skillKey: 'contract_review',
      skillLabel: 'Contract Review',
      domainTrack: 'legal',
      roleProficiencyTarget: 'intermediate',
      anchors: [
        { level: 1, statement: 'Reviews with help' },
        { level: 2, statement: 'Reviews alone' },
        { level: 3, statement: 'Reviews for others' },
      ],
      sourceUrls: [],
      cached: false,
      fallbackUsed: false,
      rephrased: false,
    },
    ...overrides,
  };
}

const NOTICE = /so we've drafted one/i;

describe('BaselineAssessmentPage — drafted skill map notice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the notice and keeps the profile-edit affordance for a draft', async () => {
    fetchNext.mockResolvedValue(question({ roleMapDraft: true }));

    render(<BaselineAssessmentPage />);

    await waitFor(() =>
      expect(screen.getByText(NOTICE)).toBeInTheDocument(),
    );
    expect(screen.getByText(NOTICE).textContent).toContain('Junior Legal Associate');
    expect(screen.getByRole('button', { name: /update my role/i })).toBeInTheDocument();
    // A working questionnaire with a caveat, not the unavailable card.
    expect(screen.queryByText(/couldn't recognise your current role/i)).toBeNull();
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
  });

  it('shows no notice for a curated role', async () => {
    fetchNext.mockResolvedValue(
      question({ roleMapDraft: false, roleTitle: 'Software Engineer II' }),
    );

    render(<BaselineAssessmentPage />);

    await waitFor(() => expect(screen.getByRole('radiogroup')).toBeInTheDocument());
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: /update my role/i })).toBeNull();
  });

  it('shows no notice when the backend omits the field', async () => {
    fetchNext.mockResolvedValue(question());

    render(<BaselineAssessmentPage />);

    await waitFor(() => expect(screen.getByRole('radiogroup')).toBeInTheDocument());
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
