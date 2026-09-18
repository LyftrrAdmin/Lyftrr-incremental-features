'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { formatLearningInvestment, formatTimelineLabel, pathSourceBadge } from '@/lib/trajectory-card-display';
import { fetchTrajectorySummary, type TrajectoryPathOption, type TrajectorySummary } from '@/lib/trajectory-paths';

function columnLetter(i: number): string {
  return `Option ${String.fromCharCode(65 + i)}`;
}

const BADGE_TONE_CLASSES = {
  purple: 'bg-dash-tag-purple-bg text-dash-tag-purple-text',
  green: 'border border-brand-green bg-brand-green/10 text-brand-green',
} as const;

function Badge({ tone, children }: { tone: keyof typeof BADGE_TONE_CLASSES; children: string }) {
  return (
    <span
      className={`inline-flex h-[19px] items-center whitespace-nowrap rounded-[8.09px] px-2 font-outfit text-[11px] font-normal leading-[19px] tracking-normal ${BADGE_TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

type TrajectoryCompareOverlayProps = {
  open: boolean;
  onClose: () => void;
  /** Real generated path options — every path is shown as its own column;
   * the grid sizes itself to however many the user actually has. */
  paths: TrajectoryPathOption[];
  /** The path currently being viewed on the page that opened this overlay
   * (e.g. trajectory/detail's `path.id`). Reordered to column 0 so the
   * hardcoded Proceed button (which always acts on column 0) targets the
   * path the user actually came from, regardless of `paths`' own order. */
  currentPathId?: string;
};

export function TrajectoryCompareOverlay({ open, onClose, paths, currentPathId }: TrajectoryCompareOverlayProps) {
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const orderedPaths = currentPathId
    ? [...paths.filter((p) => p.id === currentPathId), ...paths.filter((p) => p.id !== currentPathId)]
    : paths;
  const columns = orderedPaths;
  const columnIds = columns.map((p) => p.id).join('|');

  // Weekly Effort / Success Rate / Learning Investment mirror the real
  // per-path summary already fetched and shown on trajectory/detail and
  // trajectory/matches (fetchTrajectorySummary) — this overlay just
  // never wired it in.
  const [summaries, setSummaries] = useState<Record<string, TrajectorySummary | null>>({});

  useEffect(() => {
    if (!open || columns.length === 0) return;
    const ac = new AbortController();
    void Promise.all(
      columns.map((path) =>
        fetchTrajectorySummary(path.id, ac.signal)
          .then((result) => [path.id, result.summary] as const)
          .catch(() => [path.id, null] as const),
      ),
    ).then((results) => {
      if (ac.signal.aborted) return;
      setSummaries((prev) => {
        const next = { ...prev };
        for (const [id, summary] of results) next[id] = summary;
        return next;
      });
    });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, columnIds]);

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

  const colClass = (i: number) => (i > 0 ? 'border-l border-dash-divider-alt pl-6' : '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-trajectories-title"
      className="fixed inset-0 z-[80] overflow-y-auto"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-black/80 backdrop-blur-[2px]" aria-hidden />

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

          <div className="overflow-x-auto pt-8">
            <div
              className="grid items-start gap-x-6 gap-y-5 font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-heading"
              style={{
                minWidth: `${175 + columns.length * 190}px`,
                gridTemplateColumns: `175px repeat(${columns.length}, minmax(180px, 1fr))`,
              }}
            >
              {/* Header row */}
              <p className="font-outfit text-[16px] font-semibold leading-5 tracking-normal text-auth-text">
                Trajectory Overview
              </p>
              {columns.map((path, i) => (
                <div key={path.id} className={colClass(i)}>
                  <p className="font-outfit text-[16px] font-semibold leading-5 tracking-normal">
                    <span className="text-brand-green">{columnLetter(i)}</span>
                    <span className="text-auth-text"> - {path.pathName}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {i === 0 && currentPathId && <Badge tone="purple">Currently Viewing</Badge>}
                    {path.isBestMatch && <Badge tone="green">Best Match</Badge>}
                    {pathSourceBadge(path) === 'curated' ? (
                      <Badge tone="purple">Curated</Badge>
                    ) : (
                      <Badge tone="green">AI Assisted</Badge>
                    )}
                  </div>
                </div>
              ))}

              <div className="col-span-full h-0 border-t-[0.5px] border-dash-divider-alt" aria-hidden />

              <span>Estimated Salary at Target</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  Rs. {path.salaryLpa} LPA
                </span>
              ))}

              <span>Expected Timeline</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {formatTimelineLabel(path.timelineLabel)}
                </span>
              ))}

              <span>ROI Indicator</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {path.roiIndicator}
                </span>
              ))}

              <span>Skill Gaps</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {path.skillGapCount}
                </span>
              ))}

              <span>Weekly Effort</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {summaries[path.id]?.commitment.weeklyEffortLabel ?? '—'}
                </span>
              ))}

              <span>Success Rate</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {summaries[path.id]?.commitment.successRateLabel ?? '—'}
                </span>
              ))}

              <span>Learning Investment</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {formatLearningInvestment(summaries[path.id]?.commitment.learningInvestmentLabel)}
                </span>
              ))}

              <span>Skills You&apos;ll Build</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {summaries[path.id]?.skillsYouWillBuild.map((s) => s.name).join(', ') || '—'}
                </span>
              ))}

              <span>The Reason This Fits You</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {path.whyThisPath || '—'}
                </span>
              ))}

              <div className="col-span-full h-0 border-t-[0.5px] border-dash-divider-alt" aria-hidden />

              <span>Overall Fit/Match</span>
              {columns.map((path, i) => (
                <span key={path.id} className={colClass(i)}>
                  {typeof path.matchScorePct === 'number' ? `${path.matchScorePct} %` : null}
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
                      {selecting ? 'Starting…' : 'Proceed'}
                    </span>
                  </button>
                ) : (
                  <Link
                    key={path.id}
                    href={`/trajectory/detail?id=${encodeURIComponent(path.id)}`}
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
        </div>
      </div>
    </div>
  );
}
