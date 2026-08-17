import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type DraftFlow = 'riser' | 'lifter';

export interface OnboardingDraft {
  flow: DraftFlow;
  currentStep: number;
  fieldValues: Record<string, unknown>;
  lastUpdated: string | null;
}

// `_userId` is retained for call-site compatibility but no longer sent — the
// server derives identity from the verified Bearer token (added by authedFetch).
export async function getDraft(_userId: string, flow: DraftFlow): Promise<OnboardingDraft | null> {
  try {
    const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/${flow}/draft`);
    if (!res.ok) return null;
    const body = await res.json() as { success: boolean; draft: OnboardingDraft | null };
    return body.success ? body.draft : null;
  } catch {
    return null;
  }
}

export async function clearDraft(flow: DraftFlow): Promise<void> {
  await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/${flow}/draft`, {
    method: 'DELETE',
  });
}

export async function saveDraft(
  _userId: string,
  flow: DraftFlow,
  currentStep: 1 | 2 | 3,
  fieldValues: Record<string, unknown>
): Promise<void> {
  await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/${flow}/draft`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentStep, fieldValues }),
  });
}
