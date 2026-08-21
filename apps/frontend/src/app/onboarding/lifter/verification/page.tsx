'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import type { OnboardingPath } from '@lyftrr/types';
import { OnboardingStepBar } from '@/components/onboarding/OnboardingStepBar';

type StepStatus = 'complete' | 'in_progress' | 'pending';

interface VerificationStep {
  label: string;
  description: string;
  status: StepStatus;
  badge: string;
}

// Verification is fully MANUAL — an admin reviews each application and
// approves/rejects it. These steps reflect that reality (no automated checks).
const INITIAL_STEPS: VerificationStep[] = [
  { label: 'Profile submitted',     description: 'Your background, expertise, and offerings have been received', status: 'in_progress', badge: '' },
  { label: 'Manual review',         description: 'Our team reviews your profile and verifies your experience',   status: 'pending',     badge: 'In review' },
  { label: 'Approved & visible',    description: 'Once approved, your profile becomes visible to Risers',         status: 'pending',     badge: '' },
];

const STATUS_ICON_BG: Record<StepStatus, string> = {
  complete:    'bg-brand-green',
  in_progress: 'bg-brand-green',
  pending:     'bg-auth-input',
};
const STATUS_BADGE_TEXT: Record<StepStatus, string> = {
  complete:    'text-brand-green',
  in_progress: 'text-brand-green',
  pending:     'text-auth-muted',
};
const STATUS_CARD_BORDER: Record<StepStatus, string> = {
  complete:    'border-brand-green/25 bg-brand-green/5',
  in_progress: 'border-brand-green/25 bg-brand-green/5',
  pending:     'border-auth-border',
};

export default function LifterVerificationPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();

  const [steps, setSteps] = useState<VerificationStep[]>(INITIAL_STEPS);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Captured at submit time, before clearStorage() resets the store — a "both" user still
  // needs their Riser-side trajectory generated, which never otherwise happens for this path
  // (nothing redirects to /your-trajectory-matches except the plain 'riser' completion flow).
  const [completedPath, setCompletedPath] = useState<OnboardingPath | undefined>(undefined);
  const attemptedRef = useRef(false);

  // The store persists with skipHydration:true and rehydrates asynchronously.
  // Submitting before hydration finishes sends empty lifterData (a 400 that
  // used to be swallowed silently), so wait for hydration before reading it.
  useEffect(() => {
    if (!store) return;
    if (store.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    const unsub = store.persist.onFinishHydration(() => setHydrated(true));
    return unsub;
  }, [store]);

  const submit = useCallback(async () => {
    if (!store) return;
    setSubmitting(true);
    setError(null);
    const { lifterData, path } = store.getState();
    setCompletedPath(path);
    try {
      // The lifter flow has no dedicated consent step (unlike the riser path),
      // so record onboarding consent here before /complete. Idempotent: the
      // backend returns 409 if it already exists, which we treat as success.
      const consentRes = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ privacyNoticeVersion: PRIVACY_NOTICE_VERSION }),
      });
      if (!consentRes.ok && consentRes.status !== 409) {
        throw new Error('Could not record consent. Please try again.');
      }

      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path ?? 'lifter', lifterData }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Submission failed (${res.status})`);
      }
      // authedFetch already reloaded the Clerk session above (backend signaled the
      // onboardingComplete=true / userType='both' metadata change via SESSION_REFRESH_HEADER).
      store.clearStorage();
      setSteps((prev) =>
        prev.map((s, i) => {
          if (i === 0) return { ...s, status: 'complete', badge: 'Done' };
          if (i === 1) return { ...s, status: 'in_progress', badge: 'In review' };
          return s; // step 2 stays pending until an admin approves
        }),
      );
    } catch (err) {
      // Surface the failure instead of showing a fake success.
      setError(err instanceof Error ? err.message : 'Could not submit your profile.');
    } finally {
      setSubmitting(false);
    }
  }, [store]);

  // One-shot auto-submit once the store has hydrated and carries real data.
  useEffect(() => {
    if (!hydrated || !store || !userId || attemptedRef.current) return;

    const { lifterData } = store.getState();
    const offerings = (lifterData as Record<string, unknown>)?.['service_offerings'] as unknown[] | undefined;

    // Onboarding data never made it into the store (e.g. a direct hit on this
    // URL, or a lost session). Don't submit empty — send the user back to
    // collect their offerings rather than showing a fake "verifying" screen.
    if (!offerings || offerings.length === 0) {
      router.replace('/onboarding/lifter/step-3');
      return;
    }

    attemptedRef.current = true;
    void submit();
  }, [hydrated, store, userId, router, submit]);

  if (!store || !userId) return null;

  return (
    <div className="flex flex-col flex-1 px-6 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-12 2xl:px-[59px] 2xl:py-8">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      <OnboardingStepBar currentStep={5} />

      <div className="flex flex-col flex-1">
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
          {error ? 'Submission failed' : 'Verification in Progress'}
        </h1>
        <p className="font-urbanist font-normal text-lg 2xl:text-xl leading-relaxed m-0 mb-4 2xl:mb-7 text-auth-subtitle">
          {error
            ? "Your profile wasn't submitted. Please try again."
            : 'You can proceed while this completes'}
        </p>

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-center">
            <p className="font-urbanist text-sm text-red-400 mb-3">{error}</p>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={submitting}
              className="brand-gradient-bg rounded-lg px-6 py-2.5 font-outfit text-sm font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Retry'}
            </button>
          </div>
        )}

        {/* Status steps */}
        <div className="flex flex-col gap-3 mb-6">
          {steps.map((step, i) => (
            <div
              key={step.label}
              className={`rounded-xl border px-5 py-4 flex items-center justify-between transition-colors ${STATUS_CARD_BORDER[step.status]}`}
            >
              <div className="flex items-center gap-4">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 ${STATUS_ICON_BG[step.status]} ${step.status === 'pending' ? 'text-auth-muted' : 'text-auth-bg'}`}>
                  {step.status === 'complete' ? (
                    '✓'
                  ) : step.status === 'in_progress' ? (
                    <svg className="w-4 h-4 animate-spin text-auth-bg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </div>
                <div>
                  <p className={`font-outfit text-sm font-semibold ${step.status === 'pending' ? 'text-auth-dim' : 'text-white'}`}>
                    {step.label}
                  </p>
                  <p className="font-urbanist text-xs text-auth-muted mt-0.5">{step.description}</p>
                </div>
              </div>
              {step.badge && (
                <span className={`font-outfit text-xs font-semibold shrink-0 ml-4 ${STATUS_BADGE_TEXT[step.status]}`}>
                  {step.badge}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Notice */}
        <div className="rounded-xl border border-brand-green/25 bg-brand-green/8 px-5 py-4 mb-6">
          <p className="font-urbanist text-sm text-brand-green text-center leading-relaxed">
            A team member reviews every Lifter profile manually. We&apos;ll notify you once yours is approved — until then you can use your dashboard, but your profile won&apos;t appear in Connect.
          </p>
        </div>

        <button
          onClick={() => router.push(completedPath === 'both_lifter_phase' ? '/your-trajectory-matches' : LIFTER_HOME_URL)}
          className="brand-gradient-bg w-full py-4 rounded-xl font-outfit text-base font-bold text-white transition-opacity hover:opacity-90"
        >
          {completedPath === 'both_lifter_phase' ? 'Generate My Trajectory' : 'Go to Dashboard'}
        </button>
      </div>

      {/* Footer — Back */}
      <div className="flex items-center justify-start mt-4 2xl:mt-6">
        <button
          type="button"
          onClick={() => router.push('/onboarding/lifter/step-3')}
          className="font-outfit text-sm text-auth-muted hover:text-white transition-colors"
        >
          Back
        </button>
      </div>
    </div>
  );
}
