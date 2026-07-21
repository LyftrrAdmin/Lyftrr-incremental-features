'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 3;

const DESCRIBE_OPTIONS = [
  {
    id: 'components',
    label: "I haven't designed systems beyond single components",
  },
  {
    id: 'features',
    label: "I've designed features within an existing architecture",
  },
  {
    id: 'multi-service',
    label: "I've designed a multi-service system that senior engineers reviewed and approved",
  },
  {
    id: 'owned',
    label: "I've owned architecture across teams; others build on my designs",
  },
] as const;

const SHIPPED_OPTIONS = [
  '1–2',
  '3–5',
  '6–10',
  '11–20',
  '20+',
] as const;

export default function QuestionnaireOnePage() {
  const [describeId, setDescribeId] = useState<string>('features');
  const [shipped, setShipped] = useState('');

  return (
    <div className="relative min-h-screen overflow-hidden bg-dash-header-bg">
      <DashboardTopBar />

      <div className="relative mx-auto min-h-[1100px] w-full max-w-[1440px]">
        {/* Ambient shades — same as questionnaire-two */}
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
          className="pointer-events-none absolute left-[844px] top-[580px] z-0 h-[511px] w-[511px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-[-65px] top-[565px] z-0 h-[511px] w-[511px] rounded-full bg-[#33434A] opacity-100 blur-[160px]"
          aria-hidden
        />

        <section className="absolute left-[340px] top-[178px] z-10 flex h-[767px] w-[761px] max-w-[calc(100%-32px)] flex-col overflow-hidden rounded-[30px] border-0 bg-[#12171E]">
          {/* Card border — content area only, not footer */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-[676px] rounded-t-[30px] border border-b-0 border-[#5B5B5B]"
            aria-hidden
          />
          <div className="absolute left-[40px] top-[40px] z-10 flex h-[556px] w-[681px] max-w-[calc(100%-80px)] flex-col gap-10">
            {/* Progress — 3 of 5 filled, Primary Gradient */}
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

            {/* Question 1 */}
            <div className="flex flex-col gap-5">
              <h1 className="flex h-[25px] w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-none tracking-normal text-[#DDDDDD]">
                Which best describes you today?
              </h1>

              <div
                className="flex h-[332px] w-[681px] max-w-full flex-col gap-6"
                role="radiogroup"
                aria-label="Which best describes you today?"
              >
                {DESCRIBE_OPTIONS.map((option) => {
                  const selected = describeId === option.id;
                  return (
                    <div
                      key={option.id}
                      className={`box-border h-[65px] w-[680px] max-w-full rounded-[20px] p-px ${
                        selected
                          ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]'
                          : 'bg-transparent'
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setDescribeId(option.id)}
                        className="flex h-full w-full items-center rounded-[19px] bg-[#1D232B] px-4 text-left transition-colors hover:bg-[#222830]"
                      >
                        <span className="flex h-5 min-w-0 items-center gap-4">
                          <span
                            className={`relative flex h-5 w-5 shrink-0 rounded-[10px] ${
                              selected
                                ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] shadow-[0px_4px_20px_0px_rgba(0,0,0,0.06)]'
                                : 'bg-[#FFFFFF1A]'
                            }`}
                            aria-hidden
                          >
                            {selected ? (
                              <span className="absolute left-[3px] top-[3px] h-3.5 w-3.5 rounded-[10px] bg-white" />
                            ) : null}
                          </span>
                          <span className="flex h-5 min-w-0 items-center font-outfit text-[16px] font-medium leading-none tracking-normal text-[#D7D7D7]">
                            {option.label}
                          </span>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Question 2 */}
            <div className="flex flex-col gap-5">
              <h2 className="flex h-[25px] w-[681px] max-w-full items-center font-outfit text-[20px] font-medium leading-none tracking-normal text-[#DDDDDD]">
                Roughly how many such designs have shipped to production?
              </h2>

              <div className="relative w-full">
                <select
                  value={shipped}
                  onChange={(e) => setShipped(e.target.value)}
                  className="box-border h-[50px] w-[681px] max-w-full cursor-pointer appearance-none rounded-[12px] border-none bg-[#354749] px-5 pr-12 font-outfit text-[16px] font-normal text-[#93A9A2] outline-none transition-opacity focus:outline-none"
                  aria-label="Number of designs shipped to production"
                >
                  <option value="" disabled className="bg-[#354749] text-[#93A9A2]">
                    Select
                  </option>
                  {SHIPPED_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} className="bg-[#354749] text-[#93A9A2]">
                      {opt}
                    </option>
                  ))}
                </select>
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className="pointer-events-none absolute right-5 top-1/2 h-4 w-4 -translate-y-1/2 text-dash-text-faint"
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
          </div>

          {/* Footer — background only, no border */}
          <div
            className="absolute left-0 top-[676px] z-10 h-[91px] w-full rounded-b-[30px] border-0 bg-[#181D25] shadow-none"
            aria-hidden
          />
          <Link
            href="/questionnaire-two"
            className="absolute left-[487px] top-[697px] z-20 box-border inline-flex h-[50px] w-[246px] items-center justify-center gap-2.5 rounded-[10px] bg-[#064655] px-5 py-3 transition-opacity hover:opacity-90"
          >
            <span className="h-[13px] w-[65px] text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white">
              Next Skill
            </span>
          </Link>
        </section>
      </div>
    </div>
  );
}
