'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { formatInrLakhs } from '@/lib/dashboard';
import {
  fetchRoadmap,
  formatRoadmapDate,
  type RoadmapData,
  type RoadmapMilestone,
  type RoadmapStage,
} from '@/lib/roadmap';

function formatCompletedDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function milestoneStatusLabel(status: RoadmapMilestone['status']): string {
  if (status === 'done') return 'Complete';
  if (status === 'in_progress') return 'In Progress';
  return 'Not Started';
}

function milestoneBadgeVariant(
  status: RoadmapMilestone['status'],
): 'cyan' | 'grey' | 'green' {
  if (status === 'done') return 'green';
  if (status === 'in_progress') return 'cyan';
  return 'grey';
}

function StatCard({
  value,
  label,
  valueClassName = 'text-text-primary',
}: {
  value: string;
  label: string;
  valueClassName?: string;
}) {
  return (
    <div className="px-4 py-2.5 text-center">
      <p className={`text-lg font-bold ${valueClassName}`}>{value}</p>
      <p className="mt-0.5 text-xs text-text-muted">{label}</p>
    </div>
  );
}

function StageConnector({ variant }: { variant: 'complete' | 'active' | 'upcoming' }) {
  const lineClass =
    variant === 'complete'
      ? 'bg-accent-green'
      : variant === 'active'
        ? 'bg-accent-cyan'
        : 'bg-divider';

  return <div className={`mx-3 mt-4 h-0.5 w-20 shrink-0 ${lineClass}`} />;
}

function StageProgressBar({ stages }: { stages: RoadmapStage[] }) {
  const connectorVariants = stages.slice(0, -1).map((stage) => {
    if (stage.status === 'completed') return 'complete' as const;
    if (stage.status === 'active') return 'active' as const;
    return 'upcoming' as const;
  });

  return (
    <div className="flex items-start pl-8">
      {stages.map((stage, index) => {
        const isLast = index === stages.length - 1;
        const uiStatus =
          stage.status === 'completed'
            ? 'complete'
            : stage.status === 'active'
              ? 'active'
              : 'upcoming';
        const subtitleClass =
          uiStatus === 'complete'
            ? 'text-accent-green'
            : uiStatus === 'active'
              ? 'text-accent-cyan'
              : 'text-text-muted';

        return (
          <div key={stage.id} className="flex items-start">
            <div className="flex w-[80px] flex-col items-center gap-1">
              <div
                className={[
                  'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold',
                  uiStatus === 'complete'
                    ? 'bg-accent-green text-white'
                    : uiStatus === 'active'
                      ? 'bg-accent-cyan text-base'
                      : 'bg-divider text-text-muted',
                ].join(' ')}
              >
                {uiStatus === 'complete' ? '✓' : stage.number}
              </div>
              <div className="text-center">
                <p className="text-xs text-text-muted">Stage {stage.number}</p>
                <p className={`text-[10px] font-medium ${subtitleClass}`}>{stage.name}</p>
              </div>
            </div>
            {!isLast && <StageConnector variant={connectorVariants[index] ?? 'upcoming'} />}
          </div>
        );
      })}
    </div>
  );
}

function StageChevron({ open }: { open: boolean }) {
  return (
    <span
      className={`shrink-0 text-text-muted transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
      aria-hidden
    >
      ›
    </span>
  );
}

function UpgradePrompt({ message }: { message: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-text-secondary">{message}</p>
      <Link href="/settings" className="inline-block text-xs font-medium text-accent-cyan hover:underline">
        Upgrade to Rise →
      </Link>
    </div>
  );
}

function MilestoneCard({ milestone }: { milestone: RoadmapMilestone }) {
  const variant = milestoneBadgeVariant(milestone.status);
  const footer =
    milestone.status === 'done' && milestone.completedAt
      ? `Completed ${formatCompletedDate(milestone.completedAt)}`
      : milestone.completionPercent > 0
        ? `${milestone.completionPercent}% complete`
        : 'No sessions linked';

  return (
    <article className="flex flex-col rounded-card border border-white/[0.06] bg-surface-2 p-3">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-text-primary">{milestone.name}</h4>
        {variant === 'grey' ? (
          <span className="inline-flex shrink-0 items-center rounded-md bg-divider px-2 py-0.5 text-xs font-medium text-text-secondary">
            {milestoneStatusLabel(milestone.status)}
          </span>
        ) : (
          <Badge variant={variant} className="shrink-0">
            {milestoneStatusLabel(milestone.status)}
          </Badge>
        )}
      </div>
      <p className="mb-2 flex-1 text-xs leading-snug text-text-secondary">
        {milestone.completionCriteria || '—'}
      </p>
      <p className="text-xs font-semibold text-accent-gold">
        Career Value: {formatInrLakhs(milestone.careerValueInr)}
        {milestone.status === 'done' && (
          <span className="ml-1 text-accent-gold" aria-hidden>
            ✓
          </span>
        )}
      </p>
      <p
        className={`mt-1 text-xs ${
          milestone.status === 'done' ? 'text-accent-green' : 'text-text-muted'
        }`}
      >
        {footer}
      </p>
    </article>
  );
}

function StageSection({
  stage,
  isGated,
  open,
  onToggle,
}: {
  stage: RoadmapStage;
  isGated: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const isActive = stage.status === 'active';
  const borderClass = open && isActive ? 'border-accent-cyan' : 'border-white/[0.06]';

  return (
    <section className={`overflow-hidden rounded-card border bg-surface transition-colors ${borderClass}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-elevated"
      >
        <div>
          <h2 className="text-sm font-semibold text-text-primary">
            Stage {stage.number}: {stage.name}
          </h2>
          {open ? (
            <p className="mt-1 text-xs text-text-secondary">
              {stage.stageCompletionPct}% of stage milestones complete
            </p>
          ) : (
            <p className="mt-0 text-xs text-text-muted">{stage.timelineLabel}</p>
          )}
        </div>
        <div className="flex shrink-0 items-start gap-3">
          {open && stage.timelineLabel && (
            <div className="text-right">
              <p className="text-xs text-text-muted">{stage.timelineLabel}</p>
              <p className="mt-0.5 text-sm font-semibold text-accent-gold">
                {stage.stageCompletionPct}% done
              </p>
            </div>
          )}
          <StageChevron open={open} />
        </div>
      </button>

      {open && (
        <div className="-mt-1 px-5 pb-4 pt-0">
          {isGated ? (
            <UpgradePrompt message="Detailed milestones and skill gaps unlock on the Rise plan." />
          ) : (
            <>
              {stage.milestones.length > 0 ? (
                <>
                  <h3 className="mb-2 text-sm font-semibold text-text-primary">Milestones</h3>
                  <div className="mb-3 grid grid-cols-2 gap-2.5">
                    {stage.milestones.map((milestone) => (
                      <MilestoneCard key={milestone.id} milestone={milestone} />
                    ))}
                  </div>
                </>
              ) : (
                <p className="mb-3 text-xs text-text-secondary">
                  Milestones for this stage will appear as your trajectory is built out.
                </p>
              )}

              {(stage.skillGaps.have.length > 0 || stage.skillGaps.need.length > 0) && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-text-primary">Skill Gaps</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {stage.skillGaps.have.map((skill) => (
                      <Badge
                        key={skill.name}
                        variant="green"
                        className="gap-1 border border-accent-green !px-3 !py-1.5"
                      >
                        <span aria-hidden>✓</span>
                        {skill.name}
                      </Badge>
                    ))}
                    {stage.skillGaps.need.map((skill) => (
                      <Badge
                        key={skill.name}
                        variant="cyan"
                        className="gap-1 border border-accent-cyan !px-3 !py-1.5"
                      >
                        <span aria-hidden>★</span>
                        {skill.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function DashboardRisePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [data, setData] = useState<RoadmapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [stageOpen, setStageOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const roadmap = await fetchRoadmap(ac.signal);
        if (ac.signal.aborted) return;
        setData(roadmap);
        const active = roadmap.stages.find((s) => s.status === 'active');
        const initialOpen: Record<string, boolean> = {};
        for (const stage of roadmap.stages) {
          initialOpen[stage.id] = active ? stage.id === active.id : stage.number === 1;
        }
        setStageOpen(initialOpen);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        if (err instanceof Error && err.message === 'no_trajectory') {
          setError('no_trajectory');
        } else if (err instanceof Error && err.message === 'riser_only') {
          setError('This page is for Risers. Visit your Lifter home instead.');
        } else {
          setError('Could not load your trajectory.');
        }
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const summary = data?.summary;

  const stats = useMemo(() => {
    if (!summary) return null;
    return {
      totalValue: formatInrLakhs(summary.totalValueUnlockedInr),
      milestonesComplete: `${summary.milestonesComplete}/${summary.milestonesTotal}`,
      currentStage: `Stage ${summary.currentStageNumber}`,
      progress: `${summary.progressPct}%`,
    };
  }, [summary]);

  if (!isLoaded || (isSignedIn && loading && !data)) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to view your Rise trajectory.</p>
      </div>
    );
  }

  if (error === 'no_trajectory') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-text-secondary">No trajectory yet.</p>
        <Link href="/trajectory/options" className="text-sm font-medium text-accent-cyan hover:underline">
          Generate your trajectory →
        </Link>
      </div>
    );
  }

  if (error || !data || !stats) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">{error ?? 'Could not load your trajectory.'}</p>
      </div>
    );
  }

  return (
    <div className="relative px-8 py-7">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">{data.pathName}</h1>
          <p className="mt-1 text-xs text-text-secondary">
            AI-generated trajectory · Selected {formatRoadmapDate(data.generatedAt)}
          </p>
        </div>
        <Link
          href="/roi"
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-white/5"
        >
          View ROI
          <span aria-hidden>→</span>
        </Link>
      </header>

      <div className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-surface">
        <div className="grid grid-cols-4">
          <StatCard value={stats.totalValue} label="Total Value Unlocked" valueClassName="text-accent-gold" />
          <StatCard
            value={stats.milestonesComplete}
            label="Milestones Complete"
            valueClassName="text-accent-cyan"
          />
          <StatCard value={stats.currentStage} label="Current Stage" valueClassName="text-accent-cyan" />
          <StatCard value={stats.progress} label="Overall Progress" valueClassName="text-accent-purple" />
        </div>
      </div>

      {data.stages.length > 0 && (
        <div className="-mt-2 mb-6 rounded-card border border-white/[0.06] bg-surface px-5 pb-2.5 pt-2">
          <StageProgressBar stages={data.stages} />
        </div>
      )}

      <div className="-mt-2 space-y-2">
        {data.stages.map((stage) => (
          <StageSection
            key={stage.id}
            stage={stage}
            isGated={data.isGated}
            open={stageOpen[stage.id] ?? false}
            onToggle={() =>
              setStageOpen((prev) => ({ ...prev, [stage.id]: !prev[stage.id] }))
            }
          />
        ))}
      </div>
    </div>
  );
}
