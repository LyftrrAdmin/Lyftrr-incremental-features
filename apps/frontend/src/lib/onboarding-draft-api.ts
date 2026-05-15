import { config } from '@/config';

export type DraftFlow = 'riser' | 'lifter';

export interface OnboardingDraft {
  flow: DraftFlow;
  currentStep: number;
  fieldValues: Record<string, unknown>;
  lastUpdated: string | null;
}

export async function getDraft(userId: string, flow: DraftFlow): Promise<OnboardingDraft | null> {
  try {
    const res = await fetch(
      `${config.NEXT_PUBLIC_API_URL}/api/onboarding/${flow}/draft?userId=${encodeURIComponent(userId)}`
    );
    if (!res.ok) return null;
    const body = await res.json() as { success: boolean; draft: OnboardingDraft | null };
    return body.success ? body.draft : null;
  } catch {
    return null;
  }
}

export async function saveDraft(
  userId: string,
  flow: DraftFlow,
  currentStep: 1 | 2 | 3,
  fieldValues: Record<string, unknown>
): Promise<void> {
  await fetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/${flow}/draft`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, currentStep, fieldValues }),
  });
}
