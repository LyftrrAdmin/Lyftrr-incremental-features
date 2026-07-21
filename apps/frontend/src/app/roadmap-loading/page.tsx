'use client';

import { useEffect, useState } from 'react';

const DESCRIBE_OPTIONS = [
  "I haven't designed systems beyond single components",
  "I've designed features within an existing architecture",
  "I've designed a multi-service system that senior engineers reviewed and approved",
  "I've owned architecture across teams; others build on my designs",
] as const;

const STATUS_MESSAGES = [
  'Skipping what you already know (2 items) — from skill check',
  'Pacing stages to 5 hrs/week,',
  'Anchoring salary journey to ₹28L, Bangalore…',
  'Validating timelines & milestones..',
] as const;

export default function RoadmapLoadingPage() {
  const [statusIndex, setStatusIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStatusIndex((i) => (i + 1) % STATUS_MESSAGES.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060E16]">
      <div className="relative mx-auto min-h-screen w-full max-w-[1440px]">
        {/* Ambient shades — same as questionnaire pages, above the dim so they read the same */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5336.png"
          alt=""
          className="pointer-events-none absolute left-[1040px] top-[63px] z-[3] h-[363px] w-[363px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5338.png"
          alt=""
          className="pointer-events-none absolute left-[900px] top-[718px] z-[3] h-[511px] w-[511px] max-w-none origin-center scale-125 opacity-100"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-[-65px] top-[565px] z-[3] h-[511px] w-[511px] rounded-full bg-[#33434A] opacity-100 blur-[160px]"
          aria-hidden
        />

        {/* Background questionnaire content — text + fields, no page header / no outer card border */}
        <div
          className="pointer-events-none absolute inset-0 z-[1] flex justify-center overflow-hidden px-6 pt-[72px]"
          aria-hidden
        >
          <div className="flex w-full max-w-[681px] flex-col gap-9 font-outfit opacity-50">
            {/* Q1 — Which best describes you today? */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-[#DDDDDD]">
                Which best describes you today?
              </p>
              <div className="flex flex-col gap-6">
                {DESCRIBE_OPTIONS.map((label, i) => {
                  const selected = i === 1;
                  return (
                    <div
                      key={label}
                      className={`box-border h-[65px] w-full rounded-[20px] p-px ${
                        selected
                          ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]'
                          : 'bg-transparent'
                      }`}
                    >
                      <div className="flex h-full w-full items-center gap-4 rounded-[19px] bg-[#1D232B] px-4">
                        <span
                          className={`relative flex h-5 w-5 shrink-0 rounded-[10px] ${
                            selected
                              ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]'
                              : 'bg-[#FFFFFF1A]'
                          }`}
                        >
                          {selected ? (
                            <span className="absolute left-[3px] top-[3px] h-3.5 w-3.5 rounded-[10px] bg-white" />
                          ) : null}
                        </span>
                        <span className="text-[16px] font-medium leading-none text-[#D7D7D7]">
                          {label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Q1 — shipped */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-[#DDDDDD]">
                Roughly how many such designs have shipped to production?
              </p>
              <div className="flex h-[50px] items-center justify-between rounded-[12px] bg-[#354749] px-5">
                <span className="text-[16px] text-[#93A9A2]">Select</span>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <path
                    d="M5 7.5L10 12.5L15 7.5"
                    stroke="#93A9A2"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Q2 — time */}
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <p className="text-[20px] font-medium leading-none text-[#DDDDDD]">
                  Time you can invest per week
                </p>
                <p className="text-[13px] font-semibold leading-[13px] text-[#D6D6D6]">
                  At 5 hrs/wk this path typically takes ~42 months. At 8 hrs/wk: ~34 months.
                </p>
              </div>
              <div className="relative h-[44px] w-full">
                <div className="absolute left-0 top-[10px] h-[6px] w-full rounded-full bg-[#404747]" />
                <div className="absolute left-[1.46px] top-[10px] h-[6px] w-[48px] rounded-full bg-[#16F3A2]" />
                <div className="absolute left-[48px] top-[5px] flex h-[15px] w-[15px] -translate-x-1/2 items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-white shadow-[0px_5.43px_5.43px_0px_rgba(0,0,0,0.25)]" />
                  <div className="relative z-[1] h-[11px] w-[11px] rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]" />
                </div>
                <span className="absolute left-[48px] top-[28px] -translate-x-1/2 text-[14px] font-medium text-[#9E9E9E]">
                  ~5 hrs
                </span>
              </div>
            </div>

            {/* Q2 — learning budget */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-[#DDDDDD]">Learning budget</p>
              <div className="flex h-[50px] items-center justify-between rounded-[12px] bg-[#354749] px-5">
                <span className="text-[16px] text-[#93A9A2]">Select</span>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <path
                    d="M5 7.5L10 12.5L15 7.5"
                    stroke="#93A9A2"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Soft dim so modal reads clearly */}
        <div className="absolute inset-0 z-[2] bg-[#060E16]/45 backdrop-blur-[2px]" aria-hidden />

        {/* Loading modal — Figma center card */}
        <div className="absolute inset-0 z-10 flex items-center justify-center px-4">
          <div
            role="status"
            aria-live="polite"
            className="box-border flex h-[271px] w-[438px] max-w-[calc(100%-32px)] flex-col items-center overflow-visible rounded-[28px] border-[0.5px] border-[#5B5B5B] bg-[#12171E] px-[23px] pb-12 pt-11 text-center"
          >
            <div className="flex h-[94px] w-[126px] items-center justify-center" aria-hidden>
              <span className="block h-7 w-7 rounded-[4px] bg-[#16F3A2]" />
            </div>
            <h1 className="h-6 w-[301px] max-w-full whitespace-nowrap text-center font-outfit text-[18px] font-semibold leading-6 tracking-normal text-[#DDDDDD]">
              Building Personalised Roadmap
            </h1>
            <p className="mt-3 h-6 w-[392px] shrink-0 whitespace-nowrap text-center font-outfit text-[14px] font-light leading-6 tracking-normal text-[#8A8A8A]">
              {STATUS_MESSAGES[statusIndex]}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
