'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { authedFetch } from '@/lib/authed-fetch';
import { EXPERIENCE_BANDS, type ExperienceBand } from '@lyftrr/types';

const EMPTY_SUBSCRIBE = () => () => { };
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const EXP_OPTIONS = EXPERIENCE_BANDS;
const TIMELINE_OPTIONS = ['1–3 years', '3–5 years', '5+ years'] as const;

interface Step1Form {
  current_role: string;
  target_role: string;
  career_ambition: string;
}

export default function RiserStep1Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const { register, handleSubmit, watch, setValue } = useForm<Step1Form>({
    defaultValues: {
      current_role: (state.riserData?.current_role as string) ?? '',
      target_role: (state.riserData?.target_role as string) ?? '',
      career_ambition: (state.riserData?.career_ambition as string) ?? '',
    },
  });

  const [selectedExp, setSelectedExp] = useState<ExperienceBand>(
    (state.riserData?.years_experience as ExperienceBand) ?? '6-10',
  );
  const [selectedTimeline, setSelectedTimeline] = useState<string>(
    (state.riserData?.target_timeline as string) ?? '1–3 years',
  );
  const [_fromLinkedIn, setFromLinkedIn] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [exploring, setExploring] = useState(false);
  const ambition = watch('career_ambition') ?? '';
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    const formData = new FormData();
    formData.append('resume', file);
    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/parse-resume`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error('parse_failed');
      const data = await res.json() as { role?: string };
      if (data.role) { setValue('current_role', data.role); setFromLinkedIn(false); }
    } catch {
      setUploadError('Could not parse resume. Please fill in manually.');
    } finally {
      setUploading(false);
    }
  }

  function onSubmit(data: Step1Form) {
    if (!store || !userId) return;
    store.updateRiserData({
      current_role: exploring ? 'Exploring' : data.current_role,
      target_role: exploring ? 'Exploring' : data.target_role,
      career_ambition: data.career_ambition,
      years_experience: selectedExp,
      target_timeline: selectedTimeline,
    } as Parameters<typeof store.updateRiserData>[0]);
    saveDraft(userId, 'riser', 1, {
      ...store.getState().riserData,
      _resumeStep: '/onboarding/riser/step-2',
    }).catch(() => {});
    router.push('/onboarding/riser/step-2');
  }

  if (!store || !userId) return null;

  return (
    <div className="flex-1 flex bg-zinc-950">
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Role', active: true },
              { num: 2, label: 'Skills', active: false },
              { num: 3, label: 'Review', active: false },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.active ? 'bg-accent-cyan text-zinc-950' : 'bg-zinc-900 text-zinc-600',
                  ].join(' ')}>
                    {step.num}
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
              <h1 className="text-2xl font-bold text-white mb-1">Your role & ambition</h1>
              <p className="text-sm text-zinc-400">
                This shapes your trajectory. Be as specific as possible — vague targets yield vague roadmaps.
              </p>
            </div>

            <form id="step1-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">

              {/* Resume upload */}
              <div
                onClick={() => fileRef.current?.click()}
                className="group flex items-center gap-4 rounded-xl border border-zinc-800 bg-base px-5 py-4 cursor-pointer hover:border-accent-cyan/50 hover:bg-teal-950 transition-all"
              >
                <div className="w-10 h-10 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0 group-hover:bg-teal-950 transition-colors">
                  {uploading ? (
                    <svg className="w-5 h-5 text-accent-cyan animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5 text-zinc-500 group-hover:text-accent-cyan transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {uploading ? 'Parsing your resume…' : 'Import from resume'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {uploadError ?? 'PDF or DOCX · Auto-fills current role and skills'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-accent-cyan shrink-0">Browse</span>
              </div>
              <input ref={fileRef} type="file" accept=".pdf,.docx" onChange={handleResumeUpload} className="hidden" />

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-zinc-900" />
                <span className="text-xs text-zinc-600 font-medium">or fill in manually</span>
                <div className="flex-1 h-px bg-zinc-900" />
              </div>

              {/* Current Role */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Current Role *</label>
                <input
                  {...register('current_role', { required: !exploring })}
                  disabled={exploring}
                  placeholder="e.g., Senior Software Engineer at Infosys"
                  className="bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600 disabled:opacity-40"
                />
                {/* {fromLinkedIn && !exploring && (
                  <span className="inline-flex items-center gap-1 w-fit rounded-md bg-green-500/10 border border-green-500/20 px-2 py-0.5 text-[11px] font-semibold text-green-400">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                    Pre-filled from LinkedIn
                  </span>
                )} */}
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
                          ? 'bg-accent-cyan text-zinc-950 border-accent-cyan shadow-[0_0_12px_rgba(78,205,196,0.3)]'
                          : 'border-zinc-800 text-zinc-400 bg-base hover:border-accent-cyan/40 hover:text-white',
                      ].join(' ')}
                    >
                      {opt} yrs
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Role */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Target Role *</label>
                  <button
                    type="button"
                    onClick={() => setExploring(!exploring)}
                    className={[
                      'text-xs font-semibold px-2.5 py-1 rounded-md border transition-all',
                      exploring
                        ? 'bg-purple-500/20 border-purple-500/40 text-purple-300'
                        : 'border-zinc-800 text-zinc-500 hover:text-purple-400 hover:border-purple-500/30',
                    ].join(' ')}
                  >
                    {exploring ? '✓ Still Exploring' : 'Still Exploring?'}
                  </button>
                </div>
                <input
                  {...register('target_role', { required: !exploring })}
                  disabled={exploring}
                  placeholder="e.g., Engineering Manager, VP Engineering"
                  className="bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600 disabled:opacity-40"
                />
                {exploring && (
                  <p className="text-xs text-purple-400">
                    No worries — we&apos;ll surface career options based on your skills and experience.
                  </p>
                )}
              </div>

              {/* Timeline */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Target Timeline</label>
                <div className="flex gap-2">
                  {TIMELINE_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedTimeline(opt)}
                      className={[
                        'flex-1 py-2.5 rounded-lg border text-sm font-medium transition-all',
                        selectedTimeline === opt
                          ? 'bg-accent-cyan text-zinc-950 border-accent-cyan shadow-[0_0_12px_rgba(78,205,196,0.3)]'
                          : 'border-zinc-800 text-zinc-400 bg-base hover:border-accent-cyan/40 hover:text-white',
                      ].join(' ')}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Career Ambition */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Career Ambition</label>
                  <span className="text-xs text-zinc-600">Optional</span>
                </div>
                <div className="relative">
                  <textarea
                    {...register('career_ambition')}
                    placeholder="What drives your career goals? What does success look like in 5 years?"
                    rows={3}
                    maxLength={300}
                    className="w-full bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors resize-none placeholder:text-zinc-600"
                  />
                  <span className="absolute bottom-3 right-4 text-[11px] text-zinc-600">{ambition.length}/300</span>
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
              form="step1-form"
              className="bg-accent-cyan text-zinc-950 font-bold px-8 py-3 rounded-xl hover:opacity-90 active:scale-[0.98] transition-all text-sm shadow-[0_0_20px_rgba(78,205,196,0.25)] flex items-center gap-2"
            >
              Continue to Skills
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
            <div className="w-1.5 h-1.5 rounded-sm bg-accent-cyan" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-accent-cyan">Step 1 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Role & Aspiration</p>
          <p className="text-xs text-zinc-600 mt-1">~2 min to complete</p>
        </div>

        <div className="flex flex-col gap-3">
          {[
            { label: 'Role & Aspiration', active: true },
            { label: 'Skills & Background', active: false },
            { label: 'Review & Generate', active: false },
          ].map((step) => (
            <div key={step.label} className="flex items-center gap-3">
              <div className={['w-5 h-5 rounded-md flex items-center justify-center shrink-0', step.active ? 'bg-accent-cyan' : 'bg-zinc-900 border border-zinc-800'].join(' ')}>
                {step.active && <div className="w-2 h-2 rounded-sm bg-zinc-950" />}
              </div>
              <span className={['text-xs font-medium', step.active ? 'text-white' : 'text-zinc-600'].join(' ')}>{step.label}</span>
            </div>
          ))}
        </div>

        <div className="h-px bg-zinc-900" />

        <div>
          <p className="text-xs font-bold text-white mb-2">Why this matters</p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Your current role and target role define the trajectory search space. More specific targets yield higher-confidence matches.
          </p>
        </div>

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-accent-cyan mb-1.5">Pro tip</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            LinkedIn import automatically fills your current role and work history — saves ~3 minutes on the next step.
          </p>
        </div>

        <div>
          <p className="text-xs font-bold text-white mb-3">Data sources</p>
          <div className="flex flex-col gap-2.5">
            {[['bg-green-500', 'LinkedIn import'], ['bg-purple-500', 'Resume parse'], ['bg-accent-cyan', 'Manual entry']].map(([color, label]) => (
              <div key={label} className="flex items-center gap-2.5">
                <div className={`w-2 h-2 rounded-sm ${color} shrink-0`} />
                <span className="text-xs text-zinc-600">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
