'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import type { ServiceOfferingInput } from '@lyftrr/types';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const EXPERTISE_AREAS = [
  'Engineering Leadership',
  'System Architecture',
  'Career Transitions',
  'Product Strategy',
  'Interview Prep',
  'Resume Review',
  'Startup Advice',
  'Salary Negotiation',
] as const;

const CATEGORY_LABELS: Record<ServiceOfferingInput['category'], string> = {
  resume_review:      'Resume Review',
  mock_interview:     'Mock Interview',
  career_guidance:    'Career Guidance',
  skill_coaching:     'Skill Coaching',
  networking:         'Networking',
  portfolio_review:   'Portfolio Review',
  salary_negotiation: 'Salary Negotiation',
  other:              'Other',
};

const DURATION_OPTIONS = [30, 45, 60, 90] as const;
const FORMAT_OPTIONS: { value: ServiceOfferingInput['delivery_format']; label: string }[] = [
  { value: 'video_call',      label: 'Video Call' },
  { value: 'async_feedback',  label: 'Async' },
  { value: 'chat',            label: 'Phone' },
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const MIN_EXPERTISE = 2;
const MAX_EXPERTISE = 8;
const MAX_OFFERINGS = 5;

interface OfferingDraft {
  title: string;
  category: ServiceOfferingInput['category'];
  price_inr: string;
  duration_minutes: number;
  delivery_format: ServiceOfferingInput['delivery_format'];
  description: string;
  days_of_week: string[];
}

function emptyOffering(): OfferingDraft {
  return {
    title: '',
    category: 'career_guidance',
    price_inr: '',
    duration_minutes: 45,
    delivery_format: 'video_call',
    description: '',
    days_of_week: [],
  };
}

export default function LifterStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [expertise, setExpertise] = useState<string[]>([]);
  const [expertiseLevel, setExpertiseLevel] = useState<'expert' | 'can_advise'>('expert');
  const [offerings, setOfferings] = useState<OfferingDraft[]>([emptyOffering()]);

  function toggleExpertise(area: string) {
    setExpertise((prev) => {
      if (prev.includes(area)) return prev.filter((e) => e !== area);
      if (prev.length >= MAX_EXPERTISE) return prev;
      return [...prev, area];
    });
  }

  function updateOffering(index: number, patch: Partial<OfferingDraft>) {
    setOfferings((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  }

  function toggleOfferingDay(index: number, day: string) {
    setOfferings((prev) =>
      prev.map((o, i) => {
        if (i !== index) return o;
        const days = o.days_of_week.includes(day)
          ? o.days_of_week.filter((d) => d !== day)
          : [...o.days_of_week, day];
        return { ...o, days_of_week: days };
      })
    );
  }

  function handleContinue() {
    if (!store || expertise.length < MIN_EXPERTISE) return;
    const validOfferings = offerings.filter((o) => o.title.trim() && o.description.trim() && o.price_inr);
    if (validOfferings.length === 0) return;

    const serviceOfferings: ServiceOfferingInput[] = validOfferings.map((o) => ({
      title: o.title.trim(),
      category: o.category,
      duration_minutes: o.duration_minutes,
      price_inr: Math.min(10000, Math.max(0, parseInt(o.price_inr, 10) || 0)),
      description: o.description.trim(),
      delivery_format: o.delivery_format,
    }));

    const allDays = Array.from(new Set(validOfferings.flatMap((o) => o.days_of_week)));

    store.updateLifterData({
      expertise_areas: expertise,
      service_offerings: serviceOfferings,
      days_of_week: allDays,
    } as Parameters<typeof store.updateLifterData>[0]);

    router.push('/onboarding/lifter/verification');
  }

  if (!store || !userId) return null;

  const canContinue =
    expertise.length >= MIN_EXPERTISE &&
    offerings.some((o) => o.title.trim() && o.description.trim() && o.price_inr);

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main */}
      <div className="flex-1 overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="w-5 h-5 rounded-full bg-amber-500 text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Background</span>
          <div className="h-0.5 flex-1 bg-amber-500" />
          <span className="w-6 h-6 rounded-full bg-amber-500 text-black flex items-center justify-center text-xs font-bold">2</span>
          <span className="text-amber-400 font-medium">Expertise</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">3</span>
          <span className="text-text-secondary">Verification</span>
        </div>

        <div className="flex flex-col gap-6">
          {/* Expertise Areas */}
          <div>
            <p className="text-sm font-medium text-text-primary mb-3">
              Expertise Areas * (select {MIN_EXPERTISE}–{MAX_EXPERTISE})
            </p>
            <div className="flex flex-wrap gap-2 mb-3">
              {EXPERTISE_AREAS.map((area) => {
                const isSelected = expertise.includes(area);
                const isDisabled = !isSelected && expertise.length >= MAX_EXPERTISE;
                return (
                  <button
                    key={area}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => toggleExpertise(area)}
                    className={`px-4 py-2 rounded-full border text-sm transition-colors disabled:opacity-30 ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-500 text-amber-400'
                        : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-text-secondary mb-2">Suggested based on your background</p>
            <div className="flex items-center gap-4 mb-1">
              <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                <span
                  onClick={() => setExpertiseLevel('expert')}
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center cursor-pointer ${
                    expertiseLevel === 'expert' ? 'border-amber-500 bg-amber-500' : 'border-[#555]'
                  }`}
                >
                  {expertiseLevel === 'expert' && <span className="w-1.5 h-1.5 rounded-full bg-black" />}
                </span>
                Expert
              </label>
              <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                <span
                  onClick={() => setExpertiseLevel('can_advise')}
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center cursor-pointer ${
                    expertiseLevel === 'can_advise' ? 'border-amber-500' : 'border-[#555]'
                  }`}
                />
                Can advise
              </label>
            </div>
            <p className="text-xs text-text-secondary">Expertise areas carry 30% weight in Riser-Lifter matching</p>
          </div>

          {/* Offering Builder */}
          <div>
            <h2 className="text-base font-semibold text-text-primary mb-4">Offering Builder</h2>
            <div className="flex flex-col gap-4">
              {offerings.map((offering, i) => (
                <div key={i} className="bg-[#252525] border border-[#333] rounded-xl p-5">
                  <p className="text-sm font-semibold text-amber-400 mb-4">Offering #{i + 1}</p>

                  {/* Title */}
                  <div className="flex flex-col gap-1 mb-4">
                    <label className="text-xs font-medium text-text-primary">Title *</label>
                    <input
                      value={offering.title}
                      onChange={(e) => updateOffering(i, { title: e.target.value })}
                      placeholder="Engineering Leadership Coaching"
                      className="bg-[#1a1a1a] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-2.5 text-text-primary text-sm outline-none"
                    />
                  </div>

                  {/* Category + Price */}
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-medium text-text-primary">Category</label>
                      <select
                        value={offering.category}
                        onChange={(e) => updateOffering(i, { category: e.target.value as ServiceOfferingInput['category'] })}
                        className="bg-[#1a1a1a] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-2.5 text-text-primary text-sm outline-none"
                      >
                        {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                          <option key={val} value={val}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-medium text-text-primary">Price (INR)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-sm">Rs</span>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={offering.price_inr}
                          onChange={(e) => updateOffering(i, { price_inr: e.target.value })}
                          placeholder="1500"
                          className="w-full bg-[#1a1a1a] border border-[#3a3a3a] focus:border-amber-500 rounded-lg pl-10 pr-4 py-2.5 text-text-primary text-sm outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="flex flex-col gap-1.5 mb-4">
                    <label className="text-xs font-medium text-text-primary">Duration</label>
                    <div className="flex gap-2">
                      {DURATION_OPTIONS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => updateOffering(i, { duration_minutes: d })}
                          className={`px-3 py-1.5 rounded-full border text-xs transition-colors ${
                            offering.duration_minutes === d
                              ? 'bg-amber-500 text-black border-amber-500'
                              : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                          }`}
                        >
                          {d} min
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Format */}
                  <div className="flex flex-col gap-1.5 mb-4">
                    <label className="text-xs font-medium text-text-primary">Format</label>
                    <div className="flex gap-2">
                      {FORMAT_OPTIONS.map(({ value, label }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => updateOffering(i, { delivery_format: value })}
                          className={`px-3 py-1.5 rounded-full border text-xs transition-colors ${
                            offering.delivery_format === value
                              ? 'bg-amber-500 text-black border-amber-500'
                              : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Description */}
                  <div className="flex flex-col gap-1 mb-4">
                    <label className="text-xs font-medium text-text-primary">Description</label>
                    <textarea
                      value={offering.description}
                      onChange={(e) => updateOffering(i, { description: e.target.value })}
                      placeholder="Structured 45-minute session focused on engineering leadership..."
                      rows={3}
                      maxLength={500}
                      className="bg-[#1a1a1a] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-2.5 text-text-primary text-sm outline-none resize-none"
                    />
                  </div>

                  {/* Weekly Availability */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-text-primary">Weekly Availability</label>
                    <div className="flex gap-2 flex-wrap">
                      {DAYS.map((day) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleOfferingDay(i, day)}
                          className={`px-3 py-1.5 rounded-full border text-xs transition-colors ${
                            offering.days_of_week.includes(day)
                              ? 'bg-amber-500 text-black border-amber-500'
                              : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                          }`}
                        >
                          {day}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {offerings.length < MAX_OFFERINGS && (
              <button
                type="button"
                onClick={() => setOfferings((prev) => [...prev, emptyOffering()])}
                className="mt-3 text-sm text-amber-400 hover:text-amber-300 font-medium"
              >
                + Add another offering
              </button>
            )}
          </div>

          <div className="flex justify-between items-center mt-4">
            <button
              type="button"
              onClick={() => router.push('/onboarding/lifter/step-1')}
              className="px-6 py-3 rounded-xl border border-[#3a3a3a] text-text-secondary hover:border-[#555]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleContinue}
              disabled={!canContinue}
              className="bg-amber-500 text-black font-semibold px-8 py-3 rounded-xl hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              Continue to Verification
            </button>
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider mb-1">Step 2 of 3</p>
          <p className="text-sm text-text-secondary">Expertise + Offerings</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-text-primary mb-1">Expertise selected</p>
          <p className="text-3xl font-bold text-amber-400">{expertise.length}</p>
          <p className="text-xs text-text-secondary">/ {MIN_EXPERTISE}–{MAX_EXPERTISE}</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-text-primary mb-2">Pricing guidance</p>
          <p className="text-xs text-text-secondary leading-relaxed">
            Top Lifters in your expertise area charge Rs 1,000 – Rs 3,000 per session. Starting in the middle range maximises bookings.
          </p>
        </div>
        <div className="bg-[#1a1a1a] rounded-xl p-4">
          <p className="text-xs text-text-secondary">
            <span className="text-amber-400 font-semibold">Tip:</span> Offering at least 2 different formats increases your booking rate by 40%.
          </p>
        </div>
      </aside>
    </div>
  );
}
