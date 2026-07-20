'use client';

import { useEffect } from 'react';
import Link from 'next/link';

const OPTIONS = [
  {
    letter: 'Option A',
    title: 'Senior SWE → Staff Engineer',
    highlighted: true,
    cta: { label: 'Proceed with this Trajectory', href: '/trajectory/summary' },
  },
  {
    letter: 'Option B',
    title: 'Senior SWE → Staff Engineer',
    highlighted: false,
    cta: { label: 'View All Details', href: '/trajectory-detail' },
  },
  {
    letter: 'Option C',
    title: 'Senior SWE → Staff Engineer',
    highlighted: false,
    cta: { label: 'View All Details', href: '/trajectory-detail' },
  },
] as const;

type TrajectoryCompareOverlayProps = {
  open: boolean;
  onClose: () => void;
};

export function TrajectoryCompareOverlay({ open, onClose }: TrajectoryCompareOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-trajectories-title"
      className="fixed inset-0 z-[80] overflow-y-auto"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-black/80 backdrop-blur-[2px]" aria-hidden />

      <div className="relative mx-auto min-h-[1050px] w-full max-w-[1440px]">
        <h2
          id="compare-trajectories-title"
          className="absolute left-[163px] top-[188px] z-[90] flex h-[34px] w-[388px] items-center font-outfit text-[20px] font-semibold leading-5 tracking-normal text-auth-text"
        >
          Compare all trajectory options
        </h2>
        <p className="absolute left-[163px] top-[226px] z-[90] flex h-[17px] w-[556px] max-w-[calc(100%-190px)] items-center font-outfit text-[14px] font-normal leading-6 tracking-normal text-[#9A9898]">
          Choose the path that aligns best with your goals, timeline and preferences
        </p>
        <p className="absolute left-[163px] top-[287px] z-[90] flex h-[34px] w-[175px] items-center font-outfit text-[16px] font-semibold leading-5 tracking-normal text-auth-text">
          Trajectory Overview
        </p>
        <p className="absolute left-[368px] top-[287px] z-[90] flex h-[34px] w-[280px] items-center whitespace-nowrap font-outfit text-[16px] font-semibold leading-5 tracking-normal">
          <span className="text-brand-green">Option A</span>
          <span className="text-auth-text">- Senior SWE→ Staff Engineer</span>
        </p>
        <p className="absolute left-[678px] top-[287px] z-[90] flex h-[34px] w-[277px] items-center whitespace-nowrap font-outfit text-[16px] font-semibold leading-5 tracking-normal">
          <span className="text-brand-green">Option B</span>
          <span className="text-auth-text">- Senior SWE→ Staff Engineer</span>
        </p>
        <p className="absolute left-[985px] top-[287px] z-[90] flex h-[34px] w-[277px] items-center whitespace-nowrap font-outfit text-[16px] font-semibold leading-5 tracking-normal">
          <span className="text-brand-green">Option C</span>
          <span className="text-auth-text">- Senior SWE→ Staff Engineer</span>
        </p>

        <div className="absolute left-[163px] top-[391px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Estimated Salary at Target</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">Rs. 58-65 LPA</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">Rs. 60-68 LPA</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">Rs. 48-60 LPA</span>
        </div>
        <div className="absolute left-[163px] top-[455px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Typical Salary Growth</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">107 %</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">118 %</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">83 %</span>
        </div>
        <div className="absolute left-[163px] top-[519px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Expected Timeline</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">36-48 months</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">36-48 months</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">42-54 months</span>
        </div>
        <div className="absolute left-[163px] top-[583px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Weekly Effort</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">6-8 hours a week</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">5-7 hours a week</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">7-9 hours a week</span>
        </div>
        <div className="absolute left-[163px] top-[647px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Success Rate</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">82 %</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">78 %</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">64 %</span>
        </div>
        <div className="absolute left-[163px] top-[711px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Learning Investment</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">Rs 5-10 K</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">Rs 8-15 K</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">Rs 10-18 K</span>
        </div>
        <div className="absolute left-[163px] top-[775px] z-[90] flex h-[34px] w-[1063px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Best if you</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">Love deep technical work</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">Enjoy leading people &amp; driving team success</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">Enjoy product thinking</span>
        </div>
        <div className="absolute left-[163px] top-[839px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-[#DDDDDD]">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Overall Fit/Match</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">94 %</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">87 %</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">72 %</span>
        </div>

        <div
          className="absolute left-[127px] top-[148px] h-[860px] w-[1186px] max-w-[calc(100%-32px)] overflow-hidden rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-10 pb-8 pt-[110px] shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-5 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-full text-dash-text-role transition-colors hover:bg-white/5 hover:text-auth-text"
            aria-label="Close comparison"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          {/* Option A column highlight — flush to panel bottom, no gap */}
          <div
            className="pointer-events-none absolute bottom-0 left-[222px] top-[127px] z-0 w-[313px] bg-[#212730]"
            aria-hidden
          />

          <div
            className="absolute left-[20px] top-[186px] z-10 h-0 w-[1136px] max-w-[calc(100%-40px)] border-t-[0.5px] border-[#555555]"
            aria-hidden
          />
          <div
            className="absolute bottom-0 left-[845px] top-[140px] z-10 w-0 border-l-[0.5px] border-[#555555]"
            aria-hidden
          />
          <div
            className="absolute left-[222px] top-[745px] z-10 h-0 w-[934px] max-w-[calc(100%-40px)] border-t-[0.5px] border-[#555555]"
            aria-hidden
          />

          <Link
            href={OPTIONS[0].cta.href}
            onClick={onClose}
            className="group absolute left-[245px] top-[773px] z-10 box-border inline-flex h-[50px] w-[268px] items-center justify-center gap-2.5 rounded-[10px] bg-[#064655] px-5 py-3 transition-colors hover:bg-white"
          >
            <span className="h-[13px] w-[198px] whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
              {OPTIONS[0].cta.label}
            </span>
          </Link>
          <Link
            href={OPTIONS[1].cta.href}
            onClick={onClose}
            className="group absolute left-[555px] top-[773px] z-10 box-border inline-flex h-[50px] w-[268px] items-center justify-center gap-2.5 rounded-[10px] bg-[#064655] px-5 py-3 transition-colors hover:bg-white"
          >
            <span className="h-[13px] w-[110px] whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
              {OPTIONS[1].cta.label}
            </span>
          </Link>
          <Link
            href={OPTIONS[2].cta.href}
            onClick={onClose}
            className="group absolute left-[862px] top-[773px] z-10 box-border inline-flex h-[50px] w-[268px] items-center justify-center gap-2.5 rounded-[10px] bg-[#064655] px-5 py-3 transition-colors hover:bg-white"
          >
            <span className="h-[13px] w-[110px] whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
              {OPTIONS[2].cta.label}
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
