'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useEffect, useState } from 'react';
import type { OnboardingPath, PlanTier } from '@lyftrr/types';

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
  const router = useRouter();
  const [planTier, setPlanTier] = useState<PlanTier | null>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem('lyftrr_plan') as PlanTier | null;
    if (saved && PLAN_LABELS[saved]) setPlanTier(saved);
  }, []);

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  if (!store || !userId) return null;

  function handleSelect(role: typeof ROLES[0]) {
    const path: OnboardingPath = role.id === 'both' ? 'both_riser_phase' : role.id;
    store!.setPath(path);
    store!.setConsentGiven(true);
    router.push(role.href);
  }

  const firstName = state.path ? '' : '';

  return (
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

      <div className="flex flex-col md:flex-row gap-4 w-full">
        {ROLES.map((role) => (
          <button
            key={role.id}
            onClick={() => handleSelect(role)}
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-2xl p-8 flex flex-col items-center text-center hover:border-zinc-600 transition-all cursor-pointer group"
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
  );
}
