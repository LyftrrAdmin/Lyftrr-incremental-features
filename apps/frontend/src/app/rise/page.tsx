'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const METRICS = [
  { label: 'Progress', value: '22%', icon: 'chart' as const },
  { label: 'Current Stage', value: '1/3', icon: 'clock' as const },
  { label: 'Next Milestone', value: 'Nov 2026', icon: 'target' as const },
  { label: 'Estimate Completion', value: '37 months', icon: 'calendar' as const },
] as const;

const STAGES = [
  {
    title: 'Stage 1 | Own a domain',
    subtitle: '12-18 months | 2 milestones | 6 actions',
    status: 'in_progress' as const,
    statusLabel: 'In progress (40%)',
    insight: 'We skipped “Learn Git Basics”- your skillset shows proficiency level 3',
  },
  {
    title: 'Stage 2 | Expand influence across teams',
    subtitle: '12-24 months | Decision point at month 20',
    status: 'upcoming' as const,
    statusLabel: 'Upcoming',
  },
  {
    title: 'Stage 3 | Secure the staff role',
    subtitle: '6-12 months | Unlocks after Stage 2 Milestone 1',
    status: 'locked' as const,
    statusLabel: 'Locked',
  },
] as const;

const MISSIONS = [
  {
    title: 'Mentor 2 Junior Developers',
    subtitle: 'Build leadership by guiding others',
    meta: '2 hrs | Product Strategy',
    focus: 'Leadership',
    icon: '/images/mission-mentor-icon.png',
    iconSize: 19.23,
  },
  {
    title: 'Complete TypeScript Deepdive',
    subtitle: 'Level up your technical depth',
    meta: '1 hr | Data Analysis',
    focus: 'Technical',
    icon: '/images/mission-code-icon.png',
    iconSize: 19.33,
  },
] as const;

const CAREER_STEPS = [
  { label: 'Current Role', role: 'Senior SWE', salary: '28 LPA', timing: null },
  { label: 'Stage 1', role: 'Lead SWE', salary: '34-38 LPA', timing: '8-10 months' },
  { label: 'Stage 2', role: 'Principal SWE', salary: '45-52 LPA', timing: '12-20 months' },
  { label: 'Target', role: 'Staff Engineer', salary: '55-65 LPA', timing: '36-48 months' },
] as const;

function MetricIcon({ icon }: { icon: (typeof METRICS)[number]['icon'] }) {
  switch (icon) {
    case 'chart':
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/images/metric-progress-icon.png"
          alt=""
          className="h-[22px] w-[22px] object-contain"
          aria-hidden
        />
      );
    case 'clock':
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/images/metric-stage-icon.png"
          alt=""
          className="h-[22px] w-[22px] object-contain"
          aria-hidden
        />
      );
    case 'target':
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/images/metric-milestone-icon.png"
          alt=""
          className="h-[22px] w-[22px] object-contain"
          aria-hidden
        />
      );
    case 'calendar':
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/images/metric-completion-icon.png"
          alt=""
          className="h-[22px] w-[22px] object-contain"
          aria-hidden
        />
      );
  }
}

function StageBadge({ status, label }: { status: (typeof STAGES)[number]['status']; label: string }) {
  if (status === 'in_progress') {
    return (
      <span className="inline-flex h-[26px] w-[133px] items-center justify-center rounded-[8.09px] bg-dash-badge-green-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-status-resolved">
        {label}
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-badge-gray-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-badge-gray-text">
      {label}
    </span>
  );
}

export default function RisePage() {
  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <DashboardTopBar />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[903px] top-[1112px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="animate-fade-up flex flex-col gap-4 pt-[53px] lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="flex h-7 w-[598px] max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-auth-text">
              Senior SWE → Staff Engineer
            </h1>
            <p className="mt-3 flex h-5 w-[839px] max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Started Feb 2026 | Vertical Growth | 3 Stages |&nbsp; On Track
            </p>
          </div>
          <Link
            href="/edit-roadmap"
            className="inline-flex h-[50px] w-[180px] shrink-0 items-center justify-center gap-[10px] rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-normal text-dash-view-profile-text transition-opacity hover:opacity-90"
            style={{
              backgroundImage:
                'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/edit-roadmap-icon.png"
              alt=""
              className="h-[16.82px] w-[16.82px] shrink-0 object-contain"
              aria-hidden
            />
            <span className="flex h-[13px] w-[102px] items-center justify-center whitespace-nowrap text-center leading-[13px]">
              Edit Roadmap
            </span>
          </Link>
        </header>

        {/* Metrics */}
        <div className="mt-[59px] grid grid-cols-2 gap-4 lg:grid-cols-4">
          {METRICS.map((metric) => (
            <div
              key={metric.label}
              className="dash-mission-gradient-bg flex h-[135px] flex-col justify-center gap-2 rounded-[30px] border-[0.5px] border-dash-calendar-muted px-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
            >
              <div className="flex h-[50.65px] items-center gap-[10px]">
                <span className="flex h-[50.65px] w-[50.65px] shrink-0 items-center justify-center rounded-full bg-dash-refer-icon-bg">
                  <MetricIcon icon={metric.icon} />
                </span>
                <p className="flex h-[15px] items-center whitespace-nowrap font-outfit text-[16px] font-medium leading-[14.31px] tracking-normal text-auth-text">
                  {metric.label}
                </p>
              </div>
              <p className="flex h-10 items-center whitespace-nowrap font-outfit text-[32px] font-medium leading-none tracking-normal text-auth-text">
                {metric.value}
              </p>
            </div>
          ))}
        </div>

        {/* Main grid */}
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[639fr_697fr] xl:gap-[54px]">
          {/* Left column */}
          <div className="flex flex-col gap-6">
            {/* Roadmap card — Figma 639×744, radius 40.46, #11161DB2 */}
            <section className="min-h-[744px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              {/* Continue Stage 1 — Figma 565×72, radius 13.49, gradient border */}
              <div
                className="flex h-[72px] w-full items-center justify-between gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent py-[16.18px] pl-[26.55px] pr-[26.54px]"
                style={{
                  backgroundImage:
                    'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                  backgroundOrigin: 'border-box',
                  backgroundClip: 'padding-box, border-box',
                }}
              >
                <div>
                  <h2 className="flex h-[33px] items-center whitespace-nowrap font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text">
                    Continue Stage 1
                  </h2>
                  <p className="-mt-1.5 flex h-5 w-[348px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    Pick up where you left off
                  </p>
                </div>
                <Link
                  href="/dashboardrise"
                  className="inline-flex h-[34px] w-[117px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-auth-btn py-3 pl-[19.69px] pr-[19.68px] font-outfit text-[16px] font-normal leading-6 text-dash-btn-text-bright transition-colors hover:bg-white hover:text-dash-tab-active-text"
                >
                  <span className="flex h-6 w-[60px] items-center justify-center whitespace-nowrap text-center">
                    Proceed
                  </span>
                </Link>
              </div>

              <div className="-mr-[37px] mt-[36px] h-0 w-[calc(100%+37px)] border-t-[0.67px] border-dash-card-divider" aria-hidden />

              {/* Your Roadmap */}
              <h2 className="mt-[35px] flex h-5 w-[395px] max-w-full items-center font-outfit text-[20px] font-semibold leading-[26.97px] tracking-normal text-auth-text">
                Your Roadmap
              </h2>

              <ol className="relative mt-6 min-h-[401px] w-full space-y-0">
                {STAGES.map((stage, index) => (
                  <li
                    key={stage.title}
                    className="relative flex gap-4 last:pb-0"
                    style={{ paddingBottom: index === 0 ? 51 : index === 1 ? 56 : 0 }}
                  >
                    {index < STAGES.length - 1 && (
                      <span
                        className="pointer-events-none absolute left-[26px] top-[61px] w-[2px]"
                        style={{ height: index === 0 ? 161 : 56 }}
                        aria-hidden
                      >
                        <svg
                          width="2"
                          height={index === 0 ? 161 : 56}
                          viewBox={`0 0 2 ${index === 0 ? 161 : 56}`}
                          fill="none"
                          className="block"
                        >
                          <line
                            x1="1"
                            y1="0"
                            x2="1"
                            y2={index === 0 ? 161 : 56}
                            stroke="#707374"
                            strokeWidth="2"
                            strokeDasharray="3 3"
                          />
                        </svg>
                      </span>
                    )}
                    <span
                      className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg"
                      aria-hidden
                    >
                      <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                        <defs>
                          <linearGradient
                            id={`rise-stage-ring-${index}`}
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
                          stroke={`url(#rise-stage-ring-${index})`}
                          strokeWidth="5"
                        />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="flex h-[22px] items-center whitespace-nowrap font-outfit text-[20px] font-medium leading-5 tracking-normal text-auth-text">
                          {stage.title}
                        </h3>
                        <StageBadge status={stage.status} label={stage.statusLabel} />
                      </div>
                      <p className="mt-[11px] flex h-[19px] items-center whitespace-nowrap font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
                        {stage.subtitle}
                      </p>

                      {stage.status === 'in_progress' && 'insight' in stage && stage.insight ? (
                        <div className="relative mt-4 min-h-[103px] w-full rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg p-4 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex h-[22px] w-[83px] items-center justify-center gap-1 rounded-[6px] border-[0.5px] border-transparent"
                              style={{
                                backgroundImage:
                                  'linear-gradient(#202732, #202732), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                                backgroundOrigin: 'border-box',
                                backgroundClip: 'padding-box, border-box',
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src="/images/ai-insights-sparkle.png"
                                alt=""
                                className="h-[12.88px] w-[12.88px] shrink-0 object-contain"
                                aria-hidden
                              />
                              <span className="brand-gradient-text flex h-5 w-[51px] items-center justify-center whitespace-nowrap font-outfit text-[10px] font-semibold leading-[12.27px] tracking-normal">
                                AI Insights
                              </span>
                            </span>
                          </div>
                          <p className="mt-[9px] w-[297px] max-w-full font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-body-muted">
                            {stage.insight}
                          </p>
                          <Link
                            href="/stage-details"
                            className="absolute bottom-[22px] right-[25px] inline-flex h-[34px] w-[117px] items-center justify-center gap-2 rounded-[12px] bg-auth-btn py-3 pl-[19.69px] pr-[19.68px] font-outfit text-[16px] font-normal leading-6 text-dash-btn-text-bright transition-colors hover:bg-white hover:text-dash-tab-active-text"
                          >
                            <span className="flex h-6 w-[85px] items-center justify-center whitespace-nowrap text-center">
                              Open Stage
                            </span>
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>

              <div className="-mr-[37px] mt-[22px] h-0 w-[calc(100%+37px)] border-t-[0.67px] border-dash-card-divider" aria-hidden />

              <Link
                href="/dashboardrise"
                className="mx-auto mt-[33px] flex h-[34px] w-[438px] max-w-full items-center justify-center text-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green underline transition-opacity hover:opacity-80"
              >
                View All Stages &amp; Milestones
              </Link>
            </section>

            {/* Monthly Pulse Checkin — Figma 639×419, radius 40.46 */}
            <section className="min-h-[419px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="mt-2 flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[30px] font-semibold leading-5 tracking-normal text-auth-text">
                Monthly Pulse Checkin Due
              </h2>
              <p className="flex h-[34px] w-[463px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                3 quick questions! Keep your roadmap honest &amp; personalised
              </p>
              <div className="mt-[30px] min-h-[127px] w-full rounded-[15px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg px-6 py-5 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/pulse-avatars.png"
                    alt=""
                    className="h-[39.89px] w-[130.31px] shrink-0 object-contain"
                    aria-hidden
                  />
                  <p className="brand-gradient-text flex h-[39px] w-[378px] max-w-full items-center whitespace-nowrap font-outfit text-[20px] font-semibold leading-[26.59px] tracking-normal">
                    50+ risers did their pulse checkin today!
                  </p>
                </div>
                <p className="mt-2 flex h-[34px] w-[463px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                  It only takes 2 minutes of your day!
                </p>
              </div>
              <button
                type="button"
                className="mt-[39px] flex h-[50px] w-full items-center justify-center gap-[10px] rounded-[10px] bg-auth-btn px-5 py-3 font-outfit text-[16px] font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
              >
                <span className="flex h-[13px] w-[132px] items-center justify-center whitespace-nowrap text-center leading-[13px]">
                  Take Pulse (2 mins)
                </span>
              </button>
            </section>
          </div>

          {/* Right column */}
          <div className="flex flex-col gap-6">
            {/* This Week's Missions — Figma 669×412, radius 40.46 */}
            <section className="min-h-[412px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-auth-text">
                This Week&rsquo;s Missions
              </h2>
              <p className="flex h-[34px] w-[191px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                Refreshes on Monday
              </p>
              <div className="mt-5 flex flex-col gap-4">
                {MISSIONS.map((mission, missionIndex) => (
                  <Fragment key={mission.title}>
                    {missionIndex > 0 && (
                      <div
                        className="w-[calc(100%+37px)] border-t-[0.67px] border-dash-card-divider"
                        aria-hidden
                      />
                    )}
                  <div className="flex items-start gap-4 rounded-[20px] px-4 py-4">
                    <span className="-mt-[5px] flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[11.54px] bg-dash-icon-bg">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={mission.icon}
                        alt=""
                        style={{ width: mission.iconSize, height: mission.iconSize }}
                        aria-hidden
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex h-[29px] max-w-full items-center font-outfit text-[20px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                        {mission.title}
                      </p>
                      <p className="flex h-[29px] w-[244px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body">
                        {mission.subtitle}
                      </p>
                      <p className="flex h-[29px] w-[244px] max-w-full items-center">
                        <span className="brand-gradient-text font-outfit text-[16px] font-medium leading-5 tracking-normal">
                          {mission.meta}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      className="flex h-[34px] w-[117px] shrink-0 items-center justify-center self-end rounded-[12px] bg-auth-btn font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright transition-opacity hover:opacity-90"
                    >
                      View Details
                    </button>
                  </div>
                  </Fragment>
                ))}
              </div>
            </section>

            {/* Need Guidance? */}
            <section className="min-h-[196px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-decision-panel-bg px-[36px] py-[34px]">
              <div className="h-[68px] w-[463px] max-w-full">
                <h2 className="font-outfit text-[20px] font-semibold text-auth-text">Need Guidance?</h2>
                <p className="mt-2 font-outfit text-[14px] leading-relaxed text-dash-text-role">
                  Connect with an expert lifter who&apos;s been where you are.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/guidance-avatars.png"
                  alt=""
                  className="h-[30px] w-[98px]"
                  aria-hidden
                />
                <p className="flex h-[29px] w-[170px] max-w-full items-center">
                  <span className="brand-gradient-text font-outfit text-[16px] font-semibold leading-5 tracking-normal">
                    600+ lifters
                  </span>
                </p>
                <Link
                  href="/connect-lifter"
                  className="ml-auto flex h-[34px] w-[200px] shrink-0 items-center justify-center rounded-[12px] bg-auth-btn font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright transition-opacity hover:opacity-90"
                >
                  Find a matching Lifter
                </Link>
              </div>
            </section>

            {/* Career Outlook */}
            <section className="min-h-[520px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[36px] pb-[36px] pt-[43px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="flex h-5 w-[417px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-dash-text-heading">
                Career Outlook &amp; Earning Value Unlocked
              </h2>
              <ol className="relative mt-[43px] min-h-[355px] w-full max-w-[587.5px]">
                {CAREER_STEPS.map((step, index) => (
                  <li key={step.label} className="relative flex gap-4 pb-[46px] last:pb-0">
                    {index < CAREER_STEPS.length - 1 && (
                      <span
                        className="pointer-events-none absolute left-[27.5px] top-[61px] h-[34px] w-[2px]"
                        aria-hidden
                      >
                        <svg width="2" height="34" viewBox="0 0 2 34" fill="none" className="block">
                          <line
                            x1="1"
                            y1="0"
                            x2="1"
                            y2="34"
                            stroke="#707374"
                            strokeWidth="2"
                            strokeDasharray="3 3"
                          />
                        </svg>
                      </span>
                    )}
                    <span
                      className="relative z-10 flex h-[54.43px] w-[57.41px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg"
                      aria-hidden
                    >
                      <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                        <defs>
                          <linearGradient
                            id={`career-step-ring-${index}`}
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
                          stroke={`url(#career-step-ring-${index})`}
                          strokeWidth="5"
                        />
                      </svg>
                    </span>
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                      <div>
                        <p className="flex h-[22px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-dash-text-heading">
                          {step.label}
                          {step.timing ? ` (${step.timing})` : ''}
                        </p>
                        <p className="mt-[11px] flex h-[19px] max-w-full items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
                          {step.role}
                        </p>
                      </div>
                      <p className="flex h-[22px] shrink-0 items-center">
                        <span className="brand-gradient-text font-outfit text-[18px] font-medium leading-5 tracking-normal">
                          {step.salary}
                        </span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
