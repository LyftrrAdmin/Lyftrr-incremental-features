'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import type { TrajectoryPathOption } from '@/lib/trajectory-paths';

const COLUMN_LETTERS = ['Option A', 'Option B', 'Option C'];

type TrajectoryCompareOverlayProps = {
  open: boolean;
  onClose: () => void;
  /** Real generated path options — only the first 3 are shown, matching this
   * overlay's fixed 3-column Figma layout. */
  paths: TrajectoryPathOption[];
};

export function TrajectoryCompareOverlay({ open, onClose, paths }: TrajectoryCompareOverlayProps) {
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const columns = paths.slice(0, 3);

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

  async function handleProceed(pathId: string) {
    if (selecting) return;
    setSelecting(true);
    try {
      const res = await authedFetch(
        `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(pathId)}/select`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) },
      );
      if (!res.ok) {
        setSelecting(false);
        return;
      }
      onClose();
      router.push('/baseline-assessment');
    } catch {
      setSelecting(false);
    }
  }

<<<<<<< HEAD
=======
  const colClass = (i: number) => (i > 0 ? 'border-l border-dash-divider-alt pl-6' : '');

>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-trajectories-title"
      className="fixed inset-0 z-[80] overflow-y-auto"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-black/80 backdrop-blur-[2px]" aria-hidden />

<<<<<<< HEAD
      <div className="relative mx-auto min-h-[1050px] w-full max-w-[1440px]">
        <h2
          id="compare-trajectories-title"
          className="absolute left-[163px] top-[188px] z-[90] flex h-[34px] w-[388px] items-center font-outfit text-[20px] font-semibold leading-5 tracking-normal text-auth-text"
        >
          Compare all trajectory options
        </h2>
        <p className="absolute left-[163px] top-[226px] z-[90] flex h-[17px] w-[556px] max-w-[calc(100%-190px)] items-center font-outfit text-[14px] font-normal leading-6 tracking-normal text-dash-insight-body">
          Choose the path that aligns best with your goals, timeline and preferences
        </p>
        <p className="absolute left-[163px] top-[287px] z-[90] flex h-[34px] w-[175px] items-center font-outfit text-[16px] font-semibold leading-5 tracking-normal text-auth-text">
          Trajectory Overview
        </p>
        {columns.map((path, i) => (
          <p
            key={path.id}
            className="absolute top-[287px] z-[90] flex h-[34px] w-[280px] items-center whitespace-nowrap font-outfit text-[16px] font-semibold leading-5 tracking-normal"
            style={{ left: [368, 678, 985][i] }}
          >
            <span className="text-brand-green">{COLUMN_LETTERS[i]}</span>
            <span className="text-auth-text"> - {path.pathName}</span>
          </p>
        ))}

        <div className="absolute left-[163px] top-[391px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Estimated Salary at Target</span>
          {columns.map((path) => (
            <span key={path.id} className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">
              Rs. {path.salaryLpa} LPA
            </span>
          ))}
        </div>
        <div className="mock-ribbon absolute left-[163px] top-[455px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Typical Salary Growth</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">107 %</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">118 %</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">83 %</span>
        </div>
        <div className="absolute left-[163px] top-[519px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Expected Timeline</span>
          {columns.map((path) => (
            <span key={path.id} className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">
              {path.timelineLabel}
            </span>
          ))}
        </div>
        <div className="mock-ribbon absolute left-[163px] top-[583px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Weekly Effort</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">6-8 hours a week</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">5-7 hours a week</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">7-9 hours a week</span>
        </div>
        <div className="mock-ribbon absolute left-[163px] top-[647px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Success Rate</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">82 %</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">78 %</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">64 %</span>
        </div>
        <div className="mock-ribbon absolute left-[163px] top-[711px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Learning Investment</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">Rs 5-10 K</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">Rs 8-15 K</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">Rs 10-18 K</span>
        </div>
        <div className="mock-ribbon absolute left-[163px] top-[775px] z-[90] flex h-[34px] w-[1063px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Best if you</span>
          <span className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">Love deep technical work</span>
          <span className="flex h-[34px] w-[307px] shrink-0 items-center">Enjoy leading people &amp; driving team success</span>
          <span className="flex h-[34px] min-w-0 flex-1 items-center">Enjoy product thinking</span>
        </div>
        <div className="absolute left-[163px] top-[839px] z-[90] flex h-[34px] w-[997px] items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
          <span className="flex h-[34px] w-[175px] shrink-0 items-center">Overall Fit/Match</span>
          {columns.map((path) => (
            <span key={path.id} className="ml-[30px] flex h-[34px] w-[310px] shrink-0 items-center">
              {path.matchScorePct} %
            </span>
          ))}
=======
      <div className="relative mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-10 sm:px-8 lg:px-[163px]">
        <div>
          <h2
            id="compare-trajectories-title"
            className="font-outfit text-[20px] font-semibold leading-5 tracking-normal text-auth-text"
          >
            Compare all trajectory options
          </h2>
          <p className="mt-3 font-outfit text-[14px] font-normal leading-6 tracking-normal text-dash-insight-body">
            Choose the path that aligns best with your goals, timeline and preferences
          </p>
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
        </div>

        <div
          className="relative w-full max-w-full rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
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

<<<<<<< HEAD
          <div className="pointer-events-none absolute bottom-0 left-[222px] top-[127px] z-0 w-[313px] bg-dash-compare-highlight-bg" aria-hidden />

          <div className="absolute left-[20px] top-[186px] z-10 h-0 w-[1136px] max-w-[calc(100%-40px)] border-t-[0.5px] border-dash-divider-alt" aria-hidden />
          <div className="absolute bottom-0 left-[845px] top-[140px] z-10 w-0 border-l-[0.5px] border-dash-divider-alt" aria-hidden />
          <div className="absolute left-[222px] top-[745px] z-10 h-0 w-[934px] max-w-[calc(100%-40px)] border-t-[0.5px] border-dash-divider-alt" aria-hidden />

          {columns.map((path, i) => {
            const left = [245, 555, 862][i];
            if (i === 0) {
              return (
                <button
                  key={path.id}
                  type="button"
                  disabled={selecting}
                  onClick={() => void handleProceed(path.id)}
                  className="group absolute top-[773px] z-10 box-border inline-flex h-[50px] w-[268px] items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ left }}
                >
                  <span className="h-[13px] w-[198px] whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
                    {selecting ? 'Starting…' : 'Proceed with this Trajectory'}
                  </span>
                </button>
              );
            }
            return (
              <Link
                key={path.id}
                href={`/trajectory-detail?id=${encodeURIComponent(path.id)}`}
                onClick={onClose}
                className="group absolute top-[773px] z-10 box-border inline-flex h-[50px] w-[268px] items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 transition-colors hover:bg-white"
                style={{ left }}
              >
                <span className="h-[13px] w-[110px] whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
                  View All Details
                </span>
              </Link>
            );
          })}
=======
          <div className="overflow-x-auto pt-8">
            <div className="grid min-w-[720px] grid-cols-[175px_repeat(3,minmax(180px,1fr))] items-start gap-x-6 gap-y-5 font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading">
              {/* Header row */}
              <p className="font-outfit text-[16px] font-semibold leading-5 tracking-normal text-auth-text">
                Trajectory Overview
              </p>
              {columns.map((path, i) => (
                <p key={path.id} className={`font-outfit text-[16px] font-semibold leading-5 tracking-normal ${colClass(i)}`}>
                  <span className="text-brand-green">{COLUMN_LETTERS[i]}</span>
                  <span className="text-auth-text"> - {path.pathName}</span>
                </p>
              ))}

              <div className="col-span-full h-0 border-t-[0.5px] border-dash-divider-alt" aria-hidden />

              <span>Estimated Salary at Target</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  Rs. {path.salaryLpa} LPA
                </span>
              ))}

              <span className="flex items-center gap-2">
                Typical Salary Growth
                <span className="mock-tag">Mock</span>
              </span>
              <span className={colClass(0)}>107 %</span>
              <span className={colClass(1)}>118 %</span>
              <span className={colClass(2)}>83 %</span>

              <span>Expected Timeline</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {path.timelineLabel}
                </span>
              ))}

              <span className="flex items-center gap-2">
                Weekly Effort
                <span className="mock-tag">Mock</span>
              </span>
              <span className={colClass(0)}>6-8 hours a week</span>
              <span className={colClass(1)}>5-7 hours a week</span>
              <span className={colClass(2)}>7-9 hours a week</span>

              <span className="flex items-center gap-2">
                Success Rate
                <span className="mock-tag">Mock</span>
              </span>
              <span className={colClass(0)}>82 %</span>
              <span className={colClass(1)}>78 %</span>
              <span className={colClass(2)}>64 %</span>

              <span className="flex items-center gap-2">
                Learning Investment
                <span className="mock-tag">Mock</span>
              </span>
              <span className={colClass(0)}>Rs 5-10 K</span>
              <span className={colClass(1)}>Rs 8-15 K</span>
              <span className={colClass(2)}>Rs 10-18 K</span>

              <span className="flex items-center gap-2">
                Best if you
                <span className="mock-tag">Mock</span>
              </span>
              <span className={colClass(0)}>Love deep technical work</span>
              <span className={colClass(1)}>Enjoy leading people &amp; driving team success</span>
              <span className={colClass(2)}>Enjoy product thinking</span>

              <div className="col-span-full h-0 border-t-[0.5px] border-dash-divider-alt" aria-hidden />

              <span>Overall Fit/Match</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {path.matchScorePct} %
                </span>
              ))}

              <span aria-hidden />
              {columns.map((path, i) =>
                i === 0 ? (
                  <button
                    key={path.id}
                    type="button"
                    disabled={selecting}
                    onClick={() => void handleProceed(path.id)}
                    className={`group flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 ${colClass(i)}`}
                  >
                    <span className="whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
                      {selecting ? 'Starting…' : 'Proceed with this Trajectory'}
                    </span>
                  </button>
                ) : (
                  <Link
                    key={path.id}
                    href={`/trajectory-detail?id=${encodeURIComponent(path.id)}`}
                    onClick={onClose}
                    className={`group flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 transition-colors hover:bg-white ${colClass(i)}`}
                  >
                    <span className="whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
                      View All Details
                    </span>
                  </Link>
                ),
              )}
            </div>
          </div>
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
        </div>
      </div>
    </div>
  );
}
