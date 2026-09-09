'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import type { ServiceOfferingInput } from '@lyftrr/types';
import {
  SESSION_VALUE_MIN_INR,
  SESSION_VALUE_MAX_INR,
  SERVICE_OFFERING_DURATION_OPTIONS_MINUTES,
  SERVICE_OFFERING_HELPING_TAGS_MAX,
  SERVICE_OFFERING_TITLE_MAX_LENGTH,
  SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH,
  LIFTER_AVAILABILITY_BLOCKS_MAX,
} from '@lyftrr/constants';
import { saveDraft } from '@/lib/onboarding-draft-api';
import { fetchLifterMe } from '@/lib/lifter-me';
import { OnboardingStepBar } from '@/components/onboarding/OnboardingStepBar';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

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

const DURATION_OPTIONS = SERVICE_OFFERING_DURATION_OPTIONS_MINUTES;
// Video is the only delivery format the backend actually implements — every
// accepted session gets a 100ms room regardless of delivery_format (see
// video.service.ts's ensureVideoRoom), so Async/Phone would silently behave
// like Video anyway. Only offer the format that matches real behavior.
const FORMAT_OPTIONS: { value: ServiceOfferingInput['delivery_format']; label: string }[] = [
  { value: 'video_call', label: 'Video Call' },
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

const MAX_OFFERINGS = 5;
const MAX_HELPING_TAGS = SERVICE_OFFERING_HELPING_TAGS_MAX;

interface OfferingDraft {
  title: string;
  category: ServiceOfferingInput['category'];
  price_inr: string;
  duration_minutes: number;
  delivery_format: ServiceOfferingInput['delivery_format'];
  description: string;
  helping_with_tags: string[];
}

function emptyOffering(): OfferingDraft {
  return { title: '', category: 'career_guidance', price_inr: '', duration_minutes: 45, delivery_format: 'video_call', description: '', helping_with_tags: [] };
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

const MAX_AVAIL_BLOCKS = LIFTER_AVAILABILITY_BLOCKS_MAX;

function emptyAvailBlock(): AvailBlockDraft {
  return { days: [], start: '09:00', end: '17:00' };
}

const INPUT_CLASS =
  'h-[46px] xl:h-[48px] rounded-xl bg-auth-input px-4 font-urbanist text-[16px] text-white outline-none border border-transparent focus:border-brand-cyan transition-colors';
const LABEL_CLASS = 'font-outfit font-medium text-sm text-auth-label';

export default function LifterStep3Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [offerings, setOfferings] = useState<OfferingDraft[]>([emptyOffering()]);
  const [availBlocks, setAvailBlocks] = useState<AvailBlockDraft[]>([emptyAvailBlock()]);
  const [tagInputs, setTagInputs] = useState<string[]>(['']);

  // The wizard's local draft is cleared on a successful submit, so a Lifter
  // returning to fix "changes requested" feedback would otherwise see a single
  // blank offering. If there's no local draft to resume, pull the last saved
  // offerings/availability from the backend.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (!store) return;
    if (store.persist.hasHydrated()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronous store-ready check, same pattern as step-1/step-2/verification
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
        if (me.service_offerings.length > 0) {
          const loaded = me.service_offerings.map((o) => ({
            title: o.title,
            category: o.category as ServiceOfferingInput['category'],
            price_inr: String(o.price_inr),
            duration_minutes: o.duration_minutes,
            delivery_format: o.delivery_format as ServiceOfferingInput['delivery_format'],
            description: o.description,
            helping_with_tags: o.helping_with_tags ?? [],
          }));
          setOfferings(loaded);
          setTagInputs(loaded.map(() => ''));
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

  function updateOffering(index: number, patch: Partial<OfferingDraft>) {
    setOfferings((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  }

  function addHelpingTag(index: number) {
    const value = tagInputs[index]?.trim();
    if (!value) return;
    setOfferings((prev) =>
      prev.map((o, i) => {
        if (i !== index) return o;
        if (o.helping_with_tags.includes(value) || o.helping_with_tags.length >= MAX_HELPING_TAGS) return o;
        return { ...o, helping_with_tags: [...o.helping_with_tags, value] };
      }),
    );
    setTagInputs((prev) => prev.map((v, i) => (i === index ? '' : v)));
  }

  function removeHelpingTag(index: number, tag: string) {
    setOfferings((prev) =>
      prev.map((o, i) => (i === index ? { ...o, helping_with_tags: o.helping_with_tags.filter((t) => t !== tag) } : o)),
    );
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
    if (!store || !userId) return;
    const validOfferings = offerings.filter((o) => o.title.trim() && o.description.trim() && o.price_inr);
    if (validOfferings.length === 0) return;

    const serviceOfferings: ServiceOfferingInput[] = validOfferings.map((o) => ({
      title: o.title.trim(),
      category: o.category,
      duration_minutes: o.duration_minutes,
      price_inr: parseInt(o.price_inr, 10) || 0,
      description: o.description.trim(),
      delivery_format: o.delivery_format,
      helping_with_tags: o.helping_with_tags,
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
      service_offerings: serviceOfferings,
      availability_blocks: availabilityBlocks,
    } as Parameters<typeof store.updateLifterData>[0]);
    saveDraft(userId, 'lifter', 3, {
      ...store.getState().lifterData,
      _resumeStep: '/onboarding/lifter/verification',
    }).catch(() => {});

    router.push('/onboarding/lifter/verification');
  }

  if (!store || !userId) return null;

  const canContinue =
    offerings.some((o) => o.title.trim() && o.description.trim() && o.price_inr) &&
    offerings.every(
      (o) =>
        !o.price_inr.trim() ||
        (Number(o.price_inr) >= SESSION_VALUE_MIN_INR && Number(o.price_inr) <= SESSION_VALUE_MAX_INR),
    ) &&
    availBlocks.every((b) => b.days.length === 0 || b.start < b.end);

  return (
    <div className="flex flex-col flex-1 px-6 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-12 2xl:px-[59px] 2xl:py-8">

      {/* Logo */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start" />

      <OnboardingStepBar currentStep={4} />

      <div className="flex flex-col flex-1 overflow-y-auto">
        <h1 className="font-outfit font-medium text-3xl xl:text-[36px] 2xl:text-[40px] leading-tight text-white m-0 mb-2">
          Add Offering
        </h1>
        <p className="font-urbanist font-normal text-lg 2xl:text-xl leading-relaxed m-0 mb-4 2xl:mb-7 text-auth-subtitle">
          Create sessions you want to offer
        </p>

        <div className="flex flex-col gap-6">
          {/* Offering Builder */}
          {offerings.map((offering, i) => (
            <div key={i} className="flex flex-col gap-3">
              {offerings.length > 1 && (
                <div className="flex items-center justify-between">
                  <p className="font-outfit text-xs font-bold uppercase tracking-wider text-brand-green">Offering #{i + 1}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setOfferings((prev) => prev.filter((_, idx) => idx !== i));
                      setTagInputs((prev) => prev.filter((_, idx) => idx !== i));
                    }}
                    className="font-outfit text-xs text-auth-muted hover:text-red-400 transition-colors"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Session Title</label>
                <input
                  value={offering.title}
                  onChange={(e) => updateOffering(i, { title: e.target.value })}
                  placeholder="Session Title"
                  maxLength={SERVICE_OFFERING_TITLE_MAX_LENGTH}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-5">
                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <label className={LABEL_CLASS}>Category</label>
                  <select
                    value={offering.category}
                    onChange={(e) => updateOffering(i, { category: e.target.value as ServiceOfferingInput['category'] })}
                    className={`${INPUT_CLASS} appearance-none cursor-pointer`}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                      <option key={val} value={val} style={{ background: '#1c1c1e', color: '#fff' }}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <label className={LABEL_CLASS}>Price (INR)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-auth-muted text-sm">₹</span>
                    <input
                      type="number"
                      min={SESSION_VALUE_MIN_INR}
                      max={SESSION_VALUE_MAX_INR}
                      value={offering.price_inr}
                      onChange={(e) => updateOffering(i, { price_inr: e.target.value })}
                      placeholder={String(SESSION_VALUE_MIN_INR)}
                      className={`${INPUT_CLASS} w-full pl-8`}
                    />
                  </div>
                  <p className="font-urbanist text-xs text-auth-muted">
                    ₹{SESSION_VALUE_MIN_INR.toLocaleString('en-IN')}–₹{SESSION_VALUE_MAX_INR.toLocaleString('en-IN')} per session
                  </p>
                  {offering.price_inr.trim() &&
                    (Number(offering.price_inr) < SESSION_VALUE_MIN_INR || Number(offering.price_inr) > SESSION_VALUE_MAX_INR) && (
                      <p className="font-urbanist text-xs text-red-400">
                        Must be between ₹{SESSION_VALUE_MIN_INR.toLocaleString('en-IN')} and ₹{SESSION_VALUE_MAX_INR.toLocaleString('en-IN')}.
                      </p>
                    )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Session Duration</label>
                <select
                  value={offering.duration_minutes}
                  onChange={(e) => updateOffering(i, { duration_minutes: Number(e.target.value) })}
                  className={`${INPUT_CLASS} appearance-none cursor-pointer`}
                >
                  {DURATION_OPTIONS.map((d) => (
                    <option key={d} value={d} style={{ background: '#1c1c1e', color: '#fff' }}>{d} min</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Session Format</label>
                <select
                  value={offering.delivery_format}
                  onChange={(e) => updateOffering(i, { delivery_format: e.target.value as ServiceOfferingInput['delivery_format'] })}
                  className={`${INPUT_CLASS} appearance-none cursor-pointer`}
                >
                  {FORMAT_OPTIONS.map(({ value, label }) => (
                    <option key={value} value={value} style={{ background: '#1c1c1e', color: '#fff' }}>{label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Description</label>
                <textarea
                  value={offering.description}
                  onChange={(e) => updateOffering(i, { description: e.target.value })}
                  placeholder="e.g. 1:1 session to help you grow as an engineering leader."
                  rows={3}
                  maxLength={SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH}
                  className="w-full rounded-xl bg-auth-input px-4 py-3 font-urbanist text-[16px] text-white outline-none border border-transparent focus:border-brand-cyan transition-colors resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className={LABEL_CLASS}>What you will be helping with</label>
                  <span className="font-outfit text-xs text-auth-muted">Optional</span>
                </div>
                <input
                  value={tagInputs[i] ?? ''}
                  onChange={(e) => setTagInputs((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addHelpingTag(i))}
                  placeholder="Enter"
                  disabled={offering.helping_with_tags.length >= MAX_HELPING_TAGS}
                  className={`${INPUT_CLASS} disabled:opacity-40`}
                />
                {offering.helping_with_tags.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-1">
                    {offering.helping_with_tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => removeHelpingTag(i, tag)}
                        className="rounded-lg border border-brand-green/40 bg-brand-green/10 px-3 py-1.5 font-outfit text-sm font-medium text-brand-green flex items-center gap-1.5"
                      >
                        {tag}
                        <span aria-hidden>×</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {offerings.length < MAX_OFFERINGS && (
            <button
              type="button"
              onClick={() => {
                setOfferings((prev) => [...prev, emptyOffering()]);
                setTagInputs((prev) => [...prev, '']);
              }}
              className="font-outfit text-sm text-brand-green hover:underline self-end"
            >
              + Add Another Offering
            </button>
          )}

          <div className="h-px bg-auth-divider" />

          {/* Weekly Availability — a repeatable list of blocks (days + an exact hour
              range), lifter-wide across every offering. Multiple blocks let a Lifter
              cover disjoint hours in the same day, e.g. mornings AND evenings. */}
          <div className="flex flex-col gap-3">
            <h2 className="font-outfit font-medium text-xl text-white">Weekly Availability</h2>
            <p className="font-urbanist text-sm text-auth-muted -mt-1">Your general availability for sessions</p>

            {availBlocks.map((block, i) => (
              <div key={i} className="rounded-xl bg-auth-input p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <p className="font-outfit text-xs font-bold uppercase tracking-wider text-brand-green">Time Block {i + 1}</p>
                  {availBlocks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAvailBlocks((prev) => prev.filter((_, idx) => idx !== i))}
                      className="font-outfit text-xs text-auth-muted hover:text-red-400 transition-colors"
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
                      className={`rounded-lg border px-3 py-1.5 font-outfit text-xs font-medium transition-colors ${
                        block.days.includes(day)
                          ? 'brand-gradient-bg text-white border-transparent'
                          : 'border-auth-border text-auth-dim hover:text-white'
                      }`}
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
                    className="rounded-lg bg-auth-bg px-4 py-2.5 font-urbanist text-sm text-white outline-none border border-transparent focus:border-brand-cyan transition-colors"
                  />
                  <span className="font-urbanist text-sm text-auth-muted">to</span>
                  <input
                    type="time"
                    value={block.end}
                    onChange={(e) => updateAvailBlock(i, { end: e.target.value })}
                    className="rounded-lg bg-auth-bg px-4 py-2.5 font-urbanist text-sm text-white outline-none border border-transparent focus:border-brand-cyan transition-colors"
                  />
                </div>
                {block.days.length > 0 && block.start >= block.end && (
                  <p className="font-urbanist text-xs text-red-400">End time must be after start time.</p>
                )}
              </div>
            ))}

            {availBlocks.length < MAX_AVAIL_BLOCKS && (
              <button
                type="button"
                onClick={() => setAvailBlocks((prev) => [...prev, emptyAvailBlock()])}
                className="w-full py-2.5 rounded-xl border border-dashed border-auth-border font-outfit text-sm text-auth-muted hover:border-brand-green/40 hover:text-brand-green transition-colors"
              >
                + Add another time block
              </button>
            )}
            <p className="font-urbanist text-xs text-auth-muted">
              Risers can only book within these hours — leave blank for now and set it later if unsure.
            </p>
          </div>
        </div>
      </div>

      {/* Footer — Back + Proceed */}
      <div className="flex items-center justify-between mt-4 2xl:mt-6">
        <button
          type="button"
          onClick={() => router.push('/onboarding/lifter/step-2')}
          className="font-outfit text-sm text-auth-muted hover:text-white transition-colors"
        >
          Back
        </button>
        <button
          type="button"
          onClick={handleContinue}
          disabled={!canContinue}
          className="brand-gradient-bg rounded-xl px-8 py-3 font-outfit text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Proceed
        </button>
      </div>
    </div>
  );
}
