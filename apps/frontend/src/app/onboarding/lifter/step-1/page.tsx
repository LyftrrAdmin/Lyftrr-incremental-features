'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { Suspense, useSyncExternalStore, useState, useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { fetchLifterMe } from '@/lib/lifter-me';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { OnboardingStepBar } from '@/components/onboarding/OnboardingStepBar';
import { INDUSTRY_OPTIONS } from '@/lib/user-profile';
import type { ExperienceBand } from '@lyftrr/types';
import { LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH } from '@lyftrr/constants';

const EMPTY_SUBSCRIBE = () => () => { };
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

// Lifters require min. 3 years — intentionally omits the '0-2' canonical band.
const EXP_OPTIONS = ['3-5', '6-10', '10-15', '15+'] as const satisfies readonly ExperienceBand[];
const PRESET_CERTS = ['PMP', 'AWS Certified', 'CKA (CKAD)'] as const;

const INPUT_CLASS =
  'h-[46px] xl:h-[48px] 2xl:h-[56px] rounded-xl bg-auth-input px-4 font-urbanist text-[16px] text-white outline-none border border-transparent focus:border-brand-cyan transition-colors';
const LABEL_CLASS = 'font-outfit font-medium text-sm text-auth-label';

interface Step1Form {
  current_role: string;
  current_company: string;
  industry: string;
  key_achievements: string;
}

function LifterStep1Content() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { getToken } = useAuth();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const { register, handleSubmit, control, reset, getValues } = useForm<Step1Form>({
    defaultValues: {
      current_role: (state.lifterData?.current_role as string) ?? '',
      current_company: (state.lifterData?.current_company as string) ?? '',
      industry: (state.lifterData?.industry as string) ?? '',
      key_achievements: (state.lifterData?.key_achievements as string) ?? '',
    },
  });

  const [selectedExp, setSelectedExp] = useState<ExperienceBand>('10-15');
  const [certs, setCerts] = useState<string[]>([]);

  // The persisted store rehydrates AFTER first render (async, skipHydration), so
  // useForm captured empty defaults and the `canContinue` gate (driven by
  // useWatch) stays false even though cached values exist. Re-sync the form +
  // local state once, when hydration first delivers a non-empty draft.
  const cacheAppliedRef = useRef(false);
  useEffect(() => {
    if (cacheAppliedRef.current) return;
    const ld = state.lifterData;
    if (!ld || Object.keys(ld).length === 0) return;
    cacheAppliedRef.current = true;
    reset({
      current_role: (ld.current_role as string) ?? '',
      current_company: (ld.current_company as string) ?? '',
      industry: (ld.industry as string) ?? '',
      key_achievements: (ld.key_achievements as string) ?? '',
    });
    if (ld.years_experience) setSelectedExp(ld.years_experience as ExperienceBand);
    if (Array.isArray(ld.certifications)) {
      setCerts((ld.certifications as { name: string }[]).map((c) => c.name).filter(Boolean));
    }
  }, [state.lifterData, reset]);

  // The wizard's local draft is cleared on a successful submit (see
  // /onboarding/lifter/verification), so a Lifter returning to fix "changes
  // requested" feedback would otherwise see a completely blank form. If hydration
  // finished and there's still no local draft, pull the last saved profile from
  // the backend instead — the effect above then applies it exactly like a
  // resumed draft would.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (!store) return;
    if (store.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    const unsub = store.persist.onFinishHydration(() => setHydrated(true));
    return unsub;
  }, [store]);

  const prefillAttemptedRef = useRef(false);
  useEffect(() => {
    if (!hydrated || !store || prefillAttemptedRef.current) return;
    const ld = state.lifterData;
    // Check the actual field values, not just "does the draft object have keys" —
    // a stale draft can carry empty-string placeholders (e.g. left over from a
    // visit that never got past this step) that would otherwise block the fetch.
    const hasMeaningfulDraft =
      Boolean((ld?.current_role as string | undefined)?.trim()) ||
      Boolean((ld?.key_achievements as string | undefined)?.trim());
    if (hasMeaningfulDraft) return;
    prefillAttemptedRef.current = true;
    void (async () => {
      try {
        const me = await fetchLifterMe();
        if (!me.current_role && !me.key_achievements && me.certifications.length === 0) return;
        store.updateLifterData({
          current_role: me.current_role ?? undefined,
          current_company: me.current_company ?? undefined,
          industry: me.industry ?? undefined,
          key_achievements: me.key_achievements ?? undefined,
          years_experience: me.years_experience ?? undefined,
          certifications: me.certifications,
        } as Parameters<typeof store.updateLifterData>[0]);
        // The cacheAppliedRef sync effect above already ran once (its own guard
        // only checks "does the draft object have keys", which this stale/empty
        // draft satisfied) — reset the form directly here rather than relying on
        // that effect to notice this later update.
        reset({
          current_role: me.current_role ?? '',
          current_company: me.current_company ?? '',
          industry: me.industry ?? '',
          key_achievements: me.key_achievements ?? '',
        });
        if (me.years_experience) setSelectedExp(me.years_experience);
        if (me.certifications.length > 0) setCerts(me.certifications.map((c) => c.name));
      } catch {
        // Best-effort — leave the form blank rather than block editing.
      }
    })();
  }, [hydrated, state.lifterData, store, reset]);

  const [customCert, setCustomCert] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [linkedInBusy, setLinkedInBusy] = useState(false);
  const [linkedInError, setLinkedInError] = useState<string | null>(null);
  // null = not yet loaded; '' would be ambiguous with "loaded, not connected", so
  // "loaded but not connected" is represented as an explicit empty string below.
  const [linkedinUrl, setLinkedinUrl] = useState<string | null>(null);
  const [linkedinStatusLoaded, setLinkedinStatusLoaded] = useState(false);

  // The connect flow saves straight to `profiles.linkedin_url` (backend), not to the onboarding
  // draft — so on every mount we ask the backend what's actually saved, rather than trusting
  // local/draft state which never carries this field.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/auth/linkedin-connect/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!active || !res.ok) return;
        const body = (await res.json()) as { linkedin_url: string | null };
        setLinkedinUrl(body.linkedin_url ?? '');
      } catch {
        // leave linkedinUrl null — treated as "not connected" by canContinue below
      } finally {
        if (active) setLinkedinStatusLoaded(true);
      }
    })();
    return () => { active = false; };
  }, [getToken]);

  // LinkedIn's OAuth redirect lands back here with ?linkedin=connected|error.
  useEffect(() => {
    const outcome = searchParams.get('linkedin');
    if (!outcome) return;
    if (outcome === 'error') {
      setLinkedInError('Could not connect LinkedIn. Please try again.');
    }
    router.replace('/onboarding/lifter/step-1');
  }, [searchParams, router]);

  function persistDraftBeforeLeaving() {
    if (!store || !userId) return;
    const values = getValues();
    store.updateLifterData({
      current_role: values.current_role,
      current_company: values.current_company || undefined,
      industry: values.industry || undefined,
      years_experience: selectedExp,
      key_achievements: values.key_achievements,
      certifications: certs.map((name) => ({ name })),
    } as Parameters<typeof store.updateLifterData>[0]);
    saveDraft(userId, 'lifter', 1, {
      ...store.getState().lifterData,
      _resumeStep: '/onboarding/lifter/step-1',
    }).catch(() => {});
  }

  async function connectLinkedIn() {
    if (linkedInBusy) return;
    setLinkedInBusy(true);
    setLinkedInError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/auth/linkedin-connect/start`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not start LinkedIn connect.');
      const { url } = (await res.json()) as { url: string };
      // Full-page navigation to LinkedIn loses in-memory form state — checkpoint it first
      // so it's restored from the draft when the OAuth redirect brings the user back here.
      persistDraftBeforeLeaving();
      window.location.href = url;
    } catch (err) {
      setLinkedInError(
        err instanceof Error ? err.message : 'Could not connect LinkedIn. Please try again.',
      );
      setLinkedInBusy(false);
    }
  }

  const currentRole = useWatch({ control, name: 'current_role', defaultValue: '' }) ?? '';
  const currentCompany = useWatch({ control, name: 'current_company', defaultValue: '' }) ?? '';
  const industry = useWatch({ control, name: 'industry', defaultValue: '' }) ?? '';
  const achievement = useWatch({ control, name: 'key_achievements', defaultValue: '' }) ?? '';

  function toggleCert(name: string) {
    setCerts((prev) => prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]);
  }

  function addCustomCert() {
    const trimmed = customCert.trim();
    if (trimmed && !certs.includes(trimmed)) setCerts((prev) => [...prev, trimmed]);
    setCustomCert('');
    setShowCustomInput(false);
  }

  function onSubmit(data: Step1Form) {
    if (!store || !userId) return;
    store.updateLifterData({
      current_role: data.current_role,
      current_company: data.current_company || undefined,
      industry: data.industry || undefined,
      years_experience: selectedExp,
      key_achievements: data.key_achievements,
      certifications: certs.map((name) => ({ name })),
    } as Parameters<typeof store.updateLifterData>[0]);
    saveDraft(userId, 'lifter', 1, {
      ...store.getState().lifterData,
      _resumeStep: '/onboarding/lifter/step-2',
    }).catch(() => {});
    router.push('/onboarding/lifter/step-2');
  }

  if (!store || !userId) return null;

  const canContinue =
    !!String(currentRole).trim() &&
    !!String(currentCompany).trim() &&
    !!String(industry).trim() &&
    !!String(achievement).trim();

  return (
    <div className="flex flex-col flex-1 px-6 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-12 2xl:px-[59px] 2xl:py-8">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      <OnboardingStepBar currentStep={2} />

      <div className="flex flex-col flex-1">
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
          Professional Background
        </h1>
        <p className="font-urbanist font-normal text-lg 2xl:text-xl leading-relaxed m-0 mb-4 2xl:mb-7 text-auth-subtitle">
          This helps Risers know you and build trust
        </p>

        <form id="lifter-step1-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">

          {/* Professional Title */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL_CLASS}>Professional Title</label>
            <input
              {...register('current_role', { required: true })}
              placeholder="Professional Title (e.g. Senior Product Manager)"
              className={INPUT_CLASS}
            />
          </div>

          {/* Company — free text. Industry is a fixed list, shared with the Connect
              filter checkboxes, so free-typed industries can never drift out of sync
              with the fixed filter list. */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-5">
            <div className="flex flex-col gap-1.5 flex-1 min-w-0">
              <label className={LABEL_CLASS}>Company</label>
              <input {...register('current_company')} placeholder="Enter" className={INPUT_CLASS} />
              {!String(currentCompany).trim() && (
                <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5 flex-1 min-w-0">
              <label className={LABEL_CLASS}>Industry</label>
              <select {...register('industry')} className={`${INPUT_CLASS} appearance-none cursor-pointer`}>
                <option value="" style={{ background: '#1c1c1e', color: '#fff' }}>Select</option>
                {INDUSTRY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} style={{ background: '#1c1c1e', color: '#fff' }}>{opt}</option>
                ))}
              </select>
              {!String(industry).trim() && (
                <p className="font-urbanist text-xs m-0" style={{ color: '#f59e0b' }}>Required</p>
              )}
            </div>
          </div>

          {/* Years of Experience */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL_CLASS}>Years of Experience</label>
            <select
              value={selectedExp}
              onChange={(e) => setSelectedExp(e.target.value as ExperienceBand)}
              className={`${INPUT_CLASS} appearance-none cursor-pointer`}
            >
              {EXP_OPTIONS.map((opt) => (
                <option key={opt} value={opt} style={{ background: '#1c1c1e', color: '#fff' }}>{opt} years</option>
              ))}
            </select>
          </div>

          {/* Connect LinkedIn — optional: LinkedIn's OAuth app is still in Development
              access on their side (only the app's registered team members can complete
              it — see go-live-drift-log.md GO-57), so this can't be required until that
              app is verified. canContinue no longer gates on linkedinUrl. */}
          <div className="rounded-xl bg-auth-input px-5 py-4">
            <div className="flex items-center gap-4">
              <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0">in</div>
              <div className="flex-1 min-w-0">
                <p className="font-outfit text-sm font-semibold text-white">
                  {linkedinUrl ? 'LinkedIn connected' : 'Connect LinkedIn (optional)'}
                </p>
                {linkedinUrl ? (
                  <a
                    href={linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-urbanist text-xs text-auth-muted mt-0.5 truncate block hover:text-brand-green transition-colors"
                  >
                    {linkedinUrl}
                  </a>
                ) : (
                  <p className="font-urbanist text-xs text-auth-muted mt-0.5">
                    We will verify your profile and autofill your experience
                  </p>
                )}
              </div>
              {linkedinUrl ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-brand-green/30 bg-brand-green/10 px-3 py-2 font-outfit text-xs font-semibold text-brand-green shrink-0">
                  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                  Connected
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void connectLinkedIn()}
                  disabled={linkedInBusy || !linkedinStatusLoaded}
                  className="brand-gradient-bg rounded-lg px-4 py-2 font-outfit text-xs font-semibold text-white shrink-0 disabled:opacity-50 transition-opacity hover:opacity-90"
                >
                  {linkedInBusy ? 'Connecting…' : 'Connect LinkedIn'}
                </button>
              )}
            </div>
            {linkedInError && <p className="mt-2 font-urbanist text-xs text-red-400">{linkedInError}</p>}
          </div>

          {/* Your biggest achievement */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL_CLASS}>Your biggest achievement</label>
            <div className="relative">
              <textarea
                {...register('key_achievements', { required: true })}
                placeholder="e.g. Led the migration of Flipkart core platform to microservice, improving scalability and reducing downtime by 40%"
                rows={4}
                maxLength={LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH}
                className="w-full rounded-xl bg-auth-input px-4 py-3 font-urbanist text-[16px] text-white outline-none border border-transparent focus:border-brand-cyan transition-colors resize-none"
              />
              <span className="absolute bottom-3 right-4 font-outfit text-[11px] text-auth-muted">{achievement.length}/{LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH}</span>
            </div>
          </div>

          {/* Certifications */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className={LABEL_CLASS}>Certifications</label>
              <span className="font-outfit text-xs text-auth-muted">Optional</span>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              {PRESET_CERTS.map((cert) => (
                <button
                  key={cert}
                  type="button"
                  onClick={() => toggleCert(cert)}
                  className={`rounded-lg border px-3 py-1.5 font-outfit text-sm font-medium transition-colors ${
                    certs.includes(cert)
                      ? 'brand-gradient-bg text-white border-transparent'
                      : 'border-auth-border text-auth-dim hover:text-white'
                  }`}
                >
                  {cert}
                </button>
              ))}
              {certs.filter((c) => !PRESET_CERTS.includes(c as typeof PRESET_CERTS[number])).map((cert) => (
                <button
                  key={cert}
                  type="button"
                  onClick={() => toggleCert(cert)}
                  className="rounded-lg border border-brand-green/40 bg-brand-green/10 px-3 py-1.5 font-outfit text-sm font-medium text-brand-green"
                >
                  {cert} ×
                </button>
              ))}
              {showCustomInput ? (
                <div className="flex items-center gap-2">
                  <input
                    value={customCert}
                    onChange={(e) => setCustomCert(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustomCert())}
                    placeholder="e.g. CISSP"
                    className="rounded-lg bg-auth-input px-3 py-1.5 font-outfit text-sm text-white outline-none w-32"
                    autoFocus
                  />
                  <button type="button" onClick={addCustomCert} className="font-outfit text-xs font-semibold text-brand-green hover:opacity-80">Add</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCustomInput(true)}
                  className="font-outfit text-sm text-brand-green hover:underline"
                >
                  + Add Certification
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Footer — Back + Proceed */}
      <div className="flex items-center justify-between mt-4 2xl:mt-6">
        <button
          type="button"
          onClick={() => router.back()}
          className="font-outfit text-sm text-auth-muted hover:text-white transition-colors"
        >
          Back
        </button>
        <button
          type="submit"
          form="lifter-step1-form"
          disabled={!canContinue}
          className="brand-gradient-bg rounded-xl px-8 py-3 font-outfit text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Proceed
        </button>
      </div>
    </div>
  );
}

export default function LifterStep1Page() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center">
          <p className="font-outfit text-sm text-auth-muted">Loading…</p>
        </div>
      }
    >
      <LifterStep1Content />
    </Suspense>
  );
}
