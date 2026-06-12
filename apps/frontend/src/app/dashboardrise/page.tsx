'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { MilestoneCompleteOverlay } from '@/components/dashboard/MilestoneCompleteOverlay';

type MilestoneStatus = 'In Progress' | 'Not Started' | 'Complete';

interface Milestone {
  name: string;
  status: MilestoneStatus;
  statusVariant: 'cyan' | 'grey' | 'green';
  description: string;
  careerValue: string;
  footer: string;
  footerClassName: string;
  showValueCheck?: boolean;
}

const SQL_ADVANCED_CELEBRATION = {
  name: 'SQL Advanced',
  description:
    "You've mastered complex queries, window functions, and query optimization. This skill is in the top 15% of PM demand.",
  careerValueUnlocked: 'Rs 15,000',
  totalRoi: 'Rs 1,35,000',
  levelLabel: 'Level 2 Riser',
  levelProgress: 78,
  milestonesToNextLevel: 2,
};

function formatCompletedDate(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const INITIAL_MILESTONES: Milestone[] = [
  {
    name: 'SQL Advanced',
    status: 'In Progress',
    statusVariant: 'cyan',
    description: 'Master complex queries, window functions, and performance optimization',
    careerValue: 'Rs 25,000',
    footer: 'Linked: 1 session with Arun K.',
    footerClassName: 'text-text-muted',
  },
  {
    name: 'A/B Testing Framework',
    status: 'In Progress',
    statusVariant: 'cyan',
    description: 'Design, run, and analyze experiments to drive product decisions',
    careerValue: 'Rs 30,000',
    footer: 'No sessions linked',
    footerClassName: 'text-text-muted',
  },
  {
    name: 'Metrics Dashboard Design',
    status: 'Not Started',
    statusVariant: 'grey',
    description: 'Build and present KPI dashboards that drive executive decisions',
    careerValue: 'Rs 20,000',
    footer: 'No sessions linked',
    footerClassName: 'text-text-muted',
  },
  {
    name: 'Product Analytics Tools',
    status: 'Complete',
    statusVariant: 'green',
    description: 'Proficiency in Mixpanel, Amplitude, or similar analytics platforms',
    careerValue: 'Rs 15,000',
    footer: 'Completed 12 Apr 2026',
    footerClassName: 'text-accent-green',
    showValueCheck: true,
  },
];

const STAGES = [
  { number: 1, label: 'Foundations', status: 'complete' as const },
  { number: 2, label: 'Data-Driven PM', status: 'active' as const },
  { number: 3, label: 'Strategic PM', status: 'upcoming' as const },
  { number: 4, label: 'Senior PM', status: 'upcoming' as const },
];

const INITIAL_SKILLS_ACQUIRED = ['Product Thinking', 'User Research', 'Agile/Scrum'];
const INITIAL_SKILLS_TARGET = ['SQL Advanced', 'A/B Testing', 'Data Visualization', 'Statistical Analysis'];

const FUTURE_STAGES = [
  { title: 'Stage 3: Strategic PM', meta: 'Month 7-12 · Rs 22-28L' },
  { title: 'Stage 4: Senior PM', meta: 'Month 13-18 · Rs 28-35L' },
];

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
        : 'bg-[#3A3A3D]';

  return <div className={`mx-3 mt-4 h-0.5 w-20 shrink-0 ${lineClass}`} />;
}

function StageProgressBar() {
  const connectorVariants: Array<'complete' | 'active' | 'upcoming'> = ['complete', 'active', 'upcoming'];

  return (
    <div className="flex items-start pl-8">
      {STAGES.map((stage, index) => {
        const isLast = index === STAGES.length - 1;
        const subtitleClass =
          stage.status === 'complete'
            ? 'text-accent-green'
            : stage.status === 'active'
              ? 'text-accent-cyan'
              : 'text-text-muted';

        return (
          <div key={stage.number} className="flex items-start">
            <div className="flex w-[80px] flex-col items-center gap-1">
              <div
                className={[
                  'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold',
                  stage.status === 'complete'
                    ? 'bg-accent-green text-white'
                    : stage.status === 'active'
                      ? 'bg-accent-cyan text-base'
                      : 'bg-[#3A3A3D] text-text-muted',
                ].join(' ')}
              >
                {stage.status === 'complete' ? '✓' : stage.number}
              </div>
              <div className="text-center">
                <p className="text-xs text-text-muted">Stage {stage.number}</p>
                <p className={`text-[10px] font-medium ${subtitleClass}`}>{stage.label}</p>
              </div>
            </div>
            {!isLast && <StageConnector variant={connectorVariants[index]} />}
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

export default function DashboardRisePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [stageOpen, setStageOpen] = useState({ 2: true, 3: false, 4: false });
  const [showMilestoneOverlay, setShowMilestoneOverlay] = useState(true);
  const [milestones, setMilestones] = useState<Milestone[]>(INITIAL_MILESTONES);
  const [skillsAcquired, setSkillsAcquired] = useState(INITIAL_SKILLS_ACQUIRED);
  const [skillsTarget, setSkillsTarget] = useState(INITIAL_SKILLS_TARGET);
  const [stats, setStats] = useState({
    totalValue: 'Rs 1.2L',
    milestonesComplete: '5/12',
    currentStage: 'Stage 2',
    levelLabel: 'Level 2 Riser',
    levelProgress: '67%',
  });

  const toggleStage = (stage: 2 | 3 | 4) => {
    setStageOpen((prev) => ({ ...prev, [stage]: !prev[stage] }));
  };

  const handleMilestoneContinue = () => {
    const completedOn = formatCompletedDate(new Date());

    setMilestones((prev) =>
      prev.map((milestone) =>
        milestone.name === SQL_ADVANCED_CELEBRATION.name
          ? {
              ...milestone,
              status: 'Complete',
              statusVariant: 'green',
              footer: `Completed ${completedOn}`,
              footerClassName: 'text-accent-green',
              showValueCheck: true,
            }
          : milestone,
      ),
    );

    setSkillsAcquired((prev) =>
      prev.includes('SQL Advanced') ? prev : [...prev, 'SQL Advanced'],
    );
    setSkillsTarget((prev) => prev.filter((skill) => skill !== 'SQL Advanced'));

    setStats({
      totalValue: 'Rs 1.35L',
      milestonesComplete: '6/12',
      currentStage: 'Stage 2',
      levelLabel: SQL_ADVANCED_CELEBRATION.levelLabel,
      levelProgress: `${SQL_ADVANCED_CELEBRATION.levelProgress}%`,
    });

    setShowMilestoneOverlay(false);
  };

  if (!isLoaded) {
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

  return (
    <div className="relative px-8 py-7">
      <MilestoneCompleteOverlay
        open={showMilestoneOverlay}
        milestoneName={SQL_ADVANCED_CELEBRATION.name}
        description={SQL_ADVANCED_CELEBRATION.description}
        careerValueUnlocked={SQL_ADVANCED_CELEBRATION.careerValueUnlocked}
        totalRoi={SQL_ADVANCED_CELEBRATION.totalRoi}
        levelLabel={SQL_ADVANCED_CELEBRATION.levelLabel}
        levelProgress={SQL_ADVANCED_CELEBRATION.levelProgress}
        milestonesToNextLevel={SQL_ADVANCED_CELEBRATION.milestonesToNextLevel}
        onContinue={handleMilestoneContinue}
      />
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">
            Product Manager → Senior PM
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            AI-generated trajectory · Selected March 2026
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

      <div className="mb-6 overflow-hidden rounded-card border border-white/[0.06] bg-[#2D2D30]">
        <div className="grid grid-cols-4">
          <StatCard value={stats.totalValue} label="Total Value Unlocked" valueClassName="text-accent-gold" />
          <StatCard value={stats.milestonesComplete} label="Milestones Complete" valueClassName="text-[#4ECDC4]" />
          <StatCard value={stats.currentStage} label="Current Stage" valueClassName="text-[#4ECDC4]" />
          <StatCard value={stats.levelProgress} label={stats.levelLabel} valueClassName="text-accent-purple" />
        </div>
      </div>

      <div className="-mt-2 mb-6 rounded-card border border-white/[0.06] bg-[#2D2D30] px-5 pb-2.5 pt-2">
        <StageProgressBar />
      </div>

      <section
        className={[
          '-mt-2 mb-2 overflow-hidden rounded-card border bg-[#2D2D30] transition-colors',
          stageOpen[2] ? 'border-[#4ECDC4]' : 'border-white/[0.06]',
        ].join(' ')}
      >
        <button
          type="button"
          onClick={() => toggleStage(2)}
          aria-expanded={stageOpen[2]}
          className="flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-elevated"
        >
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Stage 2: Data-Driven PM</h2>
            {stageOpen[2] ? (
              <p className="mt-1 text-xs text-text-secondary">
                Build quantitative skills that separate great PMs from good ones.
              </p>
            ) : (
              <p className="mt-0 text-xs text-text-muted">Month 3-6 · Rs 18-22L</p>
            )}
          </div>
          <div className="flex shrink-0 items-start gap-3">
            {stageOpen[2] && (
              <div className="text-right">
                <p className="text-xs text-text-muted">Month 3-6</p>
                <p className="mt-0.5 text-sm font-semibold text-accent-gold">Salary: Rs 18-22L</p>
              </div>
            )}
            <StageChevron open={stageOpen[2]} />
          </div>
        </button>

        {stageOpen[2] && (
          <div className="-mt-1 px-5 pb-4 pt-0">
            <h3 className="mb-2 text-sm font-semibold text-text-primary">Active Milestones</h3>
            <div className="mb-3 grid grid-cols-2 gap-2.5">
              {milestones.map((milestone) => (
                <article
                  key={milestone.name}
                  className="flex flex-col rounded-card border border-white/[0.06] bg-[#232325] p-3"
                >
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-text-primary">{milestone.name}</h4>
                    {milestone.statusVariant === 'grey' ? (
                      <span className="inline-flex shrink-0 items-center rounded-md bg-[#3A3A3D] px-2 py-0.5 text-xs font-medium text-text-secondary">
                        {milestone.status}
                      </span>
                    ) : (
                      <Badge variant={milestone.statusVariant} className="shrink-0">
                        {milestone.status}
                      </Badge>
                    )}
                  </div>
                  <p className="mb-2 flex-1 text-xs leading-snug text-text-secondary">
                    {milestone.description}
                  </p>
                  <p className="text-xs font-semibold text-accent-gold">
                    Career Value: {milestone.careerValue}
                    {'showValueCheck' in milestone && milestone.showValueCheck && (
                      <span className="ml-1 text-accent-gold" aria-hidden>
                        ✓
                      </span>
                    )}
                  </p>
                  <p className={`mt-1 text-xs ${milestone.footerClassName}`}>{milestone.footer}</p>
                </article>
              ))}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">Skill Gaps</h3>
              <div className="flex flex-wrap gap-2.5">
                {skillsAcquired.map((skill) => (
                  <Badge key={skill} variant="green" className="gap-1 border border-accent-green !px-3 !py-1.5">
                    <span aria-hidden>✓</span>
                    {skill}
                  </Badge>
                ))}
                {skillsTarget.map((skill) => (
                  <Badge key={skill} variant="cyan" className="gap-1 border border-accent-cyan !px-3 !py-1.5">
                    <span aria-hidden>★</span>
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="space-y-2">
        {FUTURE_STAGES.map((stage, index) => {
          const stageNumber = (index + 3) as 3 | 4;
          const open = stageOpen[stageNumber];

          return (
            <div
              key={stage.title}
              className="overflow-hidden rounded-card border border-white/[0.06] bg-[#2D2D30]"
            >
              <button
                type="button"
                onClick={() => toggleStage(stageNumber)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated"
              >
                <p className="truncate text-sm">
                  <span className="font-semibold text-text-muted">{stage.title}</span>
                  <span className="text-text-muted"> · {stage.meta}</span>
                </p>
                <StageChevron open={open} />
              </button>
              {open && (
                <div className="border-t border-white/[0.06] px-4 py-3">
                  <p className="text-xs text-text-secondary">
                    Milestones for this stage unlock as you progress through your trajectory.
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
