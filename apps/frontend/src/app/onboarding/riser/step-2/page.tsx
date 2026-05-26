'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { SKILLS } from '@lyftrr/constants';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const MIN_SKILLS = 3;
const MAX_SKILLS = 15;

type SkillSource = 'linkedin' | 'resume' | 'manual';
interface SelectedSkill { key: string; source: SkillSource }

const SOURCE_COLORS: Record<SkillSource, string> = {
  linkedin: 'bg-green-500/15 border-green-500/60 text-green-400',
  resume:   'bg-purple-500/15 border-purple-500/60 text-purple-400',
  manual:   'bg-accent-cyan/15 border-accent-cyan/60 text-accent-cyan',
};

export default function RiserStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const skillsFromResume = Boolean(state.riserData?.skills_from_resume);
  const riserSkillKeys =
    (state.riserData?.skills as string[] | undefined)
    ?? (state.riserData?.current_skills as string[] | undefined)
    ?? [];

  const [skills, setSkills] = useState<SelectedSkill[]>(
    riserSkillKeys.map((k) => ({
      key: k,
      source: (skillsFromResume ? 'resume' : 'linkedin') as SkillSource,
    })),
  );
  const [industry, setIndustry] = useState<string>((state.riserData?.industry as string) ?? '');
  const [fn, setFn] = useState<string>((state.riserData?.professional_function as string) ?? '');

  // Sync when resume data is saved on step-1 or store rehydrates
  useEffect(() => {
    const keys =
      (state.riserData?.skills as string[] | undefined)
      ?? (state.riserData?.current_skills as string[] | undefined);
    if (!keys?.length) return;

    const fromResume = Boolean(state.riserData?.skills_from_resume);
    setSkills((prev) => {
      const existing = new Set(prev.map((s) => s.key));
      const merged = [...prev];
      for (const key of keys) {
        if (!existing.has(key)) {
          merged.push({ key, source: fromResume ? 'resume' : 'linkedin' });
        }
      }
      return merged;
    });
  }, [state.riserData?.skills, state.riserData?.current_skills, state.riserData?.skills_from_resume]);

  useEffect(() => {
    const nextIndustry = state.riserData?.industry as string | undefined;
    if (nextIndustry) setIndustry(nextIndustry);
    const nextFn = state.riserData?.professional_function as string | undefined;
    if (nextFn) setFn(nextFn);
  }, [state.riserData?.industry, state.riserData?.professional_function]);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<{ key: string; name: string; label: string }[]>([]);
  const [loadingSkills, setLoadingSkills] = useState(false);
  
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setLoadingSkills(true);

        const token = await getToken();
        if (!token) return;

        const res = await fetch(
          `${config.NEXT_PUBLIC_API_URL}/api/skills/search?q=${encodeURIComponent(trimmed)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );

        if (!res.ok) return;

        const data = await res.json();
        setSearchResults(data.results || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingSkills(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [search, getToken]);

  

  function toggleSkill(key: string, source: SkillSource = 'manual') {
    let added = false;
    setSkills((prev) => {
      if (prev.find((s) => s.key === key)) return prev.filter((s) => s.key !== key);
      if (prev.length >= MAX_SKILLS) return prev;
      added = true;
      return [...prev, { key, source }];
    });
    if (added) {
      setSearch('');
      setSearchResults([]);
    }
  }

  function handleContinue() {
    if (!store || !userId || skills.length < MIN_SKILLS) return;
    const skillKeys = skills.map((s) => s.key);
    store.updateRiserData({
      skills: skillKeys,
      current_skills: skillKeys,
      industry,
      professional_function: fn,
    } as Parameters<typeof store.updateRiserData>[0]);
    saveDraft(userId, 'riser', 2, {
      ...store.getState().riserData,
      _resumeStep: '/onboarding/riser/review',
    }).catch(() => {});
    router.push('/onboarding/riser/review');
  }

  if (!store || !userId) return null;

  const canContinue = skills.length >= MIN_SKILLS && !!industry;
  const pct = Math.min(100, Math.round((skills.length / MAX_SKILLS) * 100));

  return (
    <div className="flex-1 flex bg-zinc-950">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Role', done: true, active: false },
              { num: 2, label: 'Skills', done: false, active: true },
              { num: 3, label: 'Review', done: false, active: false },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.done ? 'bg-accent-cyan text-zinc-950' : step.active ? 'bg-accent-cyan text-zinc-950' : 'bg-zinc-900 text-zinc-600',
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
              <h1 className="text-2xl font-bold text-white mb-1">Skills & industry</h1>
              <p className="text-sm text-zinc-400">Select the skills you actively use — these drive trajectory accuracy and Lifter matching.</p>
            </div>

            <div className="flex flex-col gap-6">
              {/* Selected skills */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    Selected Skills * ({MIN_SKILLS}–{MAX_SKILLS})
                  </label>
                  <span className={['text-xs font-semibold', skills.length >= MIN_SKILLS ? 'text-accent-cyan' : 'text-zinc-600'].join(' ')}>
                    {skills.length} / {MAX_SKILLS}
                  </span>
                </div>
                {/* Progress bar */}
                <div className="h-1 bg-zinc-900 rounded-sm">
                  <div className="h-full bg-accent-cyan rounded-sm transition-all" style={{ width: `${pct}%` }} />
                </div>
                {skills.length > 0 ? (
                  <div className="flex flex-wrap gap-2 mt-1">
                    {skills.map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => toggleSkill(s.key)}
                        className={`px-3 py-1 rounded-lg border text-xs font-medium transition-colors ${SOURCE_COLORS[s.source]}`}
                      >
                        {SKILLS[s.key]?.label ?? s.key} ×
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-600 mt-1">No skills selected yet — pick from below or search.</p>
                )}
                <div className="flex gap-3 text-[11px] text-zinc-600 mt-0.5">
                  <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-green-500 inline-block" /> LinkedIn</span>
                  <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-purple-500 inline-block" /> Resume</span>
                  <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-accent-cyan inline-block" /> Manual</span>
                </div>
              </div>

              {/* Search */}
              <div className="relative">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
                </svg>
                <input
                  ref={inputRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search skills..."
                  className="w-full bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg pl-10 pr-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                />
                {search.trim().length > 0 && search.trim().length < 2 && (
                  <p className="text-xs text-zinc-600 mt-2">
                    Type atleast 2 letters to search...
                  </p>
                )}
              </div>

              {/* Skill chips */}
              <div className="flex flex-wrap gap-2">
  {loadingSkills ? (
    <p className="text-xs text-zinc-500">Searching...</p>
  ) : (
    searchResults.map((skill) => {
      const sel = skills.find((s) => s.key === skill.key);
      const isDisabled = !sel && skills.length >= MAX_SKILLS;

      return (
        <button
          key={skill.key}
          type="button"
          disabled={isDisabled}
          onClick={() => toggleSkill(skill.key)}
          className={[
            'px-3 py-1.5 rounded-lg border text-xs font-medium transition-all disabled:opacity-30',
            sel
              ? `${SOURCE_COLORS[sel.source]} shadow-[0_0_8px_rgba(78,205,196,0.2)]`
              : 'border-zinc-800 text-zinc-400 bg-base hover:border-accent-cyan/40 hover:text-white',
          ].join(' ')}
        >
          {skill.label}
        </button>
      );
    })
  )}
</div>

              {/* Industry */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Industry *</label>
                <div className="flex gap-3">
                  <input
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="Technology / IT Services"
                    className="flex-1 bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                  />
                  <label className="flex items-center gap-2 text-sm text-zinc-500 whitespace-nowrap cursor-pointer">
                    <input type="checkbox" className="accent-accent-cyan" />
                    Open to Multiple
                  </label>
                </div>
              </div>

              {/* Function */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Function</label>
                  <span className="text-xs text-zinc-600">Optional</span>
                </div>
                <input
                  value={fn}
                  onChange={(e) => setFn(e.target.value)}
                  placeholder="Engineering"
                  className="bg-base border border-zinc-800 focus:border-accent-cyan rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sticky CTA footer */}
        <div className="border-t border-zinc-900 bg-zinc-950 px-10 py-4 flex items-center justify-center">
          <div className="flex items-center justify-between max-w-2xl w-full">
            <button
              type="button"
              onClick={() => router.push('/onboarding/riser/step-1')}
              className="text-sm text-zinc-600 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            <button
              type="button"
              onClick={handleContinue}
              disabled={!canContinue}
              className="bg-accent-cyan text-zinc-950 font-bold px-8 py-3 rounded-xl hover:opacity-90 active:scale-[0.98] disabled:opacity-40 transition-all text-sm shadow-[0_0_20px_rgba(78,205,196,0.25)] flex items-center gap-2"
            >
              Continue to Review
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
            <p className="text-[10px] font-bold uppercase tracking-widest text-accent-cyan">Step 2 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Skills & Industry</p>
          <p className="text-xs text-zinc-600 mt-1">~3 min to complete</p>
        </div>

        <div>
          <p className="text-xs font-bold text-white mb-2">Skills selected</p>
          <p className="text-3xl font-extrabold text-accent-cyan">{skills.length}</p>
          <p className="text-xs text-zinc-600">of {MIN_SKILLS}–{MAX_SKILLS} recommended</p>
          <div className="mt-2 h-1 bg-zinc-900 rounded-sm">
            <div className="h-full bg-accent-cyan rounded-sm transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="h-px bg-zinc-900" />

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-accent-cyan mb-1.5">AI quality signal</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            {skills.length < MIN_SKILLS
              ? `Add ${MIN_SKILLS - skills.length} more skill${skills.length === MIN_SKILLS - 1 ? '' : 's'} to meet the minimum.`
              : `${skills.length} skills selected. Adding 2–3 more improves trajectory accuracy.`}
          </p>
        </div>

        <div>
          <p className="text-xs font-bold text-white mb-2">Why this matters</p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Skills from multiple sources produce the most accurate trajectories. LinkedIn + manual entries together yield the best results.
          </p>
        </div>
      </aside>
    </div>
  );
}
