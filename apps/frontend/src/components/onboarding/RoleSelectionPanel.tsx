'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useUser } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { config } from '@/config';
import { getDraft, clearDraft, type DraftFlow, type OnboardingDraft } from '@/lib/onboarding-draft-api';
import { authedFetch } from '@/lib/authed-fetch';
import { TwoPanelShell } from '@/components/auth/TwoPanelShell';
import type { OnboardingPath } from '@lyftrr/types';

const ROLE_ENUM_MAP: Record<string, 'RISER' | 'LIFTER' | 'BOTH'> = {
  riser: 'RISER',
  lifter: 'LIFTER',
  both_riser_phase: 'BOTH',
  both_lifter_phase: 'BOTH',
};

const EMPTY_SUBSCRIBE = () => () => { };
const EMPTY_STATE = { path: undefined as OnboardingPath | undefined, consentGiven: false };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const ROLES = [
  {
    id: 'riser' as const,
    label: 'Riser',
    description: "Build the career you've envisioned.",
    href: '/onboarding/riser/step-1',
    initial: 'R',
  },
  {
    id: 'lifter' as const,
    label: 'Lifter',
    description: 'Share expertise. Shape future careers.',
    href: '/onboarding/lifter/step-1',
    initial: 'L',
  },
  {
    id: 'both' as const,
    label: 'Dual (Riser & Lifter)',
    description: 'Grow yourself. Empower others too.',
    href: '/onboarding/riser/step-1',
    initial: 'D',
  },
] as const;

type RoleId = typeof ROLES[number]['id'];

const C = {
  subtitle: '#A9A5A5',
  radioEmpty: '#5B5B5B',
  cardBg: 'rgba(18,23,30,0.4)',
} as const;

function CheckIcon() {
  return (
    <svg width="11" height="9" viewBox="0 0 11 9" fill="none">
      <path d="M1 4.5L3.8 7.5L10 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RoleSelectionPanel() {
  const { store, userId } = useHydrateOnboardingStore();
  const { user } = useUser();
  const router = useRouter();

  const [selected, setSelected] = useState<RoleId | null>(null);
  const [isPersisting, setIsPersisting] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [redirectToast, setRedirectToast] = useState(false);
  const [resumePrompt, setResumePrompt] = useState<{
    draft: OnboardingDraft;
    href: string;
    draftFlow: DraftFlow;
  } | null>(null);

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  useEffect(() => {
    if (user?.publicMetadata?.onboardingComplete) {
      setRedirectToast(true);
      const t = setTimeout(() => router.replace('/rise'), 2000);
      return () => clearTimeout(t);
    }
  }, [user, router]);

  useEffect(() => {
    if (state.path && !selected) {
      const match = ROLES.find(r =>
        r.id === state.path || (state.path === 'both_riser_phase' && r.id === 'both')
      );
      if (match) setSelected(match.id);
    }
  }, [state.path, selected]);

  async function handleProceed() {
    if (!selected || isPersisting || !store || !userId) return;
    const role = ROLES.find(r => r.id === selected)!;
    setPersistError(null);
    setIsPersisting(true);

    const path: OnboardingPath = role.id === 'both' ? 'both_riser_phase' : role.id;

    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: ROLE_ENUM_MAP[path] }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed with status ${res.status}`);
      }

      store.setPath(path);
      store.setConsentGiven(true);

      const draftFlow: DraftFlow = path === 'lifter' ? 'lifter' : 'riser';
      const draft = await getDraft(userId, draftFlow);
      const resumeUrl = draft?.fieldValues?._resumeStep;

      if (draft && typeof resumeUrl === 'string') {
        setResumePrompt({ draft, href: role.href, draftFlow });
      } else {
        router.push(role.href);
      }
    } catch (err) {
      setPersistError('Failed to save your role. Please try again.');
      console.error('[RoleSelectionPanel] role persist failed:', err);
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

  async function handleStartFresh() {
    if (!resumePrompt) return;
    // Previously this only navigated, leaving the old draft in place — it
    // could resurface via getDraft() on the next resume-prompt check.
    store?.clearStorage();
    await clearDraft(resumePrompt.draftFlow).catch(() => {
      /* best-effort — client state is already cleared either way */
    });
    router.push(resumePrompt.href);
    setResumePrompt(null);
  }

  if (!store || !userId) return null;

  return (
    <>
      {/* Already-completed toast */}
      {redirectToast && (
        <div className="fixed top-4 right-4 z-[60] px-4 py-3 rounded-xl text-sm font-medium shadow-lg bg-elevated text-text-secondary border border-divider">
          You&apos;ve already completed onboarding — redirecting…
        </div>
      )}

      {/* Resume-draft modal */}
      {resumePrompt && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] px-4">
          <div className="bg-elevated border border-divider rounded-2xl p-8 max-w-md w-full">
            <h2 className="font-outfit text-xl font-bold text-white mb-2">Resume your progress?</h2>
            <p className="font-urbanist text-sm mb-6" style={{ color: C.subtitle }}>
              You have unfinished onboarding. Pick up where you left off or start fresh.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleResume}
                className="flex-1 brand-gradient-bg text-white font-outfit font-semibold py-3 rounded-xl transition-opacity hover:opacity-90 text-sm"
              >
                Continue
              </button>
              <button
                onClick={() => void handleStartFresh()}
                className="flex-1 bg-surface text-white font-outfit font-semibold py-3 rounded-xl hover:bg-elevated transition-colors text-sm border border-divider"
              >
                Start fresh
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen two-card shell — overlays the onboarding layout. Hidden
          while the resume-draft modal is up: it used to stay mounted behind
          that modal, so choosing a role and hitting a resumable draft made
          "Choose your path" visibly render a second time, dimmed, under the
          prompt. */}
      {!resumePrompt && (
        <TwoPanelShell variant="overlay">
          <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

            {/* Logo */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto mb-6 xl:mb-8 self-start" />

            {/* 5-segment progress bar — step 1 active */}
            <div className="flex gap-2 mb-8" role="progressbar" aria-valuenow={1} aria-valuemax={5}>
              {[1, 2, 3, 4, 5].map(i => (
                <div
                  key={i}
                  className={`h-[3px] flex-1 rounded-[1px] ${i <= 2 ? 'brand-gradient-bg' : 'bg-elevated'}`}
                />
              ))}
            </div>

            {/* Heading */}
            <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
              Choose your path
            </h1>
            <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
              You can switch or add roles later too
            </p>

            {/* Role cards */}
            <div className="flex flex-col gap-3 flex-1">
              {ROLES.map(role => {
                const isSelected = selected === role.id;
                return (
                  <button
                    key={role.id}
                    onClick={() => setSelected(role.id)}
                    disabled={isPersisting}
                    className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl border transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${isSelected
                        ? 'border-brand-cyan bg-[rgba(11,155,193,0.08)]'
                        : 'border-auth-border bg-[rgba(18,23,30,0.5)] hover:border-auth-muted'
                      }`}
                  >
                    {/* Icon */}
                    <div className={`w-11 h-11 xl:w-12 xl:h-12 rounded-xl shrink-0 flex items-center justify-center ${isSelected ? 'bg-[rgba(11,155,193,0.2)]' : 'bg-[rgba(255,255,255,0.06)]'}`}>
                      <span className="font-outfit font-bold text-[16px] text-white">{role.initial}</span>
                    </div>

                    {/* Text */}
                    <div className="flex-1 min-w-0">
                      <p className="font-outfit font-medium text-[16px] text-white m-0">{role.label}</p>
                      <p className="font-urbanist font-normal text-sm m-0 mt-0.5" style={{ color: C.subtitle }}>
                        {role.description}
                      </p>
                    </div>

                    {/* Radio / check */}
                    {isSelected ? (
                      <div className="shrink-0 w-[22px] h-[22px] rounded-full brand-gradient-bg flex items-center justify-center">
                        <CheckIcon />
                      </div>
                    ) : (
                      <div className="shrink-0 w-[22px] h-[22px] rounded-full border-2" style={{ borderColor: C.radioEmpty }} />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Error */}
            {persistError && (
              <p className="font-outfit text-sm text-accent-red mt-3 text-center">{persistError}</p>
            )}

            {/* Proceed */}
            <button
              onClick={handleProceed}
              disabled={!selected || isPersisting}
              className="w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white mt-6 xl:mt-8 transition-colors cursor-pointer disabled:cursor-not-allowed bg-auth-btn disabled:opacity-40"
            >
              {isPersisting ? 'Saving…' : 'Proceed'}
            </button>

          </div>
        </TwoPanelShell>
      )}
    </>
  );
}
