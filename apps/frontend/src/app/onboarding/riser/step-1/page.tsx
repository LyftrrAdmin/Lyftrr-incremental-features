'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { config } from '@/config';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const EXP_OPTIONS = ['0–2', '3–5', '6–10', '10–15', '15+'] as const;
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

  const selectedExp = useRef<string>((state.riserData?.years_experience_label as string) ?? '6–10');
  const selectedTimeline = useRef<string>((state.riserData?.target_timeline as string) ?? '1–3 years');
  const ambition = watch('career_ambition') ?? '';
  const fileRef = useRef<HTMLInputElement>(null);
  const fromLinkedIn = useRef(true);

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('resume', file);
    try {
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/parse-resume`, { method: 'POST', body: formData });
      if (!res.ok) throw new Error('parse_failed');
      const data = await res.json() as { role?: string };
      if (data.role) { setValue('current_role', data.role); fromLinkedIn.current = false; }
    } catch { /* silent fallback */ }
  }

  function onSubmit(data: Step1Form) {
    if (!store) return;
    store.updateRiserData({
      current_role: data.current_role,
      target_role: data.target_role,
      career_ambition: data.career_ambition,
      years_experience_label: selectedExp.current,
      target_timeline: selectedTimeline.current,
    } as Parameters<typeof store.updateRiserData>[0]);
    router.push('/onboarding/riser/step-2');
  }

  if (!store || !userId) return null;

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="text-text-secondary">Role</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">2</span>
          <span className="text-text-secondary">Skills</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">3</span>
          <span className="text-text-secondary">Review</span>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
          {/* Resume upload */}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-purple-500/50 rounded-xl p-6 text-center hover:border-purple-500 transition-colors"
          >
            <p className="text-text-primary font-medium">Upload your resume (optional)</p>
            <p className="text-sm text-text-secondary mt-1">PDF or DOCX · Auto-fills your profile</p>
          </button>
          <input ref={fileRef} type="file" accept=".pdf,.docx" onChange={handleResumeUpload} className="hidden" />

          {/* Current Role */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Current Role *</label>
            <input
              {...register('current_role', { required: true })}
              placeholder="e.g., Senior Software Engineer"
              className="bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none transition-colors"
            />
            {fromLinkedIn.current && <p className="text-xs text-accent-cyan">Pre-filled from LinkedIn</p>}
          </div>

          {/* Years of Experience */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Years of Experience *</label>
            <div className="flex flex-wrap gap-2">
              {EXP_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => { selectedExp.current = opt; }}
                  className={`px-4 py-2 rounded-full border text-sm transition-colors ${
                    selectedExp.current === opt
                      ? 'bg-accent-cyan text-black border-accent-cyan'
                      : 'border-[#3a3a3a] text-text-secondary hover:border-accent-cyan'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* Target Role */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Target Role *</label>
            <input
              {...register('target_role', { required: true })}
              placeholder="e.g., Engineering Manager, VP Engineering"
              className="bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none transition-colors"
            />
            <button type="button" className="text-xs text-purple-400 text-left">I'm Still Exploring</button>
          </div>

          {/* Career Ambition */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Career Ambition (optional)</label>
            <div className="relative">
              <textarea
                {...register('career_ambition')}
                placeholder="What drives your career goals?"
                rows={4}
                maxLength={300}
                className="w-full bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none transition-colors resize-none"
              />
              <span className="absolute bottom-3 right-4 text-xs text-text-secondary">{ambition.length} / 300</span>
            </div>
          </div>

          {/* Timeline */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Timeline</label>
            <div className="flex gap-2">
              {TIMELINE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => { selectedTimeline.current = opt; }}
                  className={`px-4 py-2 rounded-full border text-sm transition-colors ${
                    selectedTimeline.current === opt
                      ? 'bg-accent-cyan text-black border-accent-cyan'
                      : 'border-[#3a3a3a] text-text-secondary hover:border-accent-cyan'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="mt-4 ml-auto bg-accent-cyan text-black font-semibold px-8 py-3 rounded-xl hover:opacity-90 transition-opacity"
          >
            Continue to Step 2
          </button>
        </form>
      </div>

      {/* Right sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-accent-cyan font-semibold uppercase tracking-wider mb-1">Step 1 of 3</p>
          <p className="text-sm text-text-secondary">Role + Aspiration</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-2">Why this matters</h3>
          <p className="text-xs text-text-secondary leading-relaxed">
            Your current role and target role define the trajectory search space. More specific targets yield higher-confidence matches.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-3">Data sources</h3>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-green-500" /><span className="text-xs text-text-secondary">LinkedIn import</span></div>
            <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-purple-500" /><span className="text-xs text-text-secondary">Resume parse</span></div>
            <div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-accent-cyan" /><span className="text-xs text-text-secondary">Manual entry</span></div>
          </div>
        </div>
      </aside>
    </div>
  );
}
