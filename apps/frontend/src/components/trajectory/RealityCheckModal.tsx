'use client';

import { useState } from 'react';
import { nearerGoalSuggestion } from '@/lib/reality-check-targets';
import type { RealityCheck, RealityCheckChoice } from '@/lib/trajectory-paths';

interface RealityCheckModalProps {
  realityCheck: RealityCheck;
  resolving: boolean;
  onResolve: (choice: RealityCheckChoice) => void;
  onCancel: () => void;
  onEditAspirations: () => void;
}

function TargetIcon() {
  return (
    <svg className="h-5 w-5 text-dash-tag-purple-text" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}

function CalendarClockIcon() {
  return (
    <svg className="h-4 w-4 text-dash-tag-purple-text" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 9h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M12 13v2.5l1.8 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TrendUpIcon() {
  return (
    <svg className="h-4 w-4 text-dash-tag-purple-text" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 17l6-6 4 4 8-8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 7h6v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg className="h-4 w-4 text-dash-tag-purple-text" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 21V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6 4h13l-3 4 3 4H6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 20h4l10-10-4-4L4 16v4Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatCard({
  icon,
  label,
  value,
  caption,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  caption: string;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[20px] border-[0.33px] border-dash-card-border bg-dash-stat-card-bg px-4 py-4 shadow-[0px_0px_10px_0px_rgba(0,0,0,0.08)]">
      <div className="flex items-center gap-2.5">
        <div className="flex h-[35px] w-[35px] shrink-0 items-center justify-center rounded-full bg-dash-tag-purple-bg">
          {icon}
        </div>
        <span className="font-outfit text-[14px] font-light text-dash-text-heading">{label}</span>
      </div>
      <span className="font-outfit text-[20px] font-medium text-brand-green">{value}</span>
      <span className="font-outfit text-[14px] font-light text-dash-text-body-muted">{caption}</span>
    </div>
  );
}

function OptionCard({
  title,
  subtitle,
  selected,
  disabled,
  onClick,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`flex flex-col gap-1 rounded-[12px] px-4 py-[15px] text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        selected ? 'bg-dash-select-bg' : 'bg-dash-modal-row-bg hover:bg-dash-select-bg/60'
      }`}
    >
      <span className="font-outfit text-[16px] font-medium text-dash-text-heading">{title}</span>
      <span className="font-outfit text-[12px] font-light text-dash-text-meta">{subtitle}</span>
    </button>
  );
}

// Centered decision modal, matching the Figma "Reality Check" design exactly
// (782px card, 3 stat cards, 3 mutually-exclusive proceed options, footer
// actions) — replaces the earlier inline, single-action RealityCheckCard.
export function RealityCheckModal({
  realityCheck,
  resolving,
  onResolve,
  onCancel,
  onEditAspirations,
}: RealityCheckModalProps) {
  const [choice, setChoice] = useState<RealityCheckChoice | null>(null);
  const nearestSuggestion = nearerGoalSuggestion(realityCheck);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reality-check-modal-title"
    >
      <div className="relative flex w-full max-w-[782px] flex-col rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
        <div className="flex flex-col gap-6 px-6 pb-8 pt-8 sm:px-11">
          <div>
            <h2 id="reality-check-modal-title" className="font-outfit text-[18px] font-semibold text-dash-text-heading">
              Reality Check ✨
            </h2>
            <p className="mt-1 font-outfit text-[14px] font-light text-dash-filter-label">
              Your goal is ambitious, here&rsquo;s what the data says
            </p>
          </div>

          <div className="flex items-center gap-4 rounded-[12px] bg-dash-modal-row-bg px-5 py-[15px]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-alt-bg">
              <TargetIcon />
            </div>
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-outfit text-[12px] font-light text-dash-text-meta">Your Goal</span>
              <span className="font-outfit text-[16px] font-medium text-dash-text-heading">
                {realityCheck.goalSummary}
              </span>
            </div>
            <span className="ml-auto shrink-0 whitespace-nowrap rounded-[6px] bg-dash-pill-bg px-3 py-1.5 text-center">
              <span className="brand-gradient-text font-outfit text-[12px]">
                Selected Timeline: {realityCheck.selectedTimelineLabel}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              icon={<CalendarClockIcon />}
              label="Typical Timeline"
              value={realityCheck.typicalTimelineLabel}
              caption={realityCheck.typicalTimelineCaption}
            />
            <StatCard
              icon={<TrendUpIcon />}
              label={`Achieved in ${realityCheck.selectedTimelineLabel}`}
              value={realityCheck.achievedInTimelinePctLabel}
              caption={realityCheck.achievedInTimelineCaption}
            />
            <StatCard
              icon={<FlagIcon />}
              label="Realistic Nearest Step"
              value={realityCheck.realisticNearestStep}
              caption={realityCheck.realisticNearestStepCaption}
            />
          </div>

          <div className="h-0 border-t-[0.5px] border-dash-calendar-muted" aria-hidden />

          <div>
            <p className="mb-3 font-outfit text-[13px] font-semibold text-dash-label-text">
              Choose how you&rsquo;d like to proceed
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <OptionCard
                title="Nearer Goal, Faster"
                subtitle={
                  nearestSuggestion
                    ? `Target ${nearestSuggestion.title} in ${nearestSuggestion.timelineLabel}; revisit the longer goal later`
                    : 'No nearer-term suggestion available'
                }
                selected={choice === 'nearer_goal'}
                disabled={!nearestSuggestion}
                onClick={() => setChoice('nearer_goal')}
              />
              <OptionCard
                title="Recommended Path ⭐"
                subtitle="Keep the same goal, even if it takes more time"
                selected={choice === 'recommended_path'}
                onClick={() => setChoice('recommended_path')}
              />
              {/* Temporarily disabled — uncomment to restore this option.
              <OptionCard
                title="Keep my original goal"
                subtitle="Proceed with aggressive timeline, clearly labeled with risk framing"
                selected={choice === 'keep_original'}
                onClick={() => setChoice('keep_original')}
              />
              */}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 rounded-b-[30px] bg-dash-footer-bg px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-11">
          <button
            type="button"
            onClick={onEditAspirations}
            className="flex h-[50px] items-center justify-center gap-2 rounded-[10px] bg-dash-view-profile-bg px-5 font-outfit text-[16px] font-medium text-white transition-opacity hover:opacity-90"
          >
            <EditIcon />
            Edit my aspirations instead
          </button>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={resolving}
              className="flex h-[50px] items-center justify-center rounded-[10px] bg-dash-payment-delete-bg px-6 font-outfit text-[16px] font-medium text-dash-payment-delete-text transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => choice && onResolve(choice)}
              disabled={!choice || resolving}
              className="flex h-[50px] items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resolving ? 'Continuing…' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
