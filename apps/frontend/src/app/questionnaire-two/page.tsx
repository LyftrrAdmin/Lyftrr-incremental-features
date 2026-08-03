'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 3;

const BUDGET_OPTIONS = [
  'Under ₹5,000',
  '₹5,000 – ₹15,000',
  '₹15,000 – ₹50,000',
  '₹50,000+',
  'No budget limit',
] as const;

const LEARN_PREFS = [
  { id: 'hands-on', label: 'Hands-on projects' },
  { id: 'courses', label: 'Courses / videos' },
  { id: 'reading', label: 'Reading' },
  { id: 'mentor', label: 'With a mentor' },
] as const;

const HOURS_MIN = 5;
const HOURS_MAX = 20;

export default function QuestionnaireTwoPage() {
  const [budget, setBudget] = useState('');
  const [hours, setHours] = useState(13);
  const [prefs, setPrefs] = useState<string[]>(['hands-on', 'courses']);
  const [notes, setNotes] = useState('');

  const sliderPct = ((hours - HOURS_MIN) / (HOURS_MAX - HOURS_MIN)) * 100;

  function togglePref(id: string) {
    setPrefs((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-dash-header-bg">
      <DashboardTopBar />

      <div className="relative mx-auto min-h-[1200px] w-full max-w-[1440px]">
        {/* Ambient shades */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5336.png"
          alt=""
          className="pointer-events-none absolute left-[1040px] top-[63px] z-0 h-[363px] w-[363px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5338.png"
          alt=""
          className="pointer-events-none absolute left-[900px] top-[718px] z-0 h-[511px] w-[511px] max-w-none origin-center scale-125 opacity-100"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-[-65px] top-[565px] z-0 h-[511px] w-[511px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]"
          aria-hidden
        />

        <section className="absolute left-[340px] top-[178px] z-10 flex h-[980px] w-[761px] max-w-[calc(100%-32px)] flex-col overflow-hidden rounded-[30px] border-0 bg-dash-panel-bg">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-[889px] rounded-t-[30px] border border-b-0 border-dash-panel-border"
            aria-hidden
          />

          <div className="absolute left-[40px] top-[40px] z-10 flex w-[681px] max-w-[calc(100%-80px)] flex-col gap-8 pb-4">
            <div
              className="flex h-[4px] w-[681px] max-w-full gap-2"
              role="progressbar"
              aria-valuenow={CURRENT_STEP}
              aria-valuemin={1}
              aria-valuemax={TOTAL_STEPS}
              aria-label={`Step ${CURRENT_STEP} of ${TOTAL_STEPS}`}
            >
              {Array.from({ length: TOTAL_STEPS }, (_, i) => (
                <div
                  key={i}
                  className={`h-[4px] flex-1 rounded-[100px] ${
                    i < CURRENT_STEP ? 'brand-gradient-bg' : 'bg-auth-progress-off'
                  }`}
                />
              ))}
            </div>

            {/* Learning budget */}
            <div className="relative top-12 flex h-[95px] w-[681px] max-w-full flex-col gap-5">
              <label
                htmlFor="learning-budget"
                className="font-outfit text-[20px] font-medium leading-none tracking-normal text-dash-text-heading"
              >
                Learning budget
              </label>
              <div className="relative w-full">
                <select
                  id="learning-budget"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="box-border h-[50px] w-[681px] max-w-full cursor-pointer appearance-none rounded-[12px] border-none bg-dash-select-bg px-5 pr-12 font-outfit text-[16px] font-normal text-dash-select-placeholder outline-none focus:outline-none"
                >
                  <option value="" disabled className="bg-dash-select-bg text-dash-select-placeholder">
                    Select
                  </option>
                  {BUDGET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} className="bg-dash-select-bg text-dash-select-placeholder">
                      {opt}
                    </option>
                  ))}
                </select>
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className="pointer-events-none absolute right-5 top-1/2 h-4 w-4 -translate-y-1/2 text-dash-select-placeholder"
                  aria-hidden
                >
                  <path
                    d="M5 7.5L10 12.5L15 7.5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Time commitment */}
            <div className="flex min-h-[116px] w-[681px] max-w-full flex-col gap-5">
              <div className="flex flex-col gap-2">
                <h2 className="relative top-15 font-outfit text-[20px] font-medium leading-none tracking-normal text-dash-text-heading">
                  Time you can invest per week
                </h2>
                <p className="relative left-1 top-[90px] flex h-[13px] w-[429px] max-w-full items-center font-outfit text-[13px] font-semibold leading-[13px] tracking-normal text-dash-label-text">
                  At 5 hrs/wk this path typically takes ~42 months. At 8 hrs/wk: ~34 months.
                </p>
              </div>

              <div className="relative mt-25 h-[48px] w-[677px] max-w-full shrink-0 overflow-visible">
                {/* Base track — visible 6px bar */}
                <div
                  className="absolute left-0 top-[10px] z-0 h-[6px] w-full rounded-full bg-dash-slider-track"
                  aria-hidden
                />
                {/* Active fill — #16F3A2 */}
                <div
                  className="absolute left-[1.46px] top-[10px] z-[1] h-[6px] rounded-full bg-brand-green"
                  style={{
                    width: `${Math.max(11, (sliderPct / 100) * 675.54)}px`,
                  }}
                  aria-hidden
                />
                {/* Thumb — wrapper; white 15 + gradient 11 */}
                <div
                  className="absolute z-[3] -translate-x-1/2"
                  style={{
                    left: `${1.46 + (sliderPct / 100) * 675.54}px`,
                    top: '5px',
                  }}
                  aria-hidden
                >
                  <div className="relative flex h-[15px] w-[15px] items-center justify-center">
                    <div className="absolute inset-0 rounded-full bg-white shadow-[0px_5.43px_5.43px_0px_rgba(0,0,0,0.25)]" />
                    <div className="relative z-[1] h-[11px] w-[11px] rounded-full dash-ai-badge-gradient-bg" />
                  </div>
                </div>
                <span
                  className="absolute z-[2] -translate-x-1/2 whitespace-nowrap font-outfit text-[14px] font-medium leading-none text-dash-slider-label"
                  style={{
                    left: `${1.46 + (sliderPct / 100) * 675.54}px`,
                    top: '28px',
                  }}
                >
                  ~{hours} hrs
                </span>
                <input
                  type="range"
                  min={HOURS_MIN}
                  max={HOURS_MAX}
                  step={1}
                  value={hours}
                  onChange={(e) => setHours(Number(e.target.value))}
                  className="absolute inset-0 z-20 h-full w-full cursor-pointer opacity-0"
                  aria-valuemin={HOURS_MIN}
                  aria-valuemax={HOURS_MAX}
                  aria-valuenow={hours}
                  aria-label="Hours per week"
                />
              </div>
            </div>

            {/* Learning preferences */}
            <div className="mt-4 flex h-[199px] w-[681px] max-w-full flex-col gap-5">
              <h2 className="flex h-[25px] w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-none tracking-normal text-dash-text-heading">
                How do you learn best? (optional)
              </h2>
              <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-[25px] gap-y-6">
                {LEARN_PREFS.map((pref) => {
                  const selected = prefs.includes(pref.id);
                  return (
                    <button
                      key={pref.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => togglePref(pref.id)}
                      className="box-border flex h-[65px] w-[328px] max-w-full items-center gap-3 rounded-[20px] border-0 bg-dash-insight-tag-bg px-4 text-left transition-colors hover:bg-dash-card-hover-bg"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] ${
                          selected ? 'bg-brand-green' : 'bg-dash-option-unselected-bg'
                        }`}
                        aria-hidden
                      >
                        {selected ? (
                          <svg width="12" height="10" viewBox="0 0 12 10" fill="none">
                            <path
                              d="M1 5L4.5 8.5L11 1.5"
                              stroke="#12171E"
                              strokeWidth="1.75"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        ) : null}
                      </span>
                      <span className="font-outfit text-[15px] font-medium leading-none text-dash-radio-label">
                        {pref.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Additional notes */}
            <div className="flex h-[154px] w-[681px] max-w-full flex-col gap-5">
              <label
                htmlFor="anything-else"
                className="flex h-[25px] w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-none tracking-normal text-dash-text-heading"
              >
                Anything we should know? (optional)
              </label>
              <textarea
                id="anything-else"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. 'I want to stay in Pune', 'new baby — light load for 6 months', 'prefer open-source over certifications'..."
                className="box-border h-[109px] w-[681px] max-w-full resize-none rounded-[12px] border-none bg-dash-select-bg px-5 py-4 font-outfit text-[15px] font-normal leading-relaxed text-dash-radio-label outline-none placeholder:text-dash-select-placeholder focus:outline-none"
              />
            </div>
          </div>

          <div
            className="absolute bottom-0 left-0 z-10 h-[91px] w-full rounded-b-[30px] border-0 bg-dash-footer-bg shadow-none"
            aria-hidden
          />
          <Link
            href="/roadmap-loading"
            className="absolute left-[487px] top-[910px] z-20 box-border inline-flex h-[50px] w-[246px] items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 transition-opacity hover:opacity-90"
          >
            <span className="h-[13px] w-[130px] text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white">
              Build my roadmap
            </span>
          </Link>
        </section>
      </div>
    </div>
  );
}
