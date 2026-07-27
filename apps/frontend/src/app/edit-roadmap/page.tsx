'use client';

import { useMemo, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const MIN_MONTHS = 36;
const MAX_MONTHS = 52;
const WEEKLY_HOURS = [2, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20, 25] as const;

const INITIAL_STAGES = [
  { id: 'stage-1', label: 'Stage 1- Own a domain' },
  { id: 'stage-2', label: 'Stage 2- Expand the influence' },
  { id: 'stage-3', label: 'Stage 3- Secure the role' },
] as const;

function DragHandleIcon() {
  return (
    <svg width="11" height="18" viewBox="0 0 11 18" fill="none" aria-hidden className="shrink-0">
      <circle cx="2.5" cy="3" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="3" r="1.5" fill="#BABABA" />
      <circle cx="2.5" cy="9" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="9" r="1.5" fill="#BABABA" />
      <circle cx="2.5" cy="15" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="15" r="1.5" fill="#BABABA" />
    </svg>
  );
}

export default function EditRoadmapPage() {
  const [timelineMonths, setTimelineMonths] = useState(44);
  const [weeklyEffort, setWeeklyEffort] = useState<(typeof WEEKLY_HOURS)[number]>(5);
  const [stages, setStages] = useState<{ id: string; label: string }[]>(() => [
    ...INITIAL_STAGES,
  ]);
  const [feedback, setFeedback] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const timelinePct = useMemo(
    () => ((timelineMonths - MIN_MONTHS) / (MAX_MONTHS - MIN_MONTHS)) * 100,
    [timelineMonths],
  );

  function handleStageDragStart(index: number) {
    setDragIndex(index);
  }

  function handleStageDragOver(event: DragEvent, index: number) {
    event.preventDefault();
    if (dragIndex === null || dragIndex === index) return;
    setStages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(index, 0, moved);
      return next;
    });
    setDragIndex(index);
  }

  function handleStageDragEnd() {
    setDragIndex(null);
  }

  return (
    <div className="relative h-[1093px] min-h-[1093px] bg-dash-header-bg pb-16">
      <DashboardTopBar />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[922px] top-[1127px] h-[545px] w-[545px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[400px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="mt-[53px] flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="flex h-7 w-[597px] max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-dash-text-heading">
              Edit Roadmap
            </h1>
            <p className="mt-3 flex h-5 w-[839px] max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Make changes to personalise your journey. Preview before you apply
            </p>
          </div>
          <button
            type="button"
            className="inline-flex h-[50px] w-[216px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-opacity hover:opacity-90"
          >
            <span className="flex h-[13px] w-[123px] items-center justify-center text-center">
              Preview Changes
            </span>
          </button>
        </header>

        <div className="mt-10 grid grid-cols-1 gap-6 xl:grid-cols-2 xl:gap-[54px]">
          {/* Overall Timeline */}
          <section
            className="relative box-border flex h-[255px] w-full max-w-[673px] flex-col overflow-hidden rounded-bl-[40px] rounded-tl-[40px] bg-cover bg-center bg-no-repeat px-8 py-7"
            style={{
              backgroundImage: 'url(/images/edit-roadmap-timeline-bg.png)',
            }}
          >
            <h2 className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Overall Timeline
            </h2>
            <p className="mt-2 flex h-[29px] w-[603px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body">
              Drag to compress or relax timeline. Milestones will respace proportionally
            </p>
            <div className="relative mt-8 w-full max-w-[596px]">
              <div className="mb-[22px] flex items-center justify-between">
                <span className="flex h-4 w-[76px] items-center font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                  {MIN_MONTHS} months
                </span>
                <span className="flex h-4 w-[76px] items-center justify-end text-right font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                  {MAX_MONTHS} months
                </span>
              </div>
              <div className="relative">
                <div className="relative h-[11px] w-full overflow-hidden rounded-[100px] bg-dash-track-bg">
                  <div
                    className="absolute left-0 top-1/2 h-[10.84px] max-w-full -translate-y-1/2 rounded-[100px]"
                    style={{
                      width: `${timelinePct}%`,
                      background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    }}
                  />
                </div>
                <span
                  className="pointer-events-none absolute top-1/2 z-20 flex h-[24.44px] w-[24.44px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-white outline-none ring-0 shadow-[0px_5.43px_5.43px_0px_var(--color-dash-shadow-medium)]"
                  style={{ left: `${timelinePct}%` }}
                  aria-hidden
                >
                  <span
                    className="h-[13.58px] w-[13.58px] rounded-full"
                    style={{
                      background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    }}
                  />
                </span>
                <input
                  type="range"
                  min={MIN_MONTHS}
                  max={MAX_MONTHS}
                  value={timelineMonths}
                  onChange={(e) => setTimelineMonths(Number(e.target.value))}
                  aria-label="Overall timeline in months"
                  className="edit-roadmap-range absolute left-0 top-1/2 z-30 h-[24.44px] w-full -translate-y-1/2 cursor-pointer appearance-none bg-transparent"
                />
              </div>
              <div className="relative mt-3 h-[29px]">
                <span
                  className="absolute flex h-[29px] w-[131px] -translate-x-1/2 items-center justify-center whitespace-nowrap font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body"
                  style={{ left: `${timelinePct}%` }}
                >
                  Current Roadmap
                </span>
              </div>
            </div>
          </section>

          {/* Weekly Effort */}
          <section className="box-border flex h-[255px] w-full max-w-[654px] flex-col rounded-[40px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)]">
            <h2 className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Weekly Effort
            </h2>
            <p className="mt-2 flex h-[56px] w-[603px] max-w-full items-start font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-insight-body">
              Update the pacing constraint you set at setup. More hours per week means shorter
              stages, denser action items
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {WEEKLY_HOURS.map((hours) => {
                const selected = weeklyEffort === hours;
                return (
                  <button
                    key={hours}
                    type="button"
                    onClick={() => setWeeklyEffort(hours)}
                    className={`box-border flex h-[38px] w-[85px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] px-5 py-3 font-outfit text-[14px] font-normal leading-[13px] tracking-normal outline-none transition-opacity hover:opacity-90 focus:outline-none ${
                      selected
                        ? 'border-0 text-white'
                        : 'border border-solid border-dash-outline-border bg-dash-view-profile-bg text-dash-view-profile-text'
                    }`}
                    style={
                      selected
                        ? {
                            background:
                              'linear-gradient(90deg, #0B9BC1 1.1%, #052E1F 101.2%)',
                          }
                        : undefined
                    }
                  >
                    <span className="flex h-[13px] min-w-[45px] items-center justify-center whitespace-nowrap text-center">
                      {hours} hours
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Stages */}
          <section className="box-border flex h-[430px] w-full max-w-[674px] flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_20.23px_0px_var(--color-dash-shadow-soft)]">
            <h2 className="flex h-5 w-[395px] max-w-full items-center font-outfit text-[24px] font-semibold leading-[26.97px] tracking-normal text-dash-text-heading">
              Stages
            </h2>
            <p className="mt-3 flex h-[19px] w-[278px] max-w-full items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
              Drag to reorder the stages
            </p>
            <div className="mt-8 flex flex-col gap-4">
              {stages.map((stage, index) => (
                <div
                  key={stage.id}
                  draggable
                  onDragStart={() => handleStageDragStart(index)}
                  onDragOver={(event) => handleStageDragOver(event, index)}
                  onDragEnd={handleStageDragEnd}
                  className={`box-border flex h-[60px] w-full max-w-[607px] cursor-grab items-center gap-4 rounded-[15px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg px-5 shadow-[0px_0px_10.74px_0px_var(--color-dash-shadow-soft)] active:cursor-grabbing ${
                    dragIndex === index ? 'opacity-70' : ''
                  }`}
                >
                  <DragHandleIcon />
                  <p className="flex h-6 w-[350px] max-w-full items-center font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray">
                    {stage.label}
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setStages((prev) => [
                  ...prev,
                  {
                    id: `stage-${prev.length + 1}-${Date.now()}`,
                    label: `Stage ${prev.length + 1}- Custom stage`,
                  },
                ])
              }
              className="mt-auto ml-auto flex h-[34px] w-[174px] items-center justify-end text-right font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green transition-opacity hover:opacity-90"
            >
              + Add Custom Stage
            </button>
          </section>

          {/* Feedback + Change Career Goal */}
          <section className="box-border flex h-[430px] w-full max-w-[655px] flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_20.23px_0px_var(--color-dash-shadow-soft)]">
            <label className="block">
              <span className="flex h-5 w-[531px] max-w-full items-center font-outfit text-[24px] font-semibold leading-[26.97px] tracking-normal text-dash-text-heading">
                Let us know what you&apos;d like to change (optional)
              </span>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder='e.g. "I want more system design practice, fewer theory-based tasks, and a roadmap focused on hands-on projects."'
                className="mt-8 box-border h-[109px] w-full max-w-[594px] resize-none rounded-[12px] border-none bg-dash-select-bg px-4 py-3 font-outfit text-[16px] font-normal leading-none tracking-normal text-dash-text-heading outline-none placeholder:text-dash-select-placeholder focus:outline-none"
              />
            </label>

            <div
              className="mt-6 mr-[-32px] h-0 w-[calc(100%+32px)] border-t-[0.67px] border-solid border-dash-card-divider"
              aria-hidden
            />

            <div className="mt-auto pt-6">
              <p className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[20px] font-normal leading-5 tracking-normal text-dash-text-heading">
                Changed your goal?
              </p>
              <p className="mt-1 flex h-[56px] w-[595px] max-w-full items-start font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-insight-body">
                Update your goal and we&apos;ll create a revised roadmap based on your experience and
                progress so far.
              </p>
              <Link
                href="/rise"
                className="mt-4 inline-flex h-[50px] w-full max-w-[589px] items-center justify-center gap-2.5 rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-dash-view-profile-text transition-opacity hover:opacity-90"
                style={{
                  backgroundImage:
                    'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                  backgroundOrigin: 'border-box',
                  backgroundClip: 'padding-box, border-box',
                }}
              >
                <span className="flex h-[13px] w-[147px] items-center justify-center text-center">
                  Change Career Goal
                </span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
