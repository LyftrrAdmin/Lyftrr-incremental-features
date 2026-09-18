'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { RealityCheckModal } from '@/components/trajectory/RealityCheckModal';
import { TrajectoryGenerationModal } from '@/components/trajectory/TrajectoryGenerationModal';
import { config } from '@/config';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import { authedFetch } from '@/lib/authed-fetch';
import { formatSalaryLpa, formatTimelineLabel, pathSourceBadge } from '@/lib/trajectory-card-display';
import {
  fetchTrajectorySummary,
  type RealityCheckChoice,
  type TrajectoryPathOption,
  type TrajectorySummary,
  useTrajectoryPathGeneration,
} from '@/lib/trajectory-paths';

type SourceBadge = 'curated' | 'ai';

const OPTION_LETTERS = ['Option A', 'Option B', 'Option C', 'Option D', 'Option E', 'Option F'];

const EFFORT_LABEL: Record<TrajectoryPathOption['effortLevel'], string> = {
  low: 'Low',
  medium: 'Moderate',
  high: 'High',
  very_high: 'Very High',
};

function sourceFor(path: TrajectoryPathOption): SourceBadge {
  return pathSourceBadge(path);
}

function SourceBadgePill({ source }: { source: SourceBadge }) {
  if (source === 'curated') {
    return (
      <span className="inline-flex h-[26px] w-[75px] shrink-0 items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg">
        <span className="flex h-[17px] w-[53px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
          Curated
        </span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex h-[26px] w-[89px] shrink-0 items-center justify-center rounded-[8.09px]"
      style={{ background: 'linear-gradient(90deg, #0B9BC1 1.1%, #052E1F 101.2%)' }}
    >
      <span className="flex h-[17px] items-center justify-center whitespace-nowrap text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-white">
        AI Assisted
      </span>
    </span>
  );
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="flex h-5 items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
        {label}
      </p>
      <p className="mt-[3px] flex h-[26px] items-center whitespace-nowrap font-outfit text-[16px] font-light leading-[26.97px] tracking-normal text-auth-text">
        {value}
      </p>
    </div>
  );
}

function TrajectoryCard({ path, index }: { path: TrajectoryPathOption; index: number }) {
  const source = sourceFor(path);
  const optionLabel = OPTION_LETTERS[index] ?? `Option ${index + 1}`;
  const [summary, setSummary] = useState<TrajectorySummary | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchTrajectorySummary(path.id, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) setSummary(result.summary);
      })
      .catch(() => {
        /* honest fallback below already handles a null summary */
      });
    return () => ctrl.abort();
  }, [path.id]);

  return (
    <article
      className={[
        'relative flex h-full w-full min-w-0 animate-fade-up flex-col rounded-[40.46px] bg-dash-card-bg px-[26px] pb-[47px] pt-[34px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]',
        path.isBestMatch ? 'border-[1.5px] border-brand-green' : 'border-[0.67px] border-dash-card-border',
      ].join(' ')}
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-outfit text-[16px] font-light leading-[26.97px] tracking-normal text-brand-green">
          {optionLabel}
        </span>
        {typeof path.matchScorePct === 'number' && (
          <span className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-[8.09px] border-[1.35px] border-dash-match-badge-bg bg-dash-match-badge-bg px-3">
            <span className="text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-match-pct-text">
              {path.matchScorePct}% Profile Fit
            </span>
          </span>
        )}
        {path.isBestMatch && (
          <span className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-[8.09px] border-[1.35px] border-brand-green bg-brand-green/10 px-3">
            <span className="text-center font-outfit text-[14px] font-medium leading-[26.97px] tracking-normal text-brand-green">
              Best Match
            </span>
          </span>
        )}
        <div className="ml-auto shrink-0">
          <SourceBadgePill source={source} />
        </div>
      </div>

      <h2 className="mt-[12px] flex max-w-full items-center font-outfit text-[18px] font-medium leading-[26.97px] tracking-normal text-auth-text">
        {path.pathName}
      </h2>

      <div className="mt-[17px] h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

      <div className="mt-[18px] grid grid-cols-2 gap-y-[18px]">
        <StatCell label="Salary" value={formatSalaryLpa(path.salaryLpa)} />
        <StatCell label="Timeline" value={formatTimelineLabel(path.timelineLabel)} />
        <StatCell label="Difficulty" value={EFFORT_LABEL[path.effortLevel] ?? path.effortLevel} />
        <StatCell label="Skill Gaps" value={String(path.skillGapCount)} />
      </div>

      <div className="mt-[23px] h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

      {path.whyThisPath && (
        // mb-[18px] guarantees a minimum gap before the AI-impact/button block
        // below — that block's own mt-auto only adds space when the card has
        // leftover height to distribute, which can collapse to ~0 and leave
        // this text sitting flush against the box below it otherwise.
        <div className="mt-[18px] mb-[18px]">
          <p className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
            The reason this fits you
          </p>
          <p className="brand-gradient-text mt-[12px] font-outfit text-[13px] font-normal leading-5 tracking-normal">
            {path.whyThisPath}
          </p>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-[31px]">
        {summary && (
          <div
            className="flex min-h-[72px] w-full flex-col justify-start gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent pb-[16.18px] pl-[26.55px] pr-[26.54px] pt-1.5"
            style={{
              backgroundImage:
                'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            <p className="flex h-[33px] items-center whitespace-nowrap text-center font-outfit text-[16px] font-normal capitalize leading-[32.36px] tracking-normal text-auth-text">
              AI Impact: {summary.thingsToKnow.aiImpact.level}
            </p>
            <p className="-mt-3 w-full max-w-full font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
              {summary.thingsToKnow.aiImpact.summary}
            </p>
          </div>
        )}

        <Link
          href={`/trajectory/detail?id=${encodeURIComponent(path.id)}`}
          className="group flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-auth-btn px-5 py-3 transition-colors hover:bg-white"
        >
          <span className="flex h-[13px] w-[110px] items-center justify-center whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
            View All Details
          </span>
        </Link>
      </div>
    </article>
  );
}

const MODEL_LAB_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
] as const;

function TrajectoryMatchesContent({ onRegenerate }: { onRegenerate: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Internal testing only: ?modelLab=1 shows a model picker before
  // generation starts. Without it, every user gets today's exact unchanged
  // behavior (generation starts immediately on page load).
  const modelLabEnabled = searchParams.get('modelLab') === '1';
  const [modelChoice, setModelChoice] = useState('');
  const [modelConfirmed, setModelConfirmed] = useState(!modelLabEnabled);
  const { status, paths, realityCheck, realityCheckAcknowledgedAt, error, isSlow, isStale } =
    useTrajectoryPathGeneration({ model: modelChoice || undefined, ready: modelConfirmed });
  const [dismissedGenerationId, setDismissedGenerationId] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const generationId = paths[0]?.generationId ?? null;
  const showRealityCheck =
    !!realityCheck?.requiresRealityCheck &&
    !realityCheckAcknowledgedAt &&
    dismissedGenerationId !== generationId;

  async function handleResolveRealityCheck(choice: RealityCheckChoice) {
    if (!generationId || resolving) return;
    setResolving(true);
    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/reality-check/resolve`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ generationId, choice }),
      });
      const data = (await res.json().catch(() => null)) as { regenerating?: boolean } | null;
      setDismissedGenerationId(generationId);
      if (data?.regenerating) {
        onRegenerate();
      }
    } catch {
      // Best-effort — leave the modal open so the user can retry.
    } finally {
      setResolving(false);
    }
  }

  function handleCancelRealityCheck() {
    // Client-only dismissal — no persistence, so it reappears on next load/SSE event.
    setDismissedGenerationId(generationId);
  }

  // Block back-navigation while generation is in flight (QA TC_035) — a real
  // job is running server-side regardless of whether the user stays on this
  // page, so leaving via browser back mid-generation orphans that state.
  useEffect(() => {
    if (status !== 'loading') return;
    window.history.pushState(null, '', window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, '', window.location.href);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [status]);

  // DRIFT-072 (D130): a Riser who already selected a path and built a roadmap
  // must never see this page replay the original picker/Reality Check — send
  // them back to their actual trajectory instead.
  useEffect(() => {
    if (status === 'already_committed') router.replace(RISE_HOME_URL);
  }, [status, router]);

  return (
    <main className="pb-16 pt-10">
      {modelLabEnabled && !modelConfirmed && (
        <div className="mx-auto flex max-w-md flex-col gap-4 rounded-[10px] border border-white/10 bg-black/20 p-6">
          <div>
            <p className="font-outfit text-base font-medium text-white">Model Lab (internal)</p>
            <p className="mt-1 text-sm text-dash-text-faint">
              Pick a model to generate this trajectory with, then continue.
            </p>
          </div>
          <select
            className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
            value={modelChoice}
            onChange={e => setModelChoice(e.target.value)}
          >
            {MODEL_LAB_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setModelConfirmed(true)}
            className="rounded-[10px] bg-auth-btn px-6 py-2.5 font-outfit text-sm font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
          >
            Generate
          </button>
        </div>
      )}

      {(status === 'loading' || status === 'already_committed') && modelConfirmed && (
        <TrajectoryGenerationModal slow={isSlow} stale={isStale} />
      )}

      {status === 'error' && (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <p className="text-sm text-dash-text-faint">
            {error ?? 'Could not load your trajectory matches.'}
          </p>
          <button
            type="button"
            onClick={onRegenerate}
            className="rounded-[10px] bg-auth-btn px-6 py-2.5 font-outfit text-sm font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
          >
            Try Again
          </button>
        </div>
      )}

      {status === 'ready' && (
        <>
          {showRealityCheck && realityCheck && (
            <RealityCheckModal
              realityCheck={realityCheck}
              resolving={resolving}
              onResolve={handleResolveRealityCheck}
              onCancel={handleCancelRealityCheck}
              onEditAspirations={() => router.push('/settings/profile/edit')}
            />
          )}
          {/* xl:grid-cols-3 always reserves 3 equal-width tracks — with fewer
              than 3 paths (routine: AI often returns just 1-2 matches) the
              unused tracks still take up their share of the row, leaving the
              filled card(s) left-anchored against a wide empty gap. Capping
              the grid's own max-width to roughly N columns' worth (and
              centering it) keeps each card the same width it'd have in a
              full 3-across row, instead of stretching or leaving dead space. */}
          <div
            className={[
              'mx-auto grid grid-cols-1 gap-5',
              paths.length >= 2 ? 'md:grid-cols-2' : '',
              paths.length >= 3 ? 'xl:grid-cols-3' : '',
              paths.length === 1 ? 'max-w-[520px]' : paths.length === 2 ? 'max-w-[1040px]' : '',
            ].join(' ')}
          >
            {paths.map((path, index) => (
              <TrajectoryCard key={path.id} path={path} index={index} />
            ))}
          </div>

          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => router.push('/trajectory/refine')}
              className="font-outfit text-sm text-dash-text-faint transition-colors hover:text-brand-cyan"
            >
              Not what you expected? Refine your trajectory
            </button>
          </div>
        </>
      )}
    </main>
  );
}

export default function YourTrajectoryMatchesPage() {
  const [generationKey, setGenerationKey] = useState(0);

  return (
    <div className="relative min-h-[993px] bg-dash-header-bg">
      {/* Ambient shades — Figma */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-65px] top-[726px] h-[553px] w-[553px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up pt-[53px]">
          <h1 className="flex h-7 max-w-full items-center overflow-visible font-outfit text-[30px] font-semibold leading-[60px] tracking-normal text-white">
            Your Trajectory Matches
          </h1>
          <p className="mt-3 flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
            Based on your profile, skills and goals
          </p>
        </header>

        {/* Keying on generationKey forces a full remount of the hook-driven
            subtree — a fresh useTrajectoryPathGeneration() run — when
            "Nearer Goal, Faster" triggers a real regeneration server-side.
            Suspense is required here: TrajectoryMatchesContent reads
            useSearchParams() (for ?modelLab=1), and Next.js's app-router
            build fails prerendering ("missing-suspense-with-csr-bailout")
            for any page that calls useSearchParams() outside a Suspense
            boundary. */}
        <Suspense fallback={null}>
          <TrajectoryMatchesContent
            key={generationKey}
            onRegenerate={() => setGenerationKey((k) => k + 1)}
          />
        </Suspense>
      </div>
    </div>
  );
}
