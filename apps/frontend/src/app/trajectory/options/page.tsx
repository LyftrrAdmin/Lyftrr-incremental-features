'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

const STORAGE_KEY = 'lyftrr_trajectory_paths';

type Accent = 'cyan' | 'purple' | 'orange' | 'blue';

interface PathOption {
  id: string;
  pathName: string;
  matchScorePct: number;
  isBestMatch: boolean;
  roiIndicator: string;
  salaryLpa: string;
  timelineLabel: string;
  skillGapCount: number;
  effortLevel: string;
  whyThisPath: string;
}

const ACCENTS: Accent[] = ['cyan', 'purple', 'orange', 'blue'];

/** Demo paths for UI preview — use /trajectory/options?preview=1 */
const DEMO_PATHS: PathOption[] = [
  {
    id: 'demo-engineering-manager',
    pathName: 'Engineering Manager (Product)',
    matchScorePct: 94,
    isBestMatch: true,
    roiIndicator: '3.2x',
    salaryLpa: '35-50',
    timelineLabel: '2-3 years',
    skillGapCount: 4,
    effortLevel: 'medium',
    whyThisPath: 'Strong alignment with your leadership trajectory and product engineering background.',
  },
  {
    id: 'demo-staff-engineer',
    pathName: 'Staff Engineer (IC Track)',
    matchScorePct: 87,
    isBestMatch: false,
    roiIndicator: '2.8x',
    salaryLpa: '40-60',
    timelineLabel: '2-4 years',
    skillGapCount: 6,
    effortLevel: 'high',
    whyThisPath: 'Deep technical path with high compensation upside on the IC ladder.',
  },
  {
    id: 'demo-tpm',
    pathName: 'Technical Program Manager',
    matchScorePct: 82,
    isBestMatch: false,
    roiIndicator: '2.5x',
    salaryLpa: '30-45',
    timelineLabel: '1-2 years',
    skillGapCount: 2,
    effortLevel: 'low',
    whyThisPath: 'Faster transition with fewer skill gaps based on your coordination experience.',
  },
  {
    id: 'demo-founding-engineer',
    pathName: 'Founding Engineer (Startup)',
    matchScorePct: 78,
    isBestMatch: false,
    roiIndicator: '4.0x',
    salaryLpa: '25-80',
    timelineLabel: '3-5 years',
    skillGapCount: 8,
    effortLevel: 'very_high',
    whyThisPath: 'Highest upside potential with broader scope and equity participation.',
  },
];

const EFFORT_LABEL: Record<string, string> = {
  low: 'Low effort',
  medium: 'Medium effort',
  high: 'High effort',
  very_high: 'Very high effort',
};

/** Bar fill % — fewer skill gaps = higher fill (2 → high, 8 → low). */
const SKILL_GAP_BAR_MIN = 2;
const SKILL_GAP_BAR_MAX = 8;
const SKILL_GAP_BAR_PCT_HIGH = 88;
const SKILL_GAP_BAR_PCT_LOW = 28;

function skillGapBarPct(count: number): number {
  const clamped = Math.min(Math.max(count, SKILL_GAP_BAR_MIN), SKILL_GAP_BAR_MAX);
  const range = SKILL_GAP_BAR_MAX - SKILL_GAP_BAR_MIN;
  const ratio = range === 0 ? 0 : (clamped - SKILL_GAP_BAR_MIN) / range;
  return Math.round(SKILL_GAP_BAR_PCT_HIGH - ratio * (SKILL_GAP_BAR_PCT_HIGH - SKILL_GAP_BAR_PCT_LOW));
}

function accentTextClass(accent: Accent): string {
  switch (accent) {
    case 'cyan':
      return 'text-accent-cyan';
    case 'purple':
      return 'text-accent-purple';
    case 'orange':
      return 'text-orange-400';
    case 'blue':
      return 'text-blue-400';
    default:
      return 'text-accent-cyan';
  }
}

function skillGapCountColor(count: number): string {
  if (count === 6) return 'text-[#F59E0B]';
  if (count === 8) return 'text-[#EF4444]';
  if (count <= 2) return 'text-accent-green';
  return 'text-[#EF4444]';
}

function skillGapCountWidth(count: number): string {
  return count >= 8 ? 'w-[16px]' : 'w-[8px]';
}

function accentBarClass(accent: Accent): string {
  switch (accent) {
    case 'cyan':
      return 'bg-[#4ECDC4]';
    case 'purple':
      return 'bg-accent-purple';
    case 'orange':
      return 'bg-orange-400';
    case 'blue':
      return 'bg-blue-400';
    default:
      return 'bg-accent-cyan';
  }
}

function TrajectoryCard({
  path,
  accent,
  selecting,
  onSelect,
}: {
  path: PathOption;
  accent: Accent;
  selecting: boolean;
  onSelect: () => void;
}) {
  const isBest = path.isBestMatch;
  const surfaceClass = isBest
    ? 'border-2 border-solid border-[#4ECDC4] bg-[#2D2D30]'
    : 'border border-solid border-white/15 bg-[#2D2D30]';
  const effortLabel = EFFORT_LABEL[path.effortLevel] ?? path.effortLevel;
  const skillGapFillPct = skillGapBarPct(path.skillGapCount);

  return (
    <article
      className={`relative box-border flex h-[220px] w-full max-w-[640px] flex-col overflow-hidden rounded-[16px] bg-[#2D2D30] p-4 pl-6 opacity-100 sm:w-[640px] ${surfaceClass}`}
    >
      {isBest ? (
        <span className="absolute top-[12px] right-8 z-10 box-border flex h-[20px] w-[96px] items-center justify-center rounded-[6px] bg-[#4ECDC4] opacity-100 sm:left-[520px] sm:right-auto">
          <span className="-ml-2 box-border flex h-[12px] w-[56px] items-center justify-start overflow-hidden text-ellipsis whitespace-nowrap font-[family-name:var(--font-body)] text-[10px] font-bold leading-[100%] tracking-normal text-[#1C1C1E] opacity-100">
            Best Match
          </span>
        </span>
      ) : null}

      <div className="flex items-start justify-between gap-3 pr-24">
        <p
          className={`box-border flex h-[44px] w-[80px] shrink-0 items-center font-[family-name:var(--font-body)] text-[36px] font-bold leading-[100%] tracking-normal tabular-nums opacity-100 ${
            accent === 'cyan' ? 'text-[#4ECDC4]' : accentTextClass(accent)
          }`}
        >
          {path.matchScorePct}%
        </p>
      </div>

      <h2 className="mb-[11px] box-border flex h-[19px] w-[243px] max-w-full shrink-0 items-center overflow-hidden text-ellipsis whitespace-nowrap font-[family-name:var(--font-body)] text-[16px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF] opacity-100">
        {path.pathName}
      </h2>

      <dl className="mb-[15px] flex flex-wrap gap-x-10 gap-y-1">
        <div className="flex items-baseline gap-1.5">
          <dt className="sr-only">ROI</dt>
          <dd className="flex items-baseline gap-1.5 font-[family-name:var(--font-body)] text-[12px] leading-[100%] tracking-normal">
            <span className="box-border flex h-[15px] w-[24px] shrink-0 items-center font-[family-name:var(--font-body)] text-[12px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
              ROI:
            </span>
            <span
              className={`box-border flex h-[15px] w-[26px] shrink-0 items-center font-[family-name:var(--font-body)] text-[12px] font-bold leading-[100%] tracking-normal opacity-100 ${
                accent === 'cyan' ? 'text-[#4ECDC4]' : accentTextClass(accent)
              }`}
            >
              {path.roiIndicator}
            </span>
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="sr-only">Salary</dt>
          <dd className="ml-1 box-border flex h-[15px] min-w-[78px] shrink-0 items-center overflow-hidden text-ellipsis whitespace-nowrap pl-0.5 font-[family-name:var(--font-body)] text-[12px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
            Rs {path.salaryLpa} LPA
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="sr-only">Timeline</dt>
          <dd className="ml-1 box-border flex h-[15px] shrink-0 items-center pl-0.5 font-[family-name:var(--font-body)] text-[12px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
            {path.timelineLabel}
          </dd>
        </div>
      </dl>

      <div className="mb-6 min-h-0 flex-1">
        <div className="mb-2 flex w-full min-h-[15px] items-start">
          <span className="flex shrink-0 items-baseline gap-[18px] font-[family-name:var(--font-body)] text-[12px] leading-[100%] tracking-normal">
            <span className="box-border flex h-[15px] w-[58px] shrink-0 items-center font-[family-name:var(--font-body)] text-[12px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
              Skill gaps:
            </span>
            <span
              className={`box-border flex h-[15px] ${skillGapCountWidth(path.skillGapCount)} shrink-0 items-center justify-center font-[family-name:var(--font-body)] text-[12px] font-bold leading-[100%] tracking-normal tabular-nums opacity-100 ${skillGapCountColor(path.skillGapCount)}`}
            >
              {path.skillGapCount}
            </span>
          </span>
          <div
            className="ml-[11px] mt-1 box-border h-[4px] w-[360px] shrink-0 overflow-hidden rounded-[2px] bg-[#3A3A3D] opacity-100"
            role="presentation"
          >
            <div
              className={`h-[4px] rounded-[2px] transition-[width] ${accentBarClass(accent)}`}
              style={{ width: `${skillGapFillPct}%` }}
              role="progressbar"
              aria-valuenow={skillGapFillPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Skill gap readiness for ${path.pathName}`}
            />
          </div>
          <span className="-mt-[2px] ml-auto mr-6 box-border flex h-[13px] w-[74px] shrink-0 items-center justify-start overflow-hidden text-ellipsis whitespace-nowrap font-[family-name:var(--font-body)] text-[11px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
            {effortLabel}
          </span>
        </div>
      </div>

      <button
        type="button"
        disabled={selecting}
        onClick={onSelect}
        className={
          isBest
            ? 'mt-auto box-border flex h-[36px] w-[140px] shrink-0 items-center justify-center self-start rounded-[8px] bg-[#4ECDC4] px-2 opacity-100 transition hover:opacity-90 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ECDC4]/60 mb-[18px]'
            : 'mt-auto box-border flex h-[36px] w-[140px] shrink-0 items-center justify-center self-start rounded-[8px] border border-solid border-[#3A3A3D] bg-[#1C1C1E] px-2 opacity-100 transition hover:bg-[#252528] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 mb-[18px]'
        }
      >
        <span
          className={`box-border flex h-[16px] w-[102px] items-center justify-center font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal opacity-100 ${
            isBest ? 'text-[#1C1C1E]' : 'text-[#FFFFFF]'
          }`}
        >
          {selecting ? 'Selecting…' : 'Select This Path'}
        </span>
      </button>
    </article>
  );
}

export default function TrajectoryOptionsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isPreview = searchParams.get('preview') === '1';
  const { userId, getToken } = useAuth();
  const [paths, setPaths] = useState<PathOption[]>([]);
  const [usingDemoData, setUsingDemoData] = useState(false);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isPreview) {
      setPaths(DEMO_PATHS);
      setUsingDemoData(true);
      setReady(true);
      return;
    }

    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setPaths(DEMO_PATHS);
        setUsingDemoData(true);
        return;
      }
      const parsed = JSON.parse(raw) as PathOption[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setPaths(DEMO_PATHS);
        setUsingDemoData(true);
        return;
      }
      setPaths(parsed);
      setUsingDemoData(false);
    } catch {
      setPaths(DEMO_PATHS);
      setUsingDemoData(true);
    } finally {
      setReady(true);
    }
  }, [isPreview]);

  async function handleSelectPath(pathId: string) {
    if (usingDemoData) return;
    if (!userId || selectedId) return;
    setSelectedId(pathId);
    setError(null);

    try {
      const token = await getToken();
      const res = await fetch(
        `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(pathId)}/select`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? 'Path selection failed');
      }
      router.push('/trajectory/generating?selecting=1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select path');
      setSelectedId(null);
    }
  }

  if (!ready || paths.length === 0) {
    return (
      <div className="min-h-screen bg-base flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading trajectory options…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base px-4 pb-10 pt-[80px] font-[family-name:var(--font-body)] sm:px-6 md:px-[70px]">
      <div className="mx-auto w-full max-w-[1440px]">
        <header className="relative mb-3 text-center">
          <h1 className="mx-auto box-border flex h-[31px] w-full max-w-[1440px] items-center justify-center text-center font-[family-name:var(--font-body)] text-[26px] font-bold leading-[100%] tracking-normal text-[#FFFFFF] opacity-100">
            Your Career Trajectories
          </h1>
          <p className="mx-auto mt-[5px] min-h-[17px] w-full max-w-[1440px] text-center font-[family-name:var(--font-body)] text-[14px] font-normal leading-[100%] tracking-normal text-[#AAAAAA]">
            We generated {paths.length} personalized path{paths.length === 1 ? '' : 's'} based on your profile. Select one to explore.
          </p>
        </header>

        {error && (
          <div className="mx-auto mb-6 max-w-lg rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3">
            <p className="text-center text-sm text-red-400">{error}</p>
          </div>
        )}

        <div className="mx-auto mt-[15px] grid w-full max-w-[1310px] grid-cols-1 justify-items-stretch gap-5 md:grid-cols-2">
          {paths.map((path, index) => (
            <TrajectoryCard
              key={path.id}
              path={path}
              accent={ACCENTS[index % ACCENTS.length]}
              selecting={selectedId === path.id}
              onSelect={() => void handleSelectPath(path.id)}
            />
          ))}
        </div>

        <p className="mx-auto mt-[51px] box-border flex h-[16px] w-full max-w-[1440px] items-center justify-center text-center font-[family-name:var(--font-body)] text-[13px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
          Not what you expected? Tell us what you&apos;re looking for
        </p>
      </div>
    </div>
  );
}
