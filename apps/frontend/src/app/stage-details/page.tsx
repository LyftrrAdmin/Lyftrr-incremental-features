'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { CompleteMilestoneModal } from '@/components/ui/CompleteMilestoneModal';
import { MilestoneCompletedModal } from '@/components/ui/MilestoneCompletedModal';

const MILESTONE_ACTIONS = [
  {
    label: 'Read “Designing Data-Intensive Applications”',
    meta: '60 hrs | Free | High',
    done: true,
  },
  {
    label: 'Get Feedback from 2+ senior engineers',
    meta: '2 hrs | Free | Critical',
    done: true,
  },
  {
    label: 'Write your first RFC / technical design doc',
    meta: '2 hrs | Free | Critical',
    done: false,
  },
  {
    label: 'Address feedback & iterate',
    meta: '3 hrs | Free | High',
    done: false,
  },
  {
    label: 'Get RFC approved and share with team',
    meta: '2 hrs | Free | Critical',
    done: false,
  },
] as const;

const MILESTONES = [
  {
    title: 'Author & Drive Adoption of 2+ RFCs',
    subtitle: '12-18 months | 2 milestones | 5 actions',
    status: 'in_progress' as const,
    statusLabel: 'In progress (40%)',
    expanded: true,
    titleWidth: 259,
    titleHeight: 51,
    subtitleWidth: 314,
  },
  {
    title: 'Measurable improvement in your owned system',
    subtitle: 'Target: April 2027',
    status: 'upcoming' as const,
    statusLabel: 'Upcoming',
    expanded: false,
    titleWidth: 309,
    titleHeight: 51,
    subtitleWidth: 278,
  },
  {
    title: 'Consistent impact & recognition',
    subtitle: 'Unlocks after milestone 2',
    status: 'locked' as const,
    statusLabel: 'Locked',
    expanded: false,
    titleWidth: 309,
    titleHeight: 22,
    subtitleWidth: 395,
  },
] as const;

const SKILLS = [
  { label: 'System Design', value: '2/3', pct: 66, color: '#16F3A2' },
  { label: 'Technical Writing', value: '1/2', pct: 50, color: '#A78BFA' },
  { label: 'Ownership & Influence', value: '1/3', pct: 33, color: '#E8C547' },
] as const;

function MilestoneBadge({
  status,
  label,
}: {
  status: 'in_progress' | 'upcoming' | 'locked';
  label: string;
}) {
  if (status === 'in_progress') {
    return (
      <span className="inline-flex h-[26px] items-center justify-center rounded-[8.09px] bg-dash-badge-green-bg px-3 font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-status-resolved">
        {label}
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg">
        <span className="flex h-[17px] w-[69px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
          {label}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-badge-gray-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-badge-gray-text">
      {label}
    </span>
  );
}

export default function StageDetailsPage() {
  const [completeMilestoneOpen, setCompleteMilestoneOpen] = useState(false);
  const [milestoneCompletedOpen, setMilestoneCompletedOpen] = useState(false);

  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <DashboardTopBar />

      <CompleteMilestoneModal
        open={completeMilestoneOpen}
        onClose={() => setCompleteMilestoneOpen(false)}
        onComplete={() => setMilestoneCompletedOpen(true)}
        milestoneTitle="Author & Drive adoption of 2+ RFCs"
      />

      <MilestoneCompletedModal
        open={milestoneCompletedOpen}
        onClose={() => setMilestoneCompletedOpen(false)}
      />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[903px] top-[1112px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="animate-fade-up mt-[53px] box-border flex h-[92px] w-full flex-col justify-center border border-transparent lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Stage 1 of 3
            </p>
            <h1 className="flex h-7 max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-dash-text-heading">
              Own a domain, build technical depth
            </h1>
            <p className="flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              12-18 months | 2 milestones | Target Completion: Aug 2027
            </p>
          </div>
          <Link
            href="/rise"
            className="inline-flex h-[50px] w-[180px] shrink-0 items-center justify-center gap-[10px] self-start rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-normal text-dash-view-profile-text transition-opacity hover:opacity-90 lg:self-center"
            style={{
              backgroundImage:
                'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            <span className="flex h-[13px] w-[141px] items-center justify-center whitespace-nowrap text-center leading-[13px]">
              View Full&nbsp; Roadmap
            </span>
          </Link>
        </header>

        {/* Top banner: Stage Progress + Next Milestone — Figma 1362×255, radius 40 */}
        <div
          className="relative mt-[40px] box-border grid h-[255px] w-full grid-cols-1 rounded-[40px] lg:grid-cols-[657px_1fr]"
          style={{ background: 'linear-gradient(90deg, #011E28 0%, #00333D 100%)' }}
        >
          <div
            className="pointer-events-none absolute left-[657px] top-[34px] hidden h-[190px] border-l-[0.67px] border-dash-card-divider lg:block"
            aria-hidden
          />
          <section className="py-7 pl-[48px] pr-8">
            <h2 className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Stage Progress
            </h2>
            <div className="mt-4 flex w-full max-w-[566px] items-end justify-between gap-4">
              <p className="flex h-[34px] w-[177px] max-w-full items-center font-outfit text-[40px] font-semibold capitalize leading-4 tracking-normal text-dash-text-heading">
                50%
              </p>
              <p className="flex h-4 w-[177px] items-center justify-end text-right font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                4/10 actions Completed
              </p>
            </div>
            <div className="mt-[17px] h-[11px] w-full max-w-[566px] overflow-hidden rounded-[100px] bg-dash-track-bg">
              <div
                className="h-full w-[52.9%] rounded-[100px]"
                style={{ background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)' }}
              />
            </div>
            <div className="mt-[33px] flex h-[29px] w-full max-w-[566px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg">
              <p className="brand-gradient-text flex h-[21px] w-[354px] max-w-full items-center justify-center text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                Keep going! You are on great track.
              </p>
            </div>
          </section>

          <section className="py-7 pl-[38px] pr-[48px]">
            <p className="flex h-4 w-[105px] max-w-full items-center font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-brand-green">
              Next Milestone
            </p>
            <div className="mt-[21px] flex items-end justify-between gap-4">
              <div className="h-[65px] w-[424px] max-w-full">
                <h2 className="flex h-[34px] w-[232px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                  Write your first RFC
                </h2>
                <p className="mt-[5px] flex items-center gap-2 whitespace-nowrap font-outfit text-[14px] leading-5 text-dash-text-quiet">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/due-calendar-icon.png"
                    alt=""
                    className="h-[15px] w-[15px] shrink-0"
                    aria-hidden
                  />
                  Due on Nov 2026 | Est. Completion Time: 45 mins
                </p>
              </div>
              <button
                type="button"
                className="flex h-[34px] w-[117px] shrink-0 items-center justify-center rounded-[12px] bg-white text-center font-outfit text-[16px] font-normal leading-6 text-dash-tab-active-text transition-opacity hover:opacity-90"
              >
                Start Now
              </button>
            </div>
            <div className="mt-6 flex min-h-[44px] w-full max-w-[634px] items-center gap-3 rounded-[15px] bg-dash-info-box-bg py-1 pl-[19px] pr-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/why-matters-icon.png"
                alt=""
                className="h-[29.31px] w-[29.31px] shrink-0"
                aria-hidden
              />
              <div className="min-w-0">
                <p className="flex h-6 max-w-full items-center font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-heading">
                  Why this matters
                </p>
                <p className="flex h-6 max-w-full items-center font-outfit text-[12px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                  RFCs show ownership &amp; influence technical direction- key for Staff Level
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Main two-column layout */}
        <div className="mt-[40px] grid min-h-[964px] w-full grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-[54px]">
          {/* Left: Your Milestones */}
          <section className="min-h-[976px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
            <h2 className="font-outfit text-[24px] font-semibold leading-5 text-auth-text">
              Your Milestones
            </h2>

            <div className="relative mt-12 flex flex-col gap-2">
              {/* Continuous dashed connector — sits behind circle backgrounds */}
              <span
                className="pointer-events-none absolute bottom-[27px] left-[26px] top-[27px] z-0 w-[2px]"
                style={{
                  backgroundImage:
                    'linear-gradient(#707374 0 3px, transparent 3px 6px)',
                  backgroundSize: '2px 6px',
                  backgroundRepeat: 'repeat-y',
                }}
                aria-hidden
              />

              {MILESTONES.map((milestone, index) => (
                <div key={milestone.title} className="relative z-[1] flex gap-4 pb-10 last:pb-0">
                  <span className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
                      <defs>
                        <linearGradient
                          id={`stage-milestone-ring-${index}`}
                          x1="0"
                          y1="13"
                          x2="26"
                          y2="13"
                          gradientUnits="userSpaceOnUse"
                        >
                          <stop offset="1.1%" stopColor="#0B9BC1" />
                          <stop offset="101.2%" stopColor="#16F3A2" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="13"
                        cy="13"
                        r="10.5"
                        fill="none"
                        stroke={`url(#stage-milestone-ring-${index})`}
                        strokeWidth="5"
                      />
                    </svg>
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3
                        className="flex max-w-full items-center font-outfit text-[20px] font-medium leading-[27px] tracking-normal text-dash-text-heading"
                        style={{
                          width: milestone.titleWidth,
                          height: milestone.titleHeight,
                          minHeight: milestone.titleHeight,
                        }}
                      >
                        {milestone.title}
                      </h3>
                      <div className="flex items-center gap-[13px]">
                        <MilestoneBadge status={milestone.status} label={milestone.statusLabel} />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={
                            milestone.expanded
                              ? '/images/milestone-chevron-up.png'
                              : '/images/milestone-chevron.png'
                          }
                          alt=""
                          className="h-[9.6px] w-[19.2px] shrink-0"
                          aria-hidden
                        />
                      </div>
                    </div>
                    <p
                      className={`flex h-[19px] max-w-full items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description ${
                        milestone.status === 'locked' ? 'mt-[4px]' : 'mt-[14px]'
                      }`}
                      style={{ width: milestone.subtitleWidth }}
                    >
                      {milestone.subtitle}
                    </p>

                    {milestone.expanded && (
                      <div className="mt-7 box-border flex h-[474px] w-[528px] max-w-full flex-col overflow-hidden rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-question-card-bg pt-[28px] shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                        <ul className="mx-5 flex w-[488px] max-w-[calc(100%-40px)] flex-col gap-4">
                          {MILESTONE_ACTIONS.map((action, actionIndex) => (
                            <li key={action.label} className="flex w-[488px] max-w-full flex-col gap-3">
                              <div className="box-border flex min-h-[44px] w-[488px] max-w-full shrink-0 items-center justify-between gap-3">
                                <div className="flex min-w-0 flex-col gap-0.5">
                                  <span className="w-[314px] max-w-full font-outfit text-[14px] font-medium leading-5 tracking-normal text-dash-text-heading">
                                    {action.label}
                                  </span>
                                  <p className="w-[314px] max-w-full font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-description">
                                    {action.meta.includes('Critical') ? (
                                      <>
                                        {action.meta.split('Critical')[0]}
                                        <span className="text-brand-green">Critical</span>
                                      </>
                                    ) : (
                                      action.meta
                                    )}
                                  </p>
                                </div>
                                <span className="relative h-5 w-5 shrink-0" aria-hidden>
                                  {action.done ? (
                                    <>
                                      <span
                                        className="absolute left-[1.88px] top-[1.88px] h-[16.25px] w-[16.25px] rounded-full"
                                        style={{
                                          background:
                                            'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                                        }}
                                      />
                                      <svg
                                        className="absolute left-1 top-1"
                                        width="12"
                                        height="12"
                                        viewBox="0 0 12 12"
                                        fill="none"
                                      >
                                        <path
                                          d="M2.5 6.2L4.8 8.5L9.5 3.5"
                                          stroke="#FFFFFF"
                                          strokeWidth="1.5"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        />
                                      </svg>
                                    </>
                                  ) : (
                                    <span className="absolute left-[1.88px] top-[1.88px] box-border h-[16.25px] w-[16.25px] rounded-full border border-solid border-dash-radio-outline" />
                                  )}
                                </span>
                              </div>
                              {actionIndex < MILESTONE_ACTIONS.length - 1 && (
                                <div
                                  className="ml-[-20px] h-0 w-[528px] max-w-[calc(100%+40px)] border-t-[0.67px] border-solid border-dash-card-divider"
                                  aria-hidden
                                />
                              )}
                            </li>
                          ))}
                        </ul>

                        <div className="mt-auto flex justify-center px-[18px] pb-[30px]">
                          <div className="box-border flex h-[62px] w-[492px] max-w-full items-center justify-between rounded-[15px] bg-dash-ai-badge-alt-bg pl-[14px] pr-[10px]">
                            <div className="flex items-center gap-[9px]">
                              <span className="relative flex h-[35px] w-[35px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-alt2-bg">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src="/images/trophy-xp-icon.png"
                                  alt=""
                                  className="h-[15.26px] w-[15.26px]"
                                  aria-hidden
                                />
                              </span>
                              <div className="flex min-w-0 flex-col justify-center leading-none">
                                <p className="flex h-6 w-[269px] max-w-full items-center font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                                  Complete all actions to finish this milestone
                                </p>
                                <div className="flex h-6 items-center gap-[11px]">
                                  <p className="flex h-6 w-[66px] items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-brand-green">
                                    + 150 XP
                                  </p>
                                  <p className="flex h-6 w-[118px] items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-brand-green">
                                    + 5% Progress
                                  </p>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCompleteMilestoneOpen(true)}
                              className="box-border flex h-[34px] w-[117px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-dash-primary-btn-bg px-[19.69px] transition-opacity hover:opacity-90"
                            >
                              <span className="flex h-6 w-[51px] items-center justify-center text-center font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright">
                                Review
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right column */}
          <div className="flex w-full flex-col gap-[52px]">
            {/* Skills Progress */}
            <section className="box-border h-[366px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[36px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                Skills Progress in Current Stage
              </h2>
              <div className="mt-6 flex flex-col gap-5">
                {SKILLS.map((skill) => (
                  <div
                    key={skill.label}
                    className={`min-h-[41.33px] w-full ${
                      skill.label === 'Technical Writing'
                        ? 'mt-4'
                        : skill.label === 'Ownership & Influence'
                          ? 'mt-4'
                          : ''
                    }`}
                  >
                    <div className="relative flex items-center">
                      <p className="font-outfit text-[15px] font-medium text-dash-text-heading">{skill.label}</p>
                      <p
                        className="absolute flex h-4 -translate-x-1/2 items-center"
                        style={{ left: `${skill.pct}%` }}
                      >
                        <span className="brand-gradient-text font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal">
                          {skill.value}
                        </span>
                      </p>
                    </div>
                    <div className="mt-[13px] h-[8px] w-full overflow-hidden rounded-[100px] bg-dash-badge-gray-bg">
                      <div
                        className="h-full rounded-[100px]"
                        style={{ width: `${skill.pct}%`, backgroundColor: skill.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Stage Lifter */}
            <section className="relative box-border h-[294px] w-full max-w-[669px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-decision-panel-bg px-[36px] py-[33px]">
              <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                Stage Lifter
              </h2>
              <div className="mt-5 flex items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/myra-smith-avatar.png"
                  alt="Myra Smith"
                  className="h-[99px] w-[99px] shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex h-[22px] w-[111px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-dash-text-heading">
                    Myra Smith
                  </p>
                  <p className="mt-[3px] flex h-[22px] w-[93px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                    Sr. PM, Google
                  </p>
                  <p className="mt-[7px] flex h-[22px] w-[93px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                    Specialises in:
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="inline-flex h-[25px] min-w-[105px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg px-3">
                      <span className="brand-gradient-text text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                        Product Strategy
                      </span>
                    </span>
                    <span className="inline-flex h-[25px] min-w-[105px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg px-3">
                      <span className="brand-gradient-text text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                        Leadership
                      </span>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="absolute right-[36px] top-[164px] flex h-[34px] w-[131px] items-center justify-center rounded-[12px] bg-white text-center font-outfit text-[16px] font-normal leading-6 text-dash-tab-active-text transition-opacity hover:opacity-90"
              >
                Book Session
              </button>
              <div
                className="mt-[24px] w-[calc(100%+36px)] border-t-[0.67px] border-dash-card-divider"
                aria-hidden
              />
              <div className="mt-[16px] flex items-center justify-between gap-4">
                <p className="flex h-[22px] w-[243px] max-w-full items-center font-outfit text-[15px] font-normal leading-5 tracking-normal text-dash-text-role">
                  Average Response Time
                </p>
                <p className="flex h-[22px] items-center justify-end text-right font-outfit text-[15px] font-medium leading-5 tracking-normal text-brand-green">
                  2 hours
                </p>
              </div>
            </section>

            {/* AI Insights */}
            <section className="box-border h-[234px] w-full rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-[36px] py-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
              <div
                className="inline-flex h-[36px] w-[150px] items-center justify-center gap-1.5 rounded-[100px] border border-transparent"
                style={{
                  backgroundImage:
                    'linear-gradient(#1A1A28, #1A1A28), linear-gradient(90deg, #6B38D4 0.71%, #BAA2FF 81.74%)',
                  backgroundOrigin: 'border-box',
                  backgroundClip: 'padding-box, border-box',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/ai-insights-sparkle-purple.png"
                  alt=""
                  className="h-[21px] w-[21px] shrink-0"
                  aria-hidden
                />
                <span className="flex h-[34px] items-center font-outfit text-[16px] font-semibold leading-5 tracking-normal text-dash-insight-purple">
                  AI Insights
                </span>
              </div>
              <p className="mt-[25px] min-h-[59px] w-[579px] max-w-full font-outfit text-[14px] font-light leading-6 tracking-normal text-dash-insight-body">
                Based on your services company background, we have skipped heavy RFC rituals. You
                will start with a lightweight one pager approach &amp; scale as you grow.
              </p>
              <div
                className="ml-[-32px] mt-[16px] w-[calc(100%+68px)] border-t-[0.67px] border-dash-card-divider"
                aria-hidden
              />
              <div className="mt-[24px] flex items-center justify-between gap-4">
                <p className="flex h-[22px] w-[243px] max-w-full items-center font-outfit text-[15px] font-normal leading-5 tracking-normal text-dash-text-role">
                  Time Saved
                </p>
                <p className="flex h-[22px] items-center justify-end text-right font-outfit text-[15px] font-medium leading-5 tracking-normal text-brand-green">
                  3 weeks
                </p>
              </div>
            </section>
          </div>
        </div>

        {/* Things that slow people down */}
        <section className="mt-[64px] box-border h-[241px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
          <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
            Things that slow people down
          </h2>
          <ul className="mt-[14px] flex min-h-[133px] w-full max-w-[1239px] flex-col">
            {[
              'Spending too much time on maintenance work instead of building high-impact projects.',
              'Not documenting your work or showcasing measurable outcomes, making your progress difficult to demonstrate.',
              'Learning too many topics at once instead of mastering the skills required for this milestone.',
              'Avoiding ownership opportunities because they feel outside your comfort zone.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span className="mt-[12.5px] h-[3px] w-[3px] shrink-0 rounded-full bg-dash-text-dimmer" aria-hidden />
                <p className="font-outfit text-[16px] font-normal leading-7 tracking-normal text-dash-text-dimmer">
                  {item}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
