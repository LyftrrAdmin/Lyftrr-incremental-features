'use client';

import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useState } from 'react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { PRIVACY_NOTICE_VERSION, SKILLS } from '@lyftrr/constants';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown>, path: undefined as string | undefined };
const EMPTY_STATE_FN = () => EMPTY_STATE;

type CompleteErrorBody = { error?: string; message?: string; invalidKeys?: string[] };

function completionErrorMessage(status: number, body: CompleteErrorBody): string {
  switch (body.error) {
    case 'too_few_skills':
      return `${body.message ?? 'At least 3 skills are required'} — use Edit on Skills + Industry to add more.`;
    case 'too_many_skills':
      return `${body.message ?? 'Too many skills'} — use Edit on Skills + Industry to remove some.`;
    case 'invalid_skill_keys':
      return `These skills couldn't be accepted: ${(body.invalidKeys ?? []).join(', ')}. Edit your skills and try again.`;
    case 'consent_required':
      return 'We need your consent to the privacy notice before generating. Please try again.';
    case 'skills_catalog_unavailable':
      return 'The skills catalog is temporarily unavailable. Please try again in a moment.';
    default:
      break;
  }
  if (body.message) return body.message;
  if (status === 401) return 'Your session expired. Please sign in again.';
  return 'Something went wrong. Please try again.';
}

export default function RiserReviewPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  if (!store || !userId) return null;

  const { riserData, path } = state;
  const skills = (riserData.skills as string[]) ?? [];
  const completeness = Math.min(100, Math.round(
    (riserData.current_role ? 20 : 0) +
    (riserData.target_role ? 20 : 0) +
    (skills.length >= 3 ? 25 : 0) +
    (riserData.industry ? 20 : 0) +
    (riserData.career_ambition ? 15 : 0)
  ));

  async function handleGenerate() {
    if (!store || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({privacyNoticeVersion: PRIVACY_NOTICE_VERSION,}),
      });

      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path ?? 'riser', riserData }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as CompleteErrorBody;
        throw new Error(completionErrorMessage(res.status, body));
      }
      // authedFetch already reloaded the Clerk session above (backend signaled the
      // onboardingComplete=true metadata change via SESSION_REFRESH_HEADER) — this is
      // just a short extra buffer before the hard nav below, for the cookie write to
      // fully settle before the proxy middleware reads it on the next request.
      await new Promise(r => setTimeout(r, 300));
      store.clearStorage();
      if (path === 'both_riser_phase') {
        store.transitionToBothLifterPhase();
        router.push('/onboarding/lifter/step-1');
      } else {
        window.location.href = '/your-trajectory-matches';
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-1 flex bg-zinc-950">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Role', done: true, active: false },
              { num: 2, label: 'Skills', done: true, active: false },
              { num: 3, label: 'Review', done: false, active: true },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.done || step.active ? 'bg-accent-cyan text-zinc-950' : 'bg-zinc-900 text-zinc-600',
                  ].join(' ')}>
                    {step.done ? '✓' : step.num}
                  </div>
                  <span className={['text-sm font-medium', (step.active || step.done) ? 'text-white' : 'text-zinc-600'].join(' ')}>
                    {step.label}
                  </span>
                </div>
                {i < 2 && <div className={['mx-4 h-px w-12', step.done ? 'bg-accent-cyan/50' : 'bg-zinc-800'].join(' ')} />}
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-10 py-8 max-w-2xl w-full mx-auto">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-white mb-1">Review your profile</h1>
              <p className="text-sm text-zinc-400">Verify everything looks correct before we generate your career trajectory.</p>
            </div>

            <div className="flex flex-col gap-4">
              {/* Completeness bar */}
              <div className="flex items-center gap-3 mb-2">
                <div className="flex-1 h-1.5 bg-zinc-900 rounded-sm">
                  <div className="h-full bg-accent-cyan rounded-sm transition-all" style={{ width: `${completeness}%` }} />
                </div>
                <span className={['text-xs font-semibold tabular-nums', completeness >= 80 ? 'text-accent-cyan' : 'text-zinc-400'].join(' ')}>
                  {completeness}% complete
                </span>
              </div>

              {/* Role + Aspiration card */}
              <div className="bg-base border border-zinc-800 rounded-xl p-5">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-sm font-bold text-white">Role + Aspiration</h2>
                  <button
                    onClick={() => router.push('/onboarding/riser/step-1')}
                    className="text-xs font-semibold text-accent-cyan hover:opacity-80 transition-opacity"
                  >
                    Edit
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Current Role</p>
                    <p className="text-white font-medium">{(riserData.current_role as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Experience</p>
                    <p className="text-white font-medium">{(riserData.years_experience as string) ?? '—'} yrs</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Target Role</p>
                    <p className="text-white font-medium">{(riserData.target_role as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Timeline</p>
                    <p className="text-white font-medium">{(riserData.target_timeline as string) ?? '—'}</p>
                  </div>
                  {!!riserData.career_ambition && (
                    <div className="col-span-2">
                      <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Ambition</p>
                      <p className="text-zinc-400 text-sm italic">&ldquo;{String(riserData.career_ambition)}&rdquo;</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Skills + Industry card */}
              <div className="bg-base border border-zinc-800 rounded-xl p-5">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-sm font-bold text-white">Skills + Industry</h2>
                  <button
                    onClick={() => router.push('/onboarding/riser/step-2')}
                    className="text-xs font-semibold text-accent-cyan hover:opacity-80 transition-opacity"
                  >
                    Edit
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 mb-4">
                  {skills.map((key) => (
                    <span key={key} className="px-2.5 py-1 rounded-md border border-accent-cyan/40 bg-accent-cyan/10 text-accent-cyan text-xs font-medium">
                      {SKILLS[key]?.label ?? key}
                    </span>
                  ))}
                  {skills.length === 0 && <p className="text-xs text-zinc-600">No skills added</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Industry</p>
                    <p className="text-white font-medium">{(riserData.industry as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-wider mb-0.5">Function</p>
                    <p className="text-white font-medium">{(riserData.professional_function as string) ?? '—'}</p>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3">
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}

              {/* Generate button */}
              <button
                onClick={handleGenerate}
                disabled={submitting}
                className="w-full bg-accent-cyan text-zinc-950 font-bold py-4 rounded-xl text-base hover:opacity-90 active:scale-[0.99] disabled:opacity-50 transition-all shadow-[0_0_30px_rgba(78,205,196,0.3)] mt-2 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                    Generating…
                  </>
                ) : (
                  <>
                    Generate My Trajectory
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </>
                )}
              </button>
              <p className="text-center text-xs text-zinc-600">Typically takes 30–35 seconds</p>
            </div>
          </div>
        </div>

        {/* Sticky back footer */}
        <div className="border-t border-zinc-900 bg-zinc-950 px-10 py-4 flex items-center justify-center">
          <div className="flex items-center justify-start max-w-2xl w-full">
            <button
              type="button"
              onClick={() => router.push('/onboarding/riser/step-2')}
              className="text-sm text-zinc-600 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Skills
            </button>
          </div>
        </div>
      </div>

      {/* Right sidebar */}
      <aside className="w-72 bg-zinc-950 border-l border-base px-7 py-8 hidden lg:flex flex-col gap-7">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-1.5 h-1.5 rounded-sm bg-accent-cyan" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-accent-cyan">Step 3 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Review & Generate</p>
          <p className="text-xs text-zinc-600 mt-1">Final step</p>
        </div>

        <div className="h-px bg-zinc-900" />

        <div>
          <p className="text-xs font-bold text-white mb-3">What happens next</p>
          <div className="flex flex-col gap-2.5">
            {[
              'AI analyzes your career data',
              'Maps skill gaps & opportunities',
              'Generates 3–4 trajectory options',
              'Calculates ROI projections',
              'You pick the best path forward',
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <span className="text-accent-cyan text-xs font-bold shrink-0 mt-0.5">{i + 1}.</span>
                <span className="text-xs text-zinc-500">{step}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-accent-cyan mb-1.5">Privacy</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Your data is processed securely and never shared. Trajectories are personalized to you.
          </p>
        </div>
      </aside>
    </div>
  );
}
