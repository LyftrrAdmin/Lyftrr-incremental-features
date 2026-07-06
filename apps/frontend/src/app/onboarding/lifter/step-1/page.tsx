'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { Suspense, useSyncExternalStore, useState, useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { fetchLifterMe } from '@/lib/lifter-me';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import type { ExperienceBand } from '@lyftrr/types';

const EMPTY_SUBSCRIBE = () => () => { };
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

// Lifters require min. 3 years — intentionally omits the '0-2' canonical band.
const EXP_OPTIONS = ['3-5', '6-10', '10-15', '15+'] as const satisfies readonly ExperienceBand[];
const PRESET_CERTS = ['PMP', 'AWS', 'CKA'] as const;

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
    !!String(currentRole).trim() && !!String(achievement).trim() && !!linkedinUrl;

  return (
    <div className="flex-1 flex bg-zinc-950">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Background', done: false, active: true },
              { num: 2, label: 'Expertise', done: false, active: false },
              { num: 3, label: 'Verification', done: false, active: false },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.active ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-600',
                  ].join(' ')}>
                    {step.done ? '✓' : step.num}
                  </div>
                  <span className={['text-sm font-medium', step.active ? 'text-white' : 'text-zinc-600'].join(' ')}>
                    {step.label}
                  </span>
                </div>
                {i < 2 && <div className="mx-4 h-px w-12 bg-zinc-800" />}
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-10 py-8 max-w-2xl w-full mx-auto">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-white mb-1">Your background</h1>
              <p className="text-sm text-zinc-400">Risers rely on verified expertise. Be specific — this builds the trust that drives bookings.</p>
            </div>

            <form id="lifter-step1-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">

              {/* LinkedIn Connect — mandatory: canContinue below is gated on linkedinUrl */}
              <div className="rounded-xl border border-amber-500/30 bg-base px-5 py-4">
                <div className="flex items-center gap-4">
                  <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0">in</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {linkedinUrl ? 'LinkedIn connected' : 'Connect LinkedIn *'}
                    </p>
                    {linkedinUrl ? (
                      <a
                        href={linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-zinc-500 mt-0.5 truncate block hover:text-amber-400 transition-colors"
                      >
                        {linkedinUrl}
                      </a>
                    ) : (
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Required — Risers verify you via your real LinkedIn profile
                      </p>
                    )}
                  </div>
                  {linkedinUrl ? (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-xs font-semibold text-green-400 shrink-0">
                      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                      Connected
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void connectLinkedIn()}
                      disabled={linkedInBusy || !linkedinStatusLoaded}
                      className="px-4 py-2 rounded-lg border border-amber-500/50 text-amber-400 text-xs font-semibold hover:bg-amber-500/10 transition-colors shrink-0 disabled:opacity-50"
                    >
                      {linkedInBusy ? 'Connecting…' : 'Connect'}
                    </button>
                  )}
                </div>
                {linkedInError && <p className="mt-2 text-xs text-red-400">{linkedInError}</p>}
              </div>

              {/* Professional Title */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Professional Title *</label>
                <input
                  {...register('current_role', { required: true })}
                  placeholder="VP of Engineering"
                  className="bg-base border border-green-500/40 focus:border-amber-500 rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                />
                {/* <span className="inline-flex items-center gap-1 w-fit rounded-md bg-green-500/10 border border-green-500/20 px-2 py-0.5 text-[11px] font-semibold text-green-400">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                  Pre-filled from LinkedIn
                </span> */}
              </div>

              {/* Company */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Company</label>
                  <span className="text-xs text-zinc-600">Optional</span>
                </div>
                <input
                  {...register('current_company')}
                  placeholder="Flipkart"
                  className="bg-base border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                />
              </div>

              {/* Years of Experience */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Years of Experience *</label>
                <div className="flex flex-wrap gap-2">
                  {EXP_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedExp(opt)}
                      className={[
                        'px-5 py-2 rounded-lg border text-sm font-medium transition-all',
                        selectedExp === opt
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                          : 'border-zinc-800 text-zinc-400 bg-base hover:border-amber-500/40 hover:text-white',
                      ].join(' ')}
                    >
                      {opt} yrs
                    </button>
                  ))}
                </div>
              </div>

              {/* Industry */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Industry *</label>
                <input
                  {...register('industry', { required: true })}
                  placeholder="Technology / IT Services"
                  className="bg-base border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                />
              </div>

              {/* Key Achievement */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Key Achievement *</label>
                <div className="relative">
                  <textarea
                    {...register('key_achievements', { required: true })}
                    placeholder="Describe your most notable professional achievement..."
                    rows={4}
                    maxLength={500}
                    className="w-full bg-base border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors resize-none placeholder:text-zinc-600"
                  />
                  <span className="absolute bottom-3 right-4 text-[11px] text-zinc-600">{achievement.length}/500</span>
                </div>
              </div>

              {/* Certifications */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Certifications</label>
                  <span className="text-xs text-zinc-600">Optional</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRESET_CERTS.map((cert) => (
                    <button
                      key={cert}
                      type="button"
                      onClick={() => toggleCert(cert)}
                      className={[
                        'px-4 py-2 rounded-lg border text-sm font-medium transition-all',
                        certs.includes(cert)
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                          : 'border-zinc-800 text-zinc-400 bg-base hover:border-amber-500/40 hover:text-white',
                      ].join(' ')}
                    >
                      {cert}
                    </button>
                  ))}
                  {certs.filter((c) => !PRESET_CERTS.includes(c as typeof PRESET_CERTS[number])).map((cert) => (
                    <button
                      key={cert}
                      type="button"
                      onClick={() => toggleCert(cert)}
                      className="px-4 py-2 rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-400 text-sm font-medium"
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
                        className="bg-base border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2 text-sm text-white outline-none w-32 placeholder:text-zinc-600"
                        autoFocus
                      />
                      <button type="button" onClick={addCustomCert} className="text-xs font-semibold text-amber-400 hover:opacity-80">Add</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCustomInput(true)}
                      className="px-4 py-2 rounded-lg border border-dashed border-zinc-700 text-zinc-500 text-sm hover:border-amber-500/40 hover:text-amber-400 transition-colors"
                    >
                      + Custom
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Sticky CTA footer */}
        <div className="border-t border-zinc-900 bg-zinc-950 px-10 py-4 flex items-center justify-center">
          <div className="flex items-center justify-between max-w-2xl w-full">
            <button
              type="button"
              onClick={() => router.back()}
              className="text-sm text-zinc-600 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            <button
              type="submit"
              form="lifter-step1-form"
              disabled={!canContinue}
              className="bg-amber-500 text-zinc-950 font-bold px-8 py-3 rounded-xl hover:opacity-90 active:scale-[0.98] disabled:opacity-40 transition-all text-sm shadow-[0_0_20px_rgba(245,158,11,0.25)] flex items-center gap-2"
            >
              Continue to Expertise
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Right sidebar */}
      <aside className="w-72 bg-zinc-950 border-l border-base px-7 py-8 hidden lg:flex flex-col gap-7">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-1.5 h-1.5 rounded-sm bg-amber-500" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Step 1 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Background</p>
          <p className="text-xs text-zinc-600 mt-1">~3 min to complete</p>
        </div>

        <div className="flex flex-col gap-3">
          {[
            { label: 'Background', active: true, done: false },
            { label: 'Expertise & Offerings', active: false, done: false },
            { label: 'Verification', active: false, done: false },
          ].map((step) => (
            <div key={step.label} className="flex items-center gap-3">
              <div className={[
                'w-5 h-5 rounded-md flex items-center justify-center shrink-0',
                step.active ? 'bg-amber-500' : 'bg-zinc-900 border border-zinc-800',
              ].join(' ')}>
                {step.active && <div className="w-2 h-2 rounded-sm bg-zinc-950" />}
              </div>
              <span className={['text-xs font-medium', step.active ? 'text-white' : 'text-zinc-600'].join(' ')}>
                {step.label}
              </span>
            </div>
          ))}
        </div>

        <div className="h-px bg-zinc-900" />

        <div>
          <p className="text-xs font-bold text-white mb-2">Why credibility matters</p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Risers rely on verified expertise. Your background details are cross-referenced during verification to build trust and drive bookings.
          </p>
        </div>

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-1.5">Lifter requirements</p>
          <div className="flex flex-col gap-1.5">
            {['Min. 3 years experience', 'At least one key achievement', 'LinkedIn profile connected'].map((req) => (
              <div key={req} className="flex items-start gap-2">
                <span className="text-amber-500 text-xs mt-0.5">·</span>
                <span className="text-xs text-zinc-500">{req}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

export default function LifterStep1Page() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center bg-zinc-950">
          <p className="text-sm text-zinc-500">Loading…</p>
        </div>
      }
    >
      <LifterStep1Content />
    </Suspense>
  );
}
