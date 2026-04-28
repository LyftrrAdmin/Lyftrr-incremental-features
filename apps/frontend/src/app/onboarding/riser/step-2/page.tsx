'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { SKILLS } from '@lyftrr/constants';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const MIN_SKILLS = 3;
const MAX_SKILLS = 15;

type SkillSource = 'linkedin' | 'resume' | 'manual';
interface SelectedSkill { key: string; source: SkillSource }

const SOURCE_COLORS: Record<SkillSource, string> = {
  linkedin: 'bg-green-500/20 border-green-500 text-green-400',
  resume: 'bg-purple-500/20 border-purple-500 text-purple-400',
  manual: 'bg-accent-cyan/20 border-accent-cyan text-accent-cyan',
};

export default function RiserStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [skills, setSkills] = useState<SelectedSkill[]>(
    ((state.riserData?.skills as string[]) ?? []).map((k) => ({ key: k, source: 'linkedin' as SkillSource }))
  );
  const [industry, setIndustry] = useState<string>((state.riserData?.industry as string) ?? '');
  const [fn, setFn] = useState<string>((state.riserData?.professional_function as string) ?? '');
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const allSkillKeys = Object.keys(SKILLS);
  const filtered = search
    ? allSkillKeys.filter((k) => k.toLowerCase().includes(search.toLowerCase())).slice(0, 12)
    : allSkillKeys.slice(0, 20);

  function toggleSkill(key: string, source: SkillSource = 'manual') {
    setSkills((prev) => {
      if (prev.find((s) => s.key === key)) return prev.filter((s) => s.key !== key);
      if (prev.length >= MAX_SKILLS) return prev;
      return [...prev, { key, source }];
    });
  }

  function handleContinue() {
    if (!store || skills.length < MIN_SKILLS) return;
    store.updateRiserData({
      skills: skills.map((s) => s.key),
      industry,
      professional_function: fn,
    } as Parameters<typeof store.updateRiserData>[0]);
    router.push('/onboarding/riser/review');
  }

  if (!store || !userId) return null;

  const canContinue = skills.length >= MIN_SKILLS && !!industry;

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main */}
      <div className="flex-1 overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="w-5 h-5 rounded-full bg-accent-cyan text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Role</span>
          <div className="h-0.5 flex-1 bg-accent-cyan" />
          <span className="w-6 h-6 rounded-full bg-accent-cyan text-black flex items-center justify-center text-xs font-bold">2</span>
          <span className="text-accent-cyan font-medium">Skills</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">3</span>
          <span className="text-text-secondary">Review</span>
        </div>

        <div className="flex flex-col gap-6">
          {/* Selected skills */}
          <div>
            <p className="text-sm font-medium text-text-primary mb-1">Current Skills * (select {MIN_SKILLS}–{MAX_SKILLS})</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {skills.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleSkill(s.key)}
                  className={`px-3 py-1 rounded-full border text-sm transition-colors ${SOURCE_COLORS[s.source]}`}
                >
                  {SKILLS[s.key]?.label ?? s.key} ×
                </button>
              ))}
            </div>
            <p className="text-xs text-text-secondary">Green = LinkedIn · Purple = Resume · Cyan = Manual</p>
          </div>

          {/* Search */}
          <input
            ref={inputRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or add a skill..."
            className="w-full bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none"
          />

          {/* Skill chips */}
          <div className="flex flex-wrap gap-2">
            {filtered.map((key) => {
              const isSelected = skills.find((s) => s.key === key);
              const isDisabled = !isSelected && skills.length >= MAX_SKILLS;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => toggleSkill(key)}
                  className={`px-3 py-1 rounded-full border text-sm transition-colors disabled:opacity-30 ${
                    isSelected
                      ? SOURCE_COLORS[isSelected.source]
                      : 'border-[#3a3a3a] text-text-secondary hover:border-accent-cyan'
                  }`}
                >
                  {SKILLS[key]?.label ?? key}
                </button>
              );
            })}
          </div>

          {/* Industry */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Industry *</label>
            <div className="flex gap-3">
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="Technology / IT Services"
                className="flex-1 bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none"
              />
              <label className="flex items-center gap-2 text-sm text-text-secondary whitespace-nowrap">
                <input type="checkbox" className="accent-accent-cyan" />
                Open to Multiple
              </label>
            </div>
          </div>

          {/* Function */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Function *</label>
            <input
              value={fn}
              onChange={(e) => setFn(e.target.value)}
              placeholder="Engineering"
              className="bg-[#252525] border border-[#3a3a3a] focus:border-accent-cyan rounded-lg px-4 py-3 text-text-primary outline-none"
            />
          </div>

          <div className="flex justify-between items-center mt-4">
            <button
              type="button"
              onClick={() => router.push('/onboarding/riser/step-1')}
              className="px-6 py-3 rounded-xl border border-[#3a3a3a] text-text-secondary hover:border-[#555]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleContinue}
              disabled={!canContinue}
              className="bg-accent-cyan text-black font-semibold px-8 py-3 rounded-xl hover:opacity-90 disabled:opacity-40"
            >
              Continue to Review
            </button>
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-accent-cyan font-semibold uppercase tracking-wider mb-1">Step 2 of 3</p>
          <p className="text-sm text-text-secondary">Skills + Industry</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-text-primary mb-1">Skills selected</p>
          <p className="text-3xl font-bold text-accent-cyan">{skills.length}</p>
          <p className="text-xs text-text-secondary">/ {MIN_SKILLS}–{MAX_SKILLS}</p>
          <div className="mt-2 h-1.5 bg-[#333] rounded-full">
            <div className="h-full bg-accent-cyan rounded-full transition-all" style={{ width: `${Math.min(100, (skills.length / MAX_SKILLS) * 100)}%` }} />
          </div>
        </div>
        <div className="bg-[#1a2a2a] rounded-xl p-4">
          <p className="text-xs font-semibold text-accent-cyan mb-1">AI quality signal</p>
          <p className="text-xs text-text-secondary">
            {skills.length < MIN_SKILLS
              ? `Add ${MIN_SKILLS - skills.length} more skills to meet the minimum.`
              : `${skills.length} skills selected. Adding 2–3 more significantly improves trajectory accuracy and Lifter matching quality.`}
          </p>
        </div>
        {skills.length >= 3 && (
          <div className="bg-[#1a2a2a] rounded-xl p-4">
            <p className="text-xs text-text-secondary">
              <span className="text-accent-cyan font-semibold">Tip:</span> Skills from multiple sources produce the most accurate trajectories.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
