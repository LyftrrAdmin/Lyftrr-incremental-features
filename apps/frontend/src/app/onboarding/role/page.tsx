'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth, useUser } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { config } from '@/config';
import { getDraft, type DraftFlow, type OnboardingDraft } from '@/lib/onboarding-draft-api';
import type { OnboardingPath, PlanTier } from '@lyftrr/types';

const ROLE_ENUM_MAP: Record<string, 'RISER' | 'LIFTER' | 'BOTH'> = {
  riser: 'RISER',
  lifter: 'LIFTER',
  both_riser_phase: 'BOTH',
  both_lifter_phase: 'BOTH',
};

const PLAN_LABELS: Record<string, string> = {
  rise: 'Rise',
  accelerate: 'Accelerate',
};

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { path: undefined as OnboardingPath | undefined, consentGiven: false };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const ROLES = [
  {
    id: 'riser' as const,
    icon: 'R',
    color: 'text-accent-cyan',
    bg: 'bg-teal-700',
    label: 'Riser',
    description: 'Get AI-powered career trajectories, skill roadmaps, and matched mentors to accelerate your growth.',
    next: 'Next: Career profile setup',
    href: '/onboarding/riser/step-1',
  },
  {
    id: 'lifter' as const,
    icon: 'L',
    color: 'text-accent-gold',
    bg: 'bg-amber-700',
    label: 'Lifter',
    description: 'Share your expertise, build your brand, and earn by guiding the next generation of professionals.',
    next: 'Next: Professional profile setup',
    href: '/onboarding/lifter/step-1',
  },
  {
    id: 'both' as const,
    icon: 'B',
    color: 'text-purple-400',
    bg: 'bg-purple-700',
    label: 'Both',
    description: 'Learn and earn. Get career guidance while also mentoring others in your area of expertise.',
    next: 'Next: Riser setup first, then Lifter',
    href: '/onboarding/riser/step-1',
  },
];

export default function RolePage() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const [isPersisting, setIsPersisting] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [redirectToast, setRedirectToast] = useState(false);

  useEffect(() => {
    if (user?.publicMetadata?.onboardingComplete) {
      setRedirectToast(true);
      const t = setTimeout(() => router.replace('/rise'), 2000);
      return () => clearTimeout(t);
    }
  }, [user, router]);
  const [resumePrompt, setResumePrompt] = useState<{
    draft: OnboardingDraft;
    href: string;
    draftFlow: DraftFlow;
  } | null>(null);
  const planTier = useSyncExternalStore(
    () => () => {},
    () => {
      const saved = sessionStorage.getItem('lyftrr_plan') as PlanTier | null;
      return (saved && PLAN_LABELS[saved]) ? saved : null;
    },
    () => null,
  );

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  if (!store || !userId) return null;

  async function handleSelect(role: typeof ROLES[0]) {
    if (isPersisting) return;
    setPersistError(null);
    setIsPersisting(true);

    const path: OnboardingPath = role.id === 'both' ? 'both_riser_phase' : role.id;

    try {
      const token = await getToken();
      if (!token) throw new Error('No auth token available');

      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/users/${userId}/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ role: ROLE_ENUM_MAP[path] }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed with status ${res.status}`);
      }

      store!.setPath(path);
      store!.setConsentGiven(true);

      const draftFlow: DraftFlow = path === 'lifter' ? 'lifter' : 'riser';
      const draft = await getDraft(userId!, draftFlow);
      const resumeUrl = draft?.fieldValues?._resumeStep;

      if (draft && typeof resumeUrl === 'string') {
        setResumePrompt({ draft, href: role.href, draftFlow });
      } else {
        router.push(role.href);
      }
    } catch (err) {
      setPersistError('Failed to save your role. Please try again.');
      console.error('[RolePage] role persist failed:', err);
    } finally {
      setIsPersisting(false);
    }
  }

  function handleResume() {
    if (!resumePrompt) return;
    const { _resumeStep, ...formData } = resumePrompt.draft.fieldValues;
    if (resumePrompt.draftFlow === 'riser') {
      store!.updateRiserData(formData as Parameters<NonNullable<typeof store>['updateRiserData']>[0]);
    } else {
      store!.updateLifterData(formData as Parameters<NonNullable<typeof store>['updateLifterData']>[0]);
    }
    router.push(_resumeStep as string);
    setResumePrompt(null);
  }

  function handleStartFresh() {
    if (!resumePrompt) return;
    router.push(resumePrompt.href);
    setResumePrompt(null);
  }

  const firstName = state.path ? '' : '';

  return (
    <>
    {redirectToast && (
      <div className="fixed top-4 right-4 z-50 px-4 py-3 rounded-xl text-sm font-medium shadow-lg bg-zinc-800 text-zinc-200 border border-zinc-700">
        You&apos;ve already completed onboarding — redirecting to your dashboard…
      </div>
    )}
    {resumePrompt && (
      <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-8 max-w-md w-full">
          <h2 className="text-xl font-bold text-white mb-2">Resume your progress?</h2>
          <p className="text-sm text-zinc-400 mb-6">
            You have unfinished onboarding. Pick up where you left off or start fresh.
          </p>
          <div className="flex gap-3">
            <button
              onClick={handleResume}
              className="flex-1 bg-accent-cyan text-zinc-950 font-bold py-3 rounded-xl hover:opacity-90 transition-opacity text-sm"
            >
              Continue
            </button>
            <button
              onClick={handleStartFresh}
              className="flex-1 bg-zinc-800 text-white font-semibold py-3 rounded-xl hover:bg-zinc-700 transition-colors text-sm"
            >
              Start fresh
            </button>
          </div>
        </div>
      </div>
    )}
    <div className="flex-1 flex items-center justify-center px-6 py-12">
    <div className="flex flex-col items-center w-full max-w-4xl">
      {planTier && (
        <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-[var(--color-accent-cyan)]/30 bg-[var(--color-accent-cyan)]/10 px-4 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-sm bg-[var(--color-accent-cyan)]" />
          <p className="text-sm text-[var(--color-accent-cyan)]">
            Your <span className="font-bold">{PLAN_LABELS[planTier]}</span> plan will be activated after setup
          </p>
        </div>
      )}
      <div className="text-center mb-10">
        <p className="text-sm text-text-secondary mb-1">Welcome, {firstName || 'there'}</p>
        <h1 className="text-4xl font-bold text-white mb-3">How do you want to grow?</h1>
        <p className="text-text-secondary">You can always switch or add a role later</p>
      </div>

      {persistError && (
        <p className="mb-4 text-sm text-red-400">{persistError}</p>
      )}

      <div className="flex flex-col md:flex-row gap-4 w-full">
        {ROLES.map((role) => (
          <button
            key={role.id}
            onClick={() => handleSelect(role)}
            disabled={isPersisting}
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-2xl p-8 flex flex-col items-center text-center hover:border-zinc-600 transition-all cursor-pointer group disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className={`w-16 h-16 rounded-xl ${role.bg} flex items-center justify-center mb-4`}>
              <span className="text-2xl font-bold text-white">{role.icon}</span>
            </div>
            <h2 className={`text-xl font-bold mb-3 ${role.color}`}>{role.label}</h2>
            <p className="text-sm text-text-secondary mb-6 leading-relaxed">{role.description}</p>
            <p className="text-xs text-zinc-600 mt-auto">{role.next}</p>
          </button>
        ))}
      </div>
    </div>
    </div>
    </>
  );
}
