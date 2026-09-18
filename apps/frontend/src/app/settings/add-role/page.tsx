'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useUser } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { getDraft, type DraftFlow } from '@/lib/onboarding-draft-api';
import { RISER_HOME_URL, LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import type { OnboardingPath } from '@lyftrr/types';

const ROLE_INFO = {
  riser: {
    label: 'Riser',
    addLabel: 'Become a Lifter',
    addingRole: 'lifter' as const,
    apiRole: 'LIFTER' as const,
    onboardingPath: 'lifter' as OnboardingPath,
    onboardingHref: '/onboarding/lifter/step-1',
    description: 'Share your expertise. Mentor Risers on the career moves you’ve already made.',
  },
  lifter: {
    label: 'Lifter',
    addLabel: 'Become a Riser',
    addingRole: 'riser' as const,
    apiRole: 'RISER' as const,
    onboardingPath: 'riser' as OnboardingPath,
    onboardingHref: '/onboarding/riser/step-1',
    description: 'Get your own AI-generated career trajectory and learn from other Lifters.',
  },
} as const;

export default function AddRolePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const { store, userId } = useHydrateOnboardingStore();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userType = user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined;
  const onboardingPhase = user?.publicMetadata?.onboarding_phase as string | undefined;
  // user_type only merges to 'both' once the added role's onboarding actually
  // completes (see onboarding.service.ts) — while it's mid-flight, userType
  // is still the account's original single role and onboarding_phase is the
  // only signal that an add-role attempt is already underway. Resumable
  // indefinitely: no expiry on this state, ever.
  const isResumingAddRole =
    (userType === 'riser' && onboardingPhase === 'adding_lifter_role') ||
    (userType === 'lifter' && onboardingPhase === 'adding_riser_role');

  async function handleAddRole() {
    if (!userType || userType === 'both' || !store || !userId || submitting) return;
    const info = ROLE_INFO[userType];
    setError(null);
    setSubmitting(true);

    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/${userId}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: info.apiRole }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed with status ${res.status}`);
      }

      store.setPath(info.onboardingPath);
      store.setConsentGiven(true);

      const draftFlow: DraftFlow = info.addingRole;
      const draft = await getDraft(userId, draftFlow);
      const resumeStep = draft?.fieldValues?._resumeStep;

      router.push(typeof resumeStep === 'string' ? resumeStep : info.onboardingHref);
    } catch (err) {
      setError('Could not add this role. Try again.');
      console.error('[AddRolePage] add-role failed:', err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Add a Role</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              You don&apos;t need a second account to be both a Riser and a Lifter.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/settings/profile" className="transition-colors hover:text-white">
              Settings
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Add a Role</span>
          </p>
        </header>

        {!isLoaded || !isSignedIn ? (
          <p className="font-outfit text-sm text-dash-text-quiet">
            {!isLoaded ? 'Loading…' : 'Sign in to manage your roles.'}
          </p>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

            <div className="min-w-0 flex-1">
              {userType === 'both' ? (
                <section className="rounded-[24px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 sm:p-8 lg:rounded-[40px]">
                  <p className="font-outfit text-[18px] font-semibold text-white">You already have both roles</p>
                  <p className="mt-2 font-outfit text-sm text-dash-text-faint">
                    Switch between your Riser and Lifter dashboards any time from the top bar.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link
                      href={RISER_HOME_URL}
                      className="brand-gradient-bg rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-black"
                    >
                      Go to Riser Dashboard
                    </Link>
                    <Link
                      href={LIFTER_HOME_URL}
                      className="rounded-[10px] border border-dash-card-border px-5 py-2.5 font-outfit text-sm font-semibold text-white transition-colors hover:border-white/30"
                    >
                      Go to Lifter Dashboard
                    </Link>
                  </div>
                </section>
              ) : userType === 'riser' || userType === 'lifter' ? (
                <section className="rounded-[24px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 sm:p-8 lg:rounded-[40px]">
                  <p className="font-outfit text-[18px] font-semibold text-white">
                    {isResumingAddRole
                      ? `Resume becoming a ${ROLE_INFO[userType].addingRole === 'lifter' ? 'Lifter' : 'Riser'}`
                      : ROLE_INFO[userType].addLabel}
                  </p>
                  <p className="mt-2 font-outfit text-sm text-dash-text-faint">
                    {isResumingAddRole
                      ? `You started setting this up earlier and didn't finish — pick up right where you left off. Your existing ${ROLE_INFO[userType].label} profile and history are untouched.`
                      : `${ROLE_INFO[userType].description} Your existing ${ROLE_INFO[userType].label} profile and history stay exactly as they are — this only adds the ${ROLE_INFO[userType].addingRole} side, it never replaces what you already have.`}
                  </p>

                  {error && <p className="mt-4 font-outfit text-sm text-dash-badge-red">{error}</p>}

                  <button
                    type="button"
                    onClick={() => void handleAddRole()}
                    disabled={submitting}
                    className="brand-gradient-bg mt-5 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? 'Setting up…' : isResumingAddRole ? 'Resume Setup' : ROLE_INFO[userType].addLabel}
                  </button>
                </section>
              ) : (
                <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
