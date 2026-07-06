'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';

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

const STATUS_BG: Record<StepStatus, string> = {
  complete:    'bg-green-500',
  in_progress: 'bg-amber-500',
  pending:     'bg-zinc-800',
};
const STATUS_TEXT: Record<StepStatus, string> = {
  complete:    'text-green-400',
  in_progress: 'text-amber-400',
  pending:     'text-zinc-600',
};

export default function LifterVerificationPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();

  const [steps, setSteps] = useState<VerificationStep[]>(INITIAL_STEPS);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      router.replace('/onboarding/lifter/step-2');
      return;
    }

    attemptedRef.current = true;
    void submit();
  }, [hydrated, store, userId, router, submit]);

  if (!store || !userId) return null;

  return (
    <div className="flex-1 flex bg-zinc-950">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Background',    done: true,  active: false },
              { num: 2, label: 'Expertise',     done: true,  active: false },
              { num: 3, label: 'Verification',  done: false, active: true  },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.done ? 'bg-amber-500 text-zinc-950' : step.active ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-600',
                  ].join(' ')}>
                    {step.done ? '✓' : step.num}
                  </div>
                  <span className={['text-sm font-medium', (step.active || step.done) ? 'text-white' : 'text-zinc-600'].join(' ')}>
                    {step.label}
                  </span>
                </div>
                {i < 2 && <div className={['mx-4 h-px w-12', step.done ? 'bg-amber-500/40' : 'bg-zinc-800'].join(' ')} />}
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-10 py-8 max-w-2xl w-full mx-auto">

            {/* Heading */}
            <div className="mb-8 text-center">
              <div className="w-14 h-14 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-white mb-2">
                {error ? 'Submission failed' : 'Profile submitted for review'}
              </h1>
              <p className="text-sm text-zinc-400">
                {error
                  ? "Your profile wasn't submitted. Please try again."
                  : 'Our team will manually review your profile and approve it. You can explore your dashboard in the meantime — your profile becomes visible to Risers once approved.'}
              </p>
            </div>

            {error && (
              <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-center">
                <p className="text-sm text-red-400 mb-3">{error}</p>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-lg bg-amber-500 text-zinc-950 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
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
                  className={[
                    'rounded-xl border px-5 py-4 flex items-center justify-between transition-colors',
                    step.status === 'complete'    ? 'bg-green-500/5 border-green-500/25'  :
                    step.status === 'in_progress' ? 'bg-amber-500/5 border-amber-500/25' :
                    'bg-base border-zinc-800',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-4">
                    <div className={[
                      'w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold shrink-0',
                      STATUS_BG[step.status],
                      step.status === 'pending' ? 'text-zinc-600' : 'text-zinc-950',
                    ].join(' ')}>
                      {step.status === 'complete'    ? '✓' :
                       step.status === 'in_progress' ? (
                         <svg className="w-4 h-4 animate-spin text-zinc-950" fill="none" viewBox="0 0 24 24">
                           <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                           <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                         </svg>
                       ) : i + 1}
                    </div>
                    <div>
                      <p className={['text-sm font-semibold', step.status === 'pending' ? 'text-zinc-500' : 'text-white'].join(' ')}>
                        {step.label}
                      </p>
                      <p className="text-xs text-zinc-600 mt-0.5">{step.description}</p>
                    </div>
                  </div>
                  {step.badge && (
                    <span className={['text-xs font-semibold shrink-0 ml-4', STATUS_TEXT[step.status]].join(' ')}>
                      {step.badge}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Notice */}
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-5 py-4 mb-6">
              <p className="text-sm text-amber-400 text-center leading-relaxed">
                A team member reviews every Lifter profile manually. We&apos;ll notify you once yours is approved — until then you can use your dashboard, but your profile won&apos;t appear in Connect.
              </p>
            </div>

            {/* CTA */}
            <button
              onClick={() => router.push(LIFTER_HOME_URL)}
              className="w-full bg-amber-500 text-zinc-950 font-bold py-4 rounded-xl text-base hover:opacity-90 active:scale-[0.99] transition-all shadow-[0_0_30px_rgba(245,158,11,0.25)] flex items-center justify-center gap-2"
            >
              Go to Dashboard
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Sticky back footer */}
        <div className="border-t border-zinc-900 bg-zinc-950 px-10 py-4 flex items-center justify-center">
          <div className="flex items-center justify-start max-w-2xl w-full">
            <button
              type="button"
              onClick={() => router.push('/onboarding/lifter/step-2')}
              className="text-sm text-zinc-600 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Expertise
            </button>
          </div>
        </div>
      </div>

      {/* Right sidebar */}
      <aside className="w-72 bg-zinc-950 border-l border-base px-7 py-8 hidden lg:flex flex-col gap-7">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-1.5 h-1.5 rounded-sm bg-amber-500" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Step 3 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Verification</p>
          <p className="text-xs text-zinc-600 mt-1">Final step</p>
        </div>

        <div className="h-px bg-zinc-900" />

        <div>
          <p className="text-xs font-bold text-white mb-3">Status legend</p>
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-2 h-2 rounded-sm bg-green-500 shrink-0" />
              <span className="text-xs text-zinc-500">Verified</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-2 h-2 rounded-sm bg-amber-500 shrink-0" />
              <span className="text-xs text-zinc-500">In progress</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-2 h-2 rounded-sm bg-zinc-800 shrink-0" />
              <span className="text-xs text-zinc-500">Pending</span>
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-1.5">Why verify?</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Verified Lifters appear 3× more in search results and earn 2.5× more bookings on average.
          </p>
        </div>
      </aside>
    </div>
  );
}
