'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { formatInrLakhs } from '@/lib/dashboard';
import { formatInr } from '@/lib/roi';
import {
  fetchRoadmap,
  formatRoadmapDate,
  patchMilestoneStatus,
  patchSkillStatus,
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

function StageStatusBadge({ status }: { status: RoadmapStage['status'] }) {
  if (status === 'completed') {
    return (
      <Badge variant="green" className="shrink-0">
        <span aria-hidden>✓</span>
        <span className="ml-1">Completed</span>
      </Badge>
    );
  }
  if (status === 'active') {
    return (
      <Badge variant="cyan" className="shrink-0">
        <span aria-hidden>●</span>
        <span className="ml-1">In Progress</span>
      </Badge>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-md bg-divider px-2 py-0.5 text-xs font-medium text-text-secondary">
      <span aria-hidden>○</span>
      <span className="ml-1">Upcoming</span>
    </span>
  );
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

function StageProgressBar({
  stages,
  openStageId,
  onSelect,
}: {
  stages: RoadmapStage[];
  openStageId: string | null;
  onSelect: (stageId: string) => void;
}) {
  const connectorVariants = stages.slice(0, -1).map((stage) => {
    if (stage.status === 'completed') return 'complete' as const;
    if (stage.status === 'active') return 'active' as const;
    return 'upcoming' as const;
  });

  return (
    <div className="flex items-start pl-8">
      {stages.map((stage, index) => {
        const isLast = index === stages.length - 1;
        const isOpen = openStageId === stage.id;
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
            <button
              type="button"
              onClick={() => onSelect(stage.id)}
              aria-label={`View Stage ${stage.number}: ${stage.name}`}
              aria-pressed={isOpen}
              className="flex w-[80px] flex-col items-center gap-1 rounded-lg transition-colors hover:bg-elevated"
            >
              <div
                className={[
                  'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-shadow',
                  uiStatus === 'complete'
                    ? 'bg-accent-green text-white'
                    : uiStatus === 'active'
                      ? 'bg-accent-cyan text-base'
                      : 'bg-divider text-text-muted',
                  isOpen ? 'ring-2 ring-accent-cyan ring-offset-2 ring-offset-surface' : '',
                ].join(' ')}
              >
                {uiStatus === 'complete' ? '✓' : stage.number}
              </div>
              <div className="text-center">
                <p className="text-xs text-text-muted">Stage {stage.number}</p>
                <p className={`text-[10px] font-medium ${subtitleClass}`}>{stage.name}</p>
              </div>
            </button>
            {!isLast && <StageConnector variant={connectorVariants[index] ?? 'upcoming'} />}
          </div>
        );
      })}
    </div>
  );
}

interface CelebrationData {
  name: string;
  description: string;
  valueInr: number;
  totalRoiInr: number;
  stageNumber: number;
  stageName: string;
  progressPct: number;
  remainingInStage: number;
}

function MilestoneCelebration({ data, onClose }: { data: CelebrationData; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shareOnLinkedIn = () => {
    const text = `I just completed "${data.name}" on Lyftrr and unlocked ${formatInr(
      data.valueInr,
    )} in career value. We Lift. You Rise. 🚀\n\nhttps://lyftrr.ai`;
    window.open(
      `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const confettiColors = ['bg-accent-gold', 'bg-accent-cyan', 'bg-accent-purple', 'bg-accent-green'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Milestone complete"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <style>{`
        @keyframes lyftrr-pop { from { transform: scale(.92); opacity: 0 } to { transform: scale(1); opacity: 1 } }
        @keyframes lyftrr-confetti { 0% { transform: translateY(-12px) rotate(0); opacity: 1 } 100% { transform: translateY(88px) rotate(540deg); opacity: 0 } }
        @media (prefers-reduced-motion: reduce) {
          .lyftrr-pop { animation: none !important }
          .lyftrr-confetti-piece { animation: none !important; opacity: 0 }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className="lyftrr-pop relative w-full max-w-md overflow-hidden rounded-card border border-accent-gold/60 bg-surface shadow-[0_0_40px_rgba(212,175,55,0.25)]"
        style={{ animation: 'lyftrr-pop 240ms ease-out' }}
      >
        {/* Confetti header */}
        <div className="relative h-20 overflow-hidden bg-gradient-to-r from-accent-cyan/25 via-accent-purple/25 to-accent-gold/25">
          {Array.from({ length: 16 }).map((_, i) => (
            <span
              key={i}
              className={`lyftrr-confetti-piece absolute top-0 h-2 w-2 rounded-[1px] ${confettiColors[i % confettiColors.length]}`}
              style={{
                left: `${(i * 6.5 + 4) % 96}%`,
                animation: `lyftrr-confetti ${1.1 + (i % 5) * 0.18}s ${(i % 7) * 0.09}s ease-in forwards`,
              }}
            />
          ))}
        </div>

        <div className="px-6 pb-6 pt-4 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-cyan">
            Milestone Complete!
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold text-text-primary">{data.name}</h2>
          {data.description && (
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-text-secondary">
              {data.description}
            </p>
          )}

          {/* Career value */}
          <div className="mt-5 rounded-card border border-accent-gold/40 bg-accent-gold/5 px-5 py-4">
            <p className="text-xs text-text-muted">Career Value Unlocked</p>
            <p className="mt-1 font-display text-3xl font-bold text-accent-gold">
              {formatInr(data.valueInr)}
            </p>
            <p className="mt-1 text-xs text-text-muted">Total ROI: {formatInr(data.totalRoiInr)}</p>
          </div>

          {/* Stage progress */}
          <div className="mt-5 text-left">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs">
              <span className="text-text-muted">Stage Progress</span>
              <span className="font-semibold text-accent-purple">
                Stage {data.stageNumber}: {data.stageName} → {data.progressPct}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-divider">
              <div
                className="h-full rounded-full bg-accent-purple transition-all"
                style={{ width: `${data.progressPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-center text-xs text-text-muted">
              {data.remainingInStage > 0
                ? `${data.remainingInStage} more milestone${data.remainingInStage === 1 ? '' : 's'} to finish Stage ${data.stageNumber}`
                : `Stage ${data.stageNumber} complete!`}
            </p>
          </div>

          {/* Actions */}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={shareOnLinkedIn}
              style={{ backgroundColor: '#0A66C2' }}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Share on LinkedIn
            </button>
            <button
              type="button"
              disabled
              title="Community sharing is coming soon"
              className="rounded-lg bg-accent-cyan px-4 py-2 text-sm font-semibold text-base opacity-60 disabled:cursor-not-allowed"
            >
              Share in Community
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="mt-3 rounded-lg border border-divider px-6 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-elevated hover:text-text-primary"
          >
            Continue
          </button>
        </div>
      </div>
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

function MilestoneCard({
  milestone,
  busy,
  onToggle,
}: {
  milestone: RoadmapMilestone;
  busy: boolean;
  onToggle: () => void;
}) {
  const variant = milestoneBadgeVariant(milestone.status);
  const done = milestone.status === 'done';
  const footer =
    done && milestone.completedAt
      ? `Completed ${formatCompletedDate(milestone.completedAt)}`
      : milestone.completionPercent > 0
        ? `${milestone.completionPercent}% complete`
        : 'No sessions linked';

  function shareOnLinkedIn() {
    const text = `I just completed "${milestone.name}" on Lyftrr and unlocked ${formatInr(milestone.careerValueInr)} in career value. We Lift. You Rise. 🚀\n\nhttps://lyftrr.ai`;
    window.open(
      `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    );
  }

  return (
    <article className="flex flex-col rounded-card border border-white/[0.06] bg-surface-2 p-3">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <button
            type="button"
            onClick={onToggle}
            disabled={busy}
            aria-pressed={done}
            aria-label={done ? 'Mark milestone not done' : 'Mark milestone done'}
            title={done ? 'Mark as not done' : 'Mark as done'}
            className={[
              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] transition-colors disabled:opacity-50',
              done
                ? 'border-accent-green bg-accent-green text-base'
                : 'border-text-muted text-transparent hover:border-accent-green',
            ].join(' ')}
          >
            ✓
          </button>
          <h4 className="text-sm font-semibold text-text-primary">{milestone.name}</h4>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {done && (
            <button
              type="button"
              onClick={shareOnLinkedIn}
              title="Share on LinkedIn"
              aria-label="Share this milestone on LinkedIn"
              className="flex h-5 w-5 items-center justify-center rounded text-text-muted transition-colors hover:text-accent-cyan"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
            </button>
          )}
          {variant === 'grey' ? (
            <span className="inline-flex items-center rounded-md bg-divider px-2 py-0.5 text-xs font-medium text-text-secondary">
              {milestoneStatusLabel(milestone.status)}
            </span>
          ) : (
            <Badge variant={variant}>
              {milestoneStatusLabel(milestone.status)}
            </Badge>
          )}
        </div>
      </div>
      <p className="mb-2 flex-1 text-xs leading-snug text-text-secondary">
        {milestone.completionCriteria || '—'}
      </p>
      <p className="text-xs font-semibold text-accent-gold">
        Career Value: {formatInrLakhs(milestone.careerValueInr)}
        {done && (
          <span className="ml-1 text-accent-gold" aria-hidden>
            ✓
          </span>
        )}
      </p>
      <p className={`mt-1 text-xs ${done ? 'text-accent-green' : 'text-text-muted'}`}>
        {footer}
      </p>
    </article>
  );
}

function StageSection({
  stage,
  isGated,
  open,
  busy,
  onToggle,
  onMilestoneToggle,
  onSkillToggle,
}: {
  stage: RoadmapStage;
  isGated: boolean;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onMilestoneToggle: (milestone: RoadmapMilestone) => void;
  onSkillToggle: (skill: string, toHave: boolean) => void;
}) {
  // Highlight whichever stage is currently open.
  const borderClass = open ? 'border-accent-cyan' : 'border-white/[0.06]';

  return (
    <section
      id={`stage-${stage.id}`}
      className={`scroll-mt-4 overflow-hidden rounded-card border bg-surface transition-colors ${borderClass}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-elevated"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-text-primary">
              Stage {stage.number}: {stage.name}
            </h2>
            <StageStatusBadge status={stage.status} />
          </div>
          {open ? (
            <p className="mt-1 text-xs text-text-secondary">
              {stage.stageCompletionPct}% of stage milestones complete
            </p>
          ) : (
            <p className="mt-1 text-xs text-text-muted">{stage.timelineLabel}</p>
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
                      <MilestoneCard
                        key={milestone.id}
                        milestone={milestone}
                        busy={busy}
                        onToggle={() => onMilestoneToggle(milestone)}
                      />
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
                  <p className="mb-2 text-xs text-text-muted">Tap a skill to move it between “have” and “need”.</p>
                  <div className="flex flex-wrap gap-2.5">
                    {stage.skillGaps.have.map((skill) => (
                      <button
                        key={skill.name}
                        type="button"
                        disabled={busy}
                        onClick={() => onSkillToggle(skill.name, false)}
                        title="Move back to “need”"
                        className="inline-flex items-center gap-1 rounded-md border border-accent-green bg-accent-green/15 px-3 py-1.5 text-xs font-medium text-accent-green transition-opacity hover:opacity-80 disabled:opacity-50"
                      >
                        <span aria-hidden>✓</span>
                        {skill.name}
                      </button>
                    ))}
                    {stage.skillGaps.need.map((skill) => (
                      <button
                        key={skill.name}
                        type="button"
                        disabled={busy}
                        onClick={() => onSkillToggle(skill.name, true)}
                        title="I already know this"
                        className="inline-flex items-center gap-1 rounded-md border border-accent-cyan bg-accent-cyan/15 px-3 py-1.5 text-xs font-medium text-accent-cyan transition-opacity hover:opacity-80 disabled:opacity-50"
                      >
                        <span aria-hidden>★</span>
                        {skill.name}
                      </button>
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
  const [busy, setBusy] = useState(false);
  // Accordion: at most one stage open at a time (null = all collapsed).
  const [openStageId, setOpenStageId] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<CelebrationData | null>(null);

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
        // Open the active stage by default (else the first).
        const active = roadmap.stages.find((s) => s.status === 'active');
        setOpenStageId(active?.id ?? roadmap.stages[0]?.id ?? null);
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

  // Open a stage from the top progress bar and scroll its card into view.
  const selectStage = useCallback((stageId: string) => {
    setOpenStageId(stageId);
    requestAnimationFrame(() => {
      document.getElementById(`stage-${stageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  // Re-fetch after an edit without resetting which stages are expanded.
  const reload = useCallback(async () => {
    try {
      const roadmap = await fetchRoadmap();
      setData(roadmap);
    } catch {
      // keep current view; a transient error shouldn't blank the page
    }
  }, []);

  const toggleMilestone = useCallback(
    async (milestone: RoadmapMilestone) => {
      if (busy) return;
      setBusy(true);
      const markingDone = milestone.status !== 'done';
      try {
        await patchMilestoneStatus(milestone.id, markingDone ? 'done' : 'not_started');
        const fresh = await fetchRoadmap();
        setData(fresh);
        if (markingDone) {
          // Build the celebration from the just-refreshed roadmap + the milestone we completed.
          const stage = fresh.stages.find((s) => s.milestones.some((m) => m.id === milestone.id));
          const remainingInStage = stage
            ? stage.milestones.filter((m) => m.status !== 'done').length
            : 0;
          setCelebration({
            name: milestone.name,
            description: milestone.completionCriteria,
            valueInr: milestone.careerValueInr,
            totalRoiInr: fresh.summary.totalValueUnlockedInr,
            stageNumber: fresh.summary.currentStageNumber,
            stageName: fresh.summary.currentStageName,
            progressPct: fresh.summary.progressPct,
            remainingInStage,
          });
        }
      } catch {
        // keep current view on a transient error
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const toggleSkill = useCallback(
    async (stageId: string, skill: string, toHave: boolean) => {
      if (busy) return;
      setBusy(true);
      try {
        await patchSkillStatus(stageId, skill, toHave ? 'acquired' : 'pending');
        await reload();
      } finally {
        setBusy(false);
      }
    },
    [busy, reload],
  );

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
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/dashboard/trajectory/refine"
            className="inline-flex items-center gap-2 rounded-lg border border-accent-cyan/30 bg-accent-cyan/10 px-4 py-2 text-sm font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/20"
          >
            Refine Trajectory
          </Link>
          <Link
            href="/roi"
            className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-white/5"
          >
            View ROI
            <span aria-hidden>→</span>
          </Link>
        </div>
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
          <StageProgressBar stages={data.stages} openStageId={openStageId} onSelect={selectStage} />
        </div>
      )}

      <div className="-mt-2 space-y-2">
        {data.stages.map((stage) => (
          <StageSection
            key={stage.id}
            stage={stage}
            isGated={data.isGated}
            open={openStageId === stage.id}
            busy={busy}
            onToggle={() =>
              setOpenStageId((prev) => (prev === stage.id ? null : stage.id))
            }
            onMilestoneToggle={toggleMilestone}
            onSkillToggle={(skill, toHave) => toggleSkill(stage.id, skill, toHave)}
          />
        ))}
      </div>

      {celebration && (
        <MilestoneCelebration data={celebration} onClose={() => setCelebration(null)} />
      )}
    </div>
  );
}
