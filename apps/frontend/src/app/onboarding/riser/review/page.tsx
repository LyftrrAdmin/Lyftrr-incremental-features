'use client';

import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useState } from 'react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { PRIVACY_NOTICE_VERSION, SKILLS } from '@lyftrr/constants';

const EMPTY_SUBSCRIBE = () => () => { };
const EMPTY_STATE = { riserData: {} as Record<string, unknown>, path: undefined as string | undefined };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const AVATAR_COLORS = ['#f97316', '#ec4899', '#3b82f6', '#10b981', '#f59e0b'];

const C = {
  subtitle: '#A9A5A5',
  label: '#A9A5A5',
  inputBorder: '#3A3A3D',
  cardBg: 'rgba(18,23,30,0.4)',
} as const;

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
        body: JSON.stringify({ privacyNoticeVersion: PRIVACY_NOTICE_VERSION, }),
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
    <div className="fixed inset-0 z-50 bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10">

      {/* Ambient glows */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto min-h-0">

        {/* Left brand panel */}
        <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-between relative overflow-hidden bg-[rgba(18,23,30,0.5)] border border-auth-border backdrop-blur-[6px] rounded-[40px] px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">
          <div className="absolute inset-0 bg-[url(/lyftrr-bg-1.png)] bg-cover bg-center rounded-[40px] pointer-events-none" />
          <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />

          <div className="relative z-10">
            <p className="font-outfit font-normal text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">Welcome to</p>
            <p className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight brand-gradient-text">Lyftrr</p>
          </div>

          <div className="relative z-10 flex flex-col gap-5 xl:gap-6 2xl:gap-7">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-brand-green">★</span>
                <span className="font-outfit font-normal text-sm xl:text-[16px] text-auth-text">Trustpilot</span>
              </div>
              <div className="flex items-center gap-3 mb-1">
                <span className="font-outfit font-normal text-3xl xl:text-[40px] leading-none text-auth-text">4.8</span>
                <div className="flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className="text-brand-green">★</span>
                  ))}
                </div>
              </div>
              <p className="font-outfit font-normal text-sm xl:text-[16px] text-auth-muted">1,250+ reviews</p>
            </div>
            <div>
              <p className="font-outfit font-semibold text-xl xl:text-2xl 2xl:text-[30px] leading-snug text-auth-text">
                Trusted by thousands of users
              </p>
              <p className="font-outfit font-normal text-sm xl:text-[16px] leading-relaxed text-auth-dim mt-2">
                Join a community that&apos;s already building better careers, together
              </p>
            </div>
            <div className="inline-flex items-center gap-3 h-[54px] xl:h-[62px] bg-[linear-gradient(180deg,rgba(234,234,234,0.15)_0%,rgba(234,234,234,0.25)_100%)] backdrop-blur-sm rounded-2xl px-5 xl:pl-7 xl:pr-5 w-fit">
              <div className="flex">
                {AVATAR_COLORS.map((color, i) => (
                  <div key={i} className="size-7 xl:size-[34px] rounded-full border-[1.41px] border-auth-avatar-ring shrink-0"
                    style={{ background: color, marginLeft: i === 0 ? 0 : -8 }} />
                ))}
              </div>
              <div>
                <p className="font-outfit text-sm font-bold text-white leading-5 m-0">20K+</p>
                <p className="font-outfit text-xs font-normal text-auth-faint leading-4 m-0">Users</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right card */}
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0 overflow-hidden">
          <div className="flex flex-col flex-1 overflow-y-auto px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[72px]">

            {/* Logo */}
            <img src="/logo.svg" alt="Lyftrr" className="shrink-0 h-[29px] xl:h-[32px] w-auto self-start mb-6 xl:mb-8" />

            {/* 5-segment progress bar — final step, fully filled */}
            <div className="shrink-0 flex gap-2 mb-8" role="progressbar" aria-valuenow={5} aria-valuemax={5}>
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="h-[3px] flex-1 rounded-[1px] brand-gradient-bg" />
              ))}
            </div>

            {/* Heading */}
            <h1 className="shrink-0 font-outfit font-medium text-3xl xl:text-[36px] leading-tight text-white m-0 mb-2">
              Review your profile
            </h1>
            <p className="shrink-0 font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
              Verify everything looks correct before we generate your career trajectory.
            </p>

            {/* Completeness bar */}
            <div className="shrink-0 flex items-center gap-3 mb-5 xl:mb-6">
              <div className="flex-1 h-1.5 bg-elevated rounded-full overflow-hidden">
                <div className="h-full brand-gradient-bg rounded-full transition-all" style={{ width: `${completeness}%` }} />
              </div>
              <span className={`font-outfit text-xs font-semibold tabular-nums shrink-0 ${completeness >= 80 ? 'text-brand-green' : ''}`} style={completeness >= 80 ? undefined : { color: C.subtitle }}>
                {completeness}% complete
              </span>
            </div>

            <div className="shrink-0 flex flex-col gap-4 mb-6 xl:mb-8">
              {/* Role + Aspiration card */}
              <div className="rounded-xl border px-5 py-4" style={{ background: C.cardBg, borderColor: C.inputBorder }}>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="font-outfit font-semibold text-sm text-white m-0">Role + Aspiration</h2>
                  <button
                    onClick={() => router.push('/onboarding/riser/step-1')}
                    className="font-outfit font-semibold text-sm text-brand-cyan hover:opacity-80 transition-opacity cursor-pointer bg-transparent border-none p-0"
                  >
                    Edit
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-y-3 gap-x-4">
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Current Role</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.current_role as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Experience</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.years_experience as string) ?? '—'} yrs</p>
                  </div>
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Target Role</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.target_role as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Timeline</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.target_timeline as string) ?? '—'}</p>
                  </div>
                  {!!riserData.career_ambition && (
                    <div className="col-span-2">
                      <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Ambition</p>
                      <p className="font-urbanist text-sm italic m-0" style={{ color: C.subtitle }}>&ldquo;{String(riserData.career_ambition)}&rdquo;</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Skills + Industry card */}
              <div className="rounded-xl border px-5 py-4" style={{ background: C.cardBg, borderColor: C.inputBorder }}>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="font-outfit font-semibold text-sm text-white m-0">Skills + Industry</h2>
                  <button
                    onClick={() => router.push('/onboarding/riser/step-2')}
                    className="font-outfit font-semibold text-sm text-brand-cyan hover:opacity-80 transition-opacity cursor-pointer bg-transparent border-none p-0"
                  >
                    Edit
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 mb-4">
                  {skills.map((key) => (
                    <span
                      key={key}
                      className="px-3 py-1 rounded-lg border font-outfit text-sm font-medium text-white"
                      style={{ background: 'rgba(11,155,193,0.12)', borderColor: 'rgba(11,155,193,0.4)' }}
                    >
                      {SKILLS[key]?.label ?? key}
                    </span>
                  ))}
                  {skills.length === 0 && <p className="font-urbanist text-xs m-0" style={{ color: C.subtitle }}>No skills added</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Industry</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.industry as string) ?? '—'}</p>
                  </div>
                  <div>
                    <p className="font-outfit text-[11px] uppercase tracking-wider m-0 mb-0.5" style={{ color: C.subtitle }}>Function</p>
                    <p className="font-urbanist text-[16px] text-white font-medium m-0">{(riserData.professional_function as string) ?? '—'}</p>
                  </div>
                </div>
              </div>

              {/* What happens next + Privacy */}
              {/* <div className="rounded-xl border px-5 py-4" style={{ background: C.cardBg, borderColor: C.inputBorder }}>
                <h2 className="font-outfit font-semibold text-sm text-white m-0 mb-3">What happens next</h2>
                <div className="flex flex-col gap-2">
                  {[
                    'AI analyzes your career data',
                    'Maps skill gaps & opportunities',
                    'Generates 3–4 trajectory options',
                    'Calculates ROI projections',
                    'You pick the best path forward',
                  ].map((step, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="font-outfit text-xs font-bold text-brand-cyan shrink-0 mt-0.5">{i + 1}.</span>
                      <span className="font-urbanist text-xs" style={{ color: C.subtitle }}>{step}</span>
                    </div>
                  ))}
                </div>
                <div className="h-px bg-divider my-4" />
                <p className="font-outfit text-[11px] font-semibold uppercase tracking-wider text-brand-cyan m-0 mb-1.5">Privacy</p>
                <p className="font-urbanist text-xs leading-relaxed m-0" style={{ color: C.subtitle }}>
                  Your data is processed securely and never shared. Trajectories are personalized to you.
                </p>
              </div> */}
            </div>

            {error && (
              <div className="shrink-0 rounded-xl border border-accent-red/30 bg-accent-red/10 px-4 py-3 mb-4">
                <p className="font-urbanist text-sm text-accent-red m-0">{error}</p>
              </div>
            )}

            {/* Generate button */}
            <button
              onClick={handleGenerate}
              disabled={submitting}
              className="shrink-0 w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 bg-auth-btn flex items-center justify-center gap-2"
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
            <p className="shrink-0 font-urbanist text-center text-xs m-0 mt-3" style={{ color: C.subtitle }}>Typically takes 30–35 seconds</p>

            {/* Back link */}
            <button
              type="button"
              onClick={() => router.push('/onboarding/riser/step-2')}
              className="shrink-0 font-outfit text-sm mt-6 flex items-center justify-center gap-1.5 mx-auto hover:text-white transition-colors cursor-pointer bg-transparent border-none"
              style={{ color: C.subtitle }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back to Skills
            </button>

          </div>
        </div>

      </div>
    </div>
  );
}
