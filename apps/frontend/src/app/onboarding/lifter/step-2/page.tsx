'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { SKILLS } from '@lyftrr/constants';
import type { ServiceOfferingInput } from '@lyftrr/types';
import { config } from '@/config';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { fetchLifterMe } from '@/lib/lifter-me';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

interface SelectedExpertise { key: string; label: string }

function labelForKey(key: string): string {
  return (SKILLS as Record<string, { label?: string }>)[key]?.label ?? key;
}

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
  { value: 'video_call',     label: 'Video Call' },
  { value: 'async_feedback', label: 'Async' },
  { value: 'chat',           label: 'Phone' },
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

// The backend's day_of_week enum uses full lowercase names — sending the short UI
// labels directly (as this previously did) fails its validity filter silently, so
// no availability window was ever actually created. Map both directions.
const DAY_TO_BACKEND: Record<typeof DAYS[number], string> = {
  Mon: 'monday', Tue: 'tuesday', Wed: 'wednesday', Thu: 'thursday', Fri: 'friday', Sat: 'saturday', Sun: 'sunday',
};
const BACKEND_TO_DAY = Object.fromEntries(
  Object.entries(DAY_TO_BACKEND).map(([short, full]) => [full, short]),
) as Record<string, typeof DAYS[number]>;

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
}

function emptyOffering(): OfferingDraft {
  return { title: '', category: 'career_guidance', price_inr: '', duration_minutes: 45, delivery_format: 'video_call', description: '' };
}

// A repeatable availability block: a set of days that all share one exact time
// range. Multiple blocks let a Lifter express disjoint hours on the same day
// (e.g. 7–9 AM and 6–9 PM on Mon/Wed/Fri) — one shared range for every selected
// day can't represent that.
interface AvailBlockDraft {
  days: string[]; // short labels, e.g. 'Mon' — see DAYS
  start: string;
  end: string;
}

const MAX_AVAIL_BLOCKS = 5;

function emptyAvailBlock(): AvailBlockDraft {
  return { days: [], start: '09:00', end: '17:00' };
}

export default function LifterStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const { getToken } = useAuth();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [expertise, setExpertise] = useState<SelectedExpertise[]>(
    ((state.lifterData?.expertise_areas as string[] | undefined) ?? []).map((k) => ({
      key: k,
      label: labelForKey(k),
    })),
  );
  const [expertiseLevel, setExpertiseLevel] = useState<'expert' | 'can_advise'>('expert');
  const [offerings, setOfferings] = useState<OfferingDraft[]>([emptyOffering()]);
  const [availBlocks, setAvailBlocks] = useState<AvailBlockDraft[]>([emptyAvailBlock()]);

  // The wizard's local draft is cleared on a successful submit, so a Lifter
  // returning to fix "changes requested" feedback would otherwise see a single
  // blank offering and zero expertise areas. If there's no local draft to resume,
  // pull the last saved expertise/offerings/availability from the backend.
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
    if (!hydrated || prefillAttemptedRef.current) return;
    const draftOfferings = state.lifterData?.service_offerings;
    if (Array.isArray(draftOfferings) && draftOfferings.length > 0) return;
    prefillAttemptedRef.current = true;
    void (async () => {
      try {
        const me = await fetchLifterMe();
        if (me.expertise_areas.length > 0) {
          setExpertise(me.expertise_areas.map((k) => ({ key: k, label: labelForKey(k) })));
        }
        if (me.service_offerings.length > 0) {
          setOfferings(
            me.service_offerings.map((o) => ({
              title: o.title,
              category: o.category as ServiceOfferingInput['category'],
              price_inr: String(o.price_inr),
              duration_minutes: o.duration_minutes,
              delivery_format: o.delivery_format as ServiceOfferingInput['delivery_format'],
              description: o.description,
            })),
          );
        }
        if (me.availability_blocks.length > 0) {
          setAvailBlocks(
            me.availability_blocks.map((b) => ({
              days: b.days_of_week.map((d) => BACKEND_TO_DAY[d]).filter((d): d is typeof DAYS[number] => Boolean(d)),
              start: b.start_time,
              end: b.end_time,
            })),
          );
        }
      } catch {
        // Best-effort — leave the form blank rather than block editing.
      }
    })();
  }, [hydrated, state.lifterData]);

  // Catalog-backed expertise search (same source as riser skill selection),
  // so selected values are real catalog keys that pass backend validation.
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<{ key: string; label: string }[]>([]);
  const [loadingSkills, setLoadingSkills] = useState(false);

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
        const data = (await res.json()) as { results?: { key: string; label: string }[] };
        setSearchResults(data.results ?? []);
      } catch {
        // ignore — empty results
      } finally {
        setLoadingSkills(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, getToken]);

  function addExpertise(key: string, label: string) {
    setExpertise((prev) => {
      if (prev.find((e) => e.key === key)) return prev;
      if (prev.length >= MAX_EXPERTISE) return prev;
      return [...prev, { key, label }];
    });
    setSearch('');
    setSearchResults([]);
  }

  function removeExpertise(key: string) {
    setExpertise((prev) => prev.filter((e) => e.key !== key));
  }

  function updateOffering(index: number, patch: Partial<OfferingDraft>) {
    setOfferings((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  }

  function updateAvailBlock(index: number, patch: Partial<AvailBlockDraft>) {
    setAvailBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }

  function toggleAvailBlockDay(index: number, day: string) {
    setAvailBlocks((prev) =>
      prev.map((b, i) => {
        if (i !== index) return b;
        const days = b.days.includes(day) ? b.days.filter((d) => d !== day) : [...b.days, day];
        return { ...b, days };
      })
    );
  }

  function handleContinue() {
    if (!store || !userId || expertise.length < MIN_EXPERTISE) return;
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

    // The backend's day_of_week enum only accepts full lowercase names — map the
    // short UI labels ("Mon") before sending, otherwise every day silently fails
    // validation and no availability window ever gets created. Blocks with no
    // days selected, or an invalid range, are dropped rather than sent as noise.
    const availabilityBlocks = availBlocks
      .filter((b) => b.days.length > 0 && b.start < b.end)
      .map((b) => ({
        days_of_week: b.days.map((d) => DAY_TO_BACKEND[d as typeof DAYS[number]]).filter(Boolean),
        start_time: b.start,
        end_time: b.end,
      }))
      .filter((b) => b.days_of_week.length > 0);

    store.updateLifterData({
      expertise_areas: expertise.map((e) => e.key),
      service_offerings: serviceOfferings,
      availability_blocks: availabilityBlocks,
    } as Parameters<typeof store.updateLifterData>[0]);
    saveDraft(userId, 'lifter', 2, {
      ...store.getState().lifterData,
      _resumeStep: '/onboarding/lifter/verification',
    }).catch(() => {});

    router.push('/onboarding/lifter/verification');
  }

  if (!store || !userId) return null;

  const canContinue =
    expertise.length >= MIN_EXPERTISE &&
    offerings.some((o) => o.title.trim() && o.description.trim() && o.price_inr) &&
    availBlocks.every((b) => b.days.length === 0 || b.start < b.end);

  return (
    <div className="flex-1 flex bg-zinc-950">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-0">

        {/* Progress header */}
        <div className="border-b border-zinc-900 bg-zinc-950 px-10 py-4">
          <div className="flex items-center gap-0 max-w-2xl mx-auto w-full">
            {[
              { num: 1, label: 'Background', done: true, active: false },
              { num: 2, label: 'Expertise', done: false, active: true },
              { num: 3, label: 'Verification', done: false, active: false },
            ].map((step, i) => (
              <div key={step.num} className="flex items-center gap-0">
                <div className="flex items-center gap-2">
                  <div className={[
                    'w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors',
                    step.done ? 'bg-amber-500 text-zinc-950' : step.active ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-600',
                  ].join(' ')}>
                    {step.done ? '✓' : step.num}
                  </div>
                  <span className={['text-sm font-medium', (step.active || step.done) ? 'text-white' : 'text-zinc-600'].join(' ')}>
                    {step.label}
                  </span>
                </div>
                {i < 2 && <div className={['mx-4 h-px w-12', step.done ? 'bg-amber-500/40' : 'bg-zinc-800'].join(' ')} />}
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          <div className="px-10 py-8 max-w-2xl w-full mx-auto">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-white mb-1">Expertise & offerings</h1>
              <p className="text-sm text-zinc-400">Define what you can teach and how Risers can book sessions with you.</p>
            </div>

            <div className="flex flex-col gap-8">
              {/* Expertise Areas */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    Expertise Areas * ({MIN_EXPERTISE}–{MAX_EXPERTISE})
                  </label>
                  <span className={['text-xs font-semibold', expertise.length >= MIN_EXPERTISE ? 'text-amber-500' : 'text-zinc-600'].join(' ')}>
                    {expertise.length} selected
                  </span>
                </div>
                {/* Selected expertise (removable) */}
                {expertise.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {expertise.map((e) => (
                      <button
                        key={e.key}
                        type="button"
                        onClick={() => removeExpertise(e.key)}
                        className="px-4 py-2 rounded-lg border text-sm font-medium transition-all bg-amber-500/20 border-amber-500/60 text-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.15)] flex items-center gap-2"
                      >
                        {e.label}
                        <span aria-hidden className="text-amber-400/70">×</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Search the skills catalog to add expertise */}
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search expertise areas (e.g. System Design, Team Leadership)…"
                  disabled={expertise.length >= MAX_EXPERTISE}
                  className="bg-base border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-3 text-white text-sm outline-none transition-colors placeholder:text-zinc-600 disabled:opacity-40"
                />
                {(loadingSkills || searchResults.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {loadingSkills ? (
                      <p className="text-xs text-zinc-500">Searching…</p>
                    ) : (
                      searchResults
                        .filter((r) => !expertise.find((e) => e.key === r.key))
                        .map((r) => (
                          <button
                            key={r.key}
                            type="button"
                            disabled={expertise.length >= MAX_EXPERTISE}
                            onClick={() => addExpertise(r.key, r.label)}
                            className="px-4 py-2 rounded-lg border text-sm font-medium transition-all disabled:opacity-30 border-zinc-800 text-zinc-400 bg-base hover:border-amber-500/40 hover:text-white"
                          >
                            {r.label}
                          </button>
                        ))
                    )}
                  </div>
                )}
                <p className="text-xs text-zinc-600">Pick from the LYFTRR skills catalog · Expertise carries 30% weight in Riser matching</p>

                {/* Expertise level */}
                <div className="flex items-center gap-6 mt-1">
                  {(['expert', 'can_advise'] as const).map((level) => (
                    <label key={level} className="flex items-center gap-2 text-sm text-zinc-400 cursor-pointer" onClick={() => setExpertiseLevel(level)}>
                      <span className={[
                        'w-4 h-4 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors',
                        expertiseLevel === level ? 'border-amber-500 bg-amber-500' : 'border-zinc-700',
                      ].join(' ')}>
                        {expertiseLevel === level && <span className="w-1.5 h-1.5 rounded-sm bg-zinc-950" />}
                      </span>
                      {level === 'expert' ? 'Expert' : 'Can advise'}
                    </label>
                  ))}
                </div>
              </div>

              {/* Weekly Availability — a repeatable list of blocks (days + an exact hour
                  range), lifter-wide across every offering. Multiple blocks let a Lifter
                  cover disjoint hours in the same day, e.g. mornings AND evenings. */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Weekly Availability</label>
                  <span className="text-xs text-zinc-600">Optional</span>
                </div>

                {availBlocks.map((block, i) => (
                  <div key={i} className="bg-base border border-zinc-800 rounded-xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-500">Time Block {i + 1}</p>
                      {availBlocks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setAvailBlocks((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      {DAYS.map((day) => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleAvailBlockDay(i, day)}
                          className={[
                            'px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
                            block.days.includes(day)
                              ? 'bg-amber-500 text-zinc-950 border-amber-500'
                              : 'border-zinc-800 text-zinc-400 hover:border-amber-500/40 hover:text-white',
                          ].join(' ')}
                        >
                          {day}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="time"
                        value={block.start}
                        onChange={(e) => updateAvailBlock(i, { start: e.target.value })}
                        className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2.5 text-white text-sm outline-none transition-colors"
                      />
                      <span className="text-zinc-600 text-sm">to</span>
                      <input
                        type="time"
                        value={block.end}
                        onChange={(e) => updateAvailBlock(i, { end: e.target.value })}
                        className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2.5 text-white text-sm outline-none transition-colors"
                      />
                    </div>
                    {block.days.length > 0 && block.start >= block.end && (
                      <p className="text-xs text-red-400">End time must be after start time.</p>
                    )}
                  </div>
                ))}

                {availBlocks.length < MAX_AVAIL_BLOCKS && (
                  <button
                    type="button"
                    onClick={() => setAvailBlocks((prev) => [...prev, emptyAvailBlock()])}
                    className="w-full py-2.5 rounded-xl border border-dashed border-zinc-800 text-sm text-zinc-600 hover:border-amber-500/40 hover:text-amber-400 transition-colors"
                  >
                    + Add another time block
                  </button>
                )}
                <p className="text-xs text-zinc-600">
                  Risers can only book within these hours — leave blank for now and set it later if unsure.
                </p>
              </div>

              {/* Offering Builder */}
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">Session Offerings *</h2>
                  <span className="text-xs text-zinc-600">At least 1 required</span>
                </div>

                {offerings.map((offering, i) => (
                  <div key={i} className="bg-base border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-500">Offering #{i + 1}</p>
                      {offerings.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOfferings((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Title */}
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Title *</label>
                      <input
                        value={offering.title}
                        onChange={(e) => updateOffering(i, { title: e.target.value })}
                        placeholder="Engineering Leadership Coaching"
                        className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2.5 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                      />
                    </div>

                    {/* Category + Price */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Category</label>
                        <select
                          value={offering.category}
                          onChange={(e) => updateOffering(i, { category: e.target.value as ServiceOfferingInput['category'] })}
                          className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2.5 text-white text-sm outline-none transition-colors"
                        >
                          {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>{label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Price (INR)</label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-600 text-sm">₹</span>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            value={offering.price_inr}
                            onChange={(e) => updateOffering(i, { price_inr: e.target.value })}
                            placeholder="1500"
                            className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg pl-8 pr-4 py-2.5 text-white text-sm outline-none transition-colors placeholder:text-zinc-600"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Duration */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Duration</label>
                      <div className="flex gap-2">
                        {DURATION_OPTIONS.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => updateOffering(i, { duration_minutes: d })}
                            className={[
                              'px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
                              offering.duration_minutes === d
                                ? 'bg-amber-500 text-zinc-950 border-amber-500'
                                : 'border-zinc-800 text-zinc-400 hover:border-amber-500/40 hover:text-white',
                            ].join(' ')}
                          >
                            {d} min
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Format */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Format</label>
                      <div className="flex gap-2">
                        {FORMAT_OPTIONS.map(({ value, label }) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => updateOffering(i, { delivery_format: value })}
                            className={[
                              'px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
                              offering.delivery_format === value
                                ? 'bg-amber-500 text-zinc-950 border-amber-500'
                                : 'border-zinc-800 text-zinc-400 hover:border-amber-500/40 hover:text-white',
                            ].join(' ')}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Description */}
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Description *</label>
                      <textarea
                        value={offering.description}
                        onChange={(e) => updateOffering(i, { description: e.target.value })}
                        placeholder="Structured 45-minute session focused on engineering leadership..."
                        rows={3}
                        maxLength={500}
                        className="bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-4 py-2.5 text-white text-sm outline-none resize-none transition-colors placeholder:text-zinc-600"
                      />
                    </div>

                  </div>
                ))}

                {offerings.length < MAX_OFFERINGS && (
                  <button
                    type="button"
                    onClick={() => setOfferings((prev) => [...prev, emptyOffering()])}
                    className="w-full py-3 rounded-xl border border-dashed border-zinc-800 text-sm text-zinc-600 hover:border-amber-500/40 hover:text-amber-400 transition-colors"
                  >
                    + Add another offering
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky CTA footer */}
        <div className="border-t border-zinc-900 bg-zinc-950 px-10 py-4 flex items-center justify-center">
          <div className="flex items-center justify-between max-w-2xl w-full">
            <button
              type="button"
              onClick={() => router.push('/onboarding/lifter/step-1')}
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
              className="bg-amber-500 text-zinc-950 font-bold px-8 py-3 rounded-xl hover:opacity-90 active:scale-[0.98] disabled:opacity-40 transition-all text-sm shadow-[0_0_20px_rgba(245,158,11,0.25)] flex items-center gap-2"
            >
              Continue to Verification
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
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Step 2 of 3</p>
          </div>
          <p className="text-base font-bold text-white">Expertise & Offerings</p>
          <p className="text-xs text-zinc-600 mt-1">~5 min to complete</p>
        </div>

        <div>
          <p className="text-xs font-bold text-white mb-1">Expertise selected</p>
          <p className="text-3xl font-extrabold text-amber-500">{expertise.length}</p>
          <p className="text-xs text-zinc-600">of {MIN_EXPERTISE}–{MAX_EXPERTISE} recommended</p>
        </div>

        <div className="h-px bg-zinc-900" />

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-1.5">Pricing guidance</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Top Lifters in your area charge ₹1,000–₹3,000 per session. Starting mid-range maximises early bookings.
          </p>
        </div>

        <div className="rounded-lg bg-base border border-zinc-900 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-1.5">Pro tip</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Offering at least 2 different formats increases your booking rate by 40%.
          </p>
        </div>
      </aside>
    </div>
  );
}
