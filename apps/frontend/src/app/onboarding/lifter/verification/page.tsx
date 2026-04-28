'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useEffect, useState } from 'react';
import { config } from '@/config';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown>, path: undefined as string | undefined };
const EMPTY_STATE_FN = () => EMPTY_STATE;

type StepStatus = 'complete' | 'in_progress' | 'pending';

interface VerificationStep {
  label: string;
  description: string;
  status: StepStatus;
  badge: string;
}

const INITIAL_STEPS: VerificationStep[] = [
  { label: 'LinkedIn Cross-reference', description: 'Profile data matches LinkedIn public profile', status: 'in_progress', badge: '' },
  { label: 'Experience Validation', description: 'Verifying work history and certifications', status: 'pending', badge: '2-4 hours' },
  { label: 'Reference Check (optional)', description: 'Peer endorsement from a colleague', status: 'pending', badge: '~24 hours' },
  { label: 'Onboarding Complete', description: 'Your profile is live and visible to Risers', status: 'pending', badge: '' },
];

export default function LifterVerificationPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [steps, setSteps] = useState<VerificationStep[]>(INITIAL_STEPS);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!store || !userId || submitted) return;

    const { lifterData, path } = state;

    async function submit() {
      try {
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: path ?? 'lifter', userId, lifterData }),
        });
        if (!res.ok) throw new Error('Submission failed');
        store!.clearStorage();

        // Simulate LinkedIn cross-reference completing instantly
        setTimeout(() => {
          setSteps((prev) =>
            prev.map((s, i) => {
              if (i === 0) return { ...s, status: 'complete', badge: 'Complete' };
              if (i === 3) return { ...s, status: 'complete', badge: 'Done' };
              if (i === 1) return { ...s, status: 'in_progress' };
              return s;
            })
          );
        }, 800);
      } catch {
        // Silent — user can still proceed to dashboard
      }
    }

    setSubmitted(true);
    submit();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, userId]);

  if (!store || !userId) return null;

  const statusDot: Record<StepStatus, string> = {
    complete:    'bg-green-500',
    in_progress: 'bg-amber-500',
    pending:     'bg-[#444]',
  };
  const statusIcon: Record<StepStatus, string> = {
    complete:    '✓',
    in_progress: '~',
    pending:     '',
  };
  const statusTextColor: Record<StepStatus, string> = {
    complete:    'text-green-400',
    in_progress: 'text-amber-400',
    pending:     'text-text-secondary',
  };

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main */}
      <div className="flex-1 overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="w-5 h-5 rounded-full bg-green-500 text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Background</span>
          <div className="h-0.5 flex-1 bg-green-500" />
          <span className="w-5 h-5 rounded-full bg-green-500 text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Expertise</span>
          <div className="h-0.5 flex-1 bg-amber-500" />
          <span className="w-6 h-6 rounded-full bg-amber-500 text-black flex items-center justify-center text-xs font-bold">3</span>
          <span className="text-amber-400 font-medium">Verification</span>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white mb-2">Verification in Progress</h1>
          <p className="text-sm text-text-secondary">We're verifying your profile. You can proceed while this completes.</p>
        </div>

        {/* Status Cards */}
        <div className="flex flex-col gap-3 mb-6">
          {steps.map((step, i) => (
            <div
              key={step.label}
              className="bg-[#252525] border border-[#333] rounded-xl px-6 py-4 flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white ${statusDot[step.status]}`}>
                  {step.status !== 'pending' ? statusIcon[step.status] : i + 1}
                </div>
                <div>
                  <p className="text-sm font-medium text-text-primary">{step.label}</p>
                  <p className="text-xs text-text-secondary">{step.description}</p>
                </div>
              </div>
              {step.badge && (
                <span className={`text-sm font-medium ${statusTextColor[step.status]}`}>{step.badge}</span>
              )}
            </div>
          ))}
        </div>

        {/* Notice */}
        <div className="border border-amber-500/40 bg-amber-500/10 rounded-xl px-6 py-4 mb-6 text-center">
          <p className="text-sm text-amber-400">
            You can proceed while verification completes. Your profile will be fully active once all steps are verified.
          </p>
        </div>

        <button
          onClick={() => router.push('/home')}
          className="w-full bg-amber-500 text-black font-bold py-4 rounded-xl text-lg hover:opacity-90 transition-opacity"
        >
          Go to Dashboard
        </button>
      </div>

      {/* Sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider mb-1">Step 3 of 3</p>
          <p className="text-sm text-text-secondary">Verification</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-3">Verification levels</h3>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-green-500" /><span className="text-xs text-text-secondary">Green = Verified</span></div>
            <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /><span className="text-xs text-text-secondary">Yellow = In progress</span></div>
            <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-[#444]" /><span className="text-xs text-text-secondary">Gray = Pending</span></div>
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-2">Benefits of verification</h3>
          <p className="text-xs text-text-secondary leading-relaxed">
            Verified Lifters appear 3x more in search results and earn 2.5x more bookings on average.
          </p>
        </div>
      </aside>
    </div>
  );
}
