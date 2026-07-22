'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const MILESTONE_ACTIONS = [
  { label: "Read 'Designing Data-Intensive Applications'", done: true },
  { label: 'Get Feedback from 2+ senior engineers', done: true },
  { label: 'Write your first RFC / technical design doc', done: false },
  { label: 'Address feedback & iterate', done: false },
  { label: 'Got RFC approved and share with team', done: false },
] as const;

const MILESTONES = [
  {
    title: 'Author & Drive Adoption of 2+ RFCs',
    subtitle: '12-18 months | 2 milestones | 6 actions',
    status: 'in_progress' as const,
    statusLabel: 'In progress (40%)',
    expanded: true,
  },
  {
    title: 'Measurable improvement in your owned system',
    subtitle: 'Target: April 2027',
    status: 'upcoming' as const,
    statusLabel: 'Upcoming',
    expanded: false,
  },
  {
    title: 'Consistent impact & recognition',
    subtitle: 'Unlocks after milestone 2',
    status: 'locked' as const,
    statusLabel: 'Locked',
    expanded: false,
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
      <span className="inline-flex h-[26px] items-center justify-center rounded-[8.09px] bg-[#162820] px-3 font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-[#06CA58]">
        {label}
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-[#261D48] font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-[#E5BEFB]">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-[#1D2530] font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-[#555656]">
      {label}
    </span>
  );
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
      <circle cx="10" cy="10" r="9" stroke="#16F3A2" strokeWidth="1.5" />
      <path
        d="M6 10.2l2.4 2.4L14 7.2"
        stroke="#16F3A2"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EmptyCircleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
      <circle cx="10" cy="10" r="9" stroke="#555656" strokeWidth="1.5" />
    </svg>
  );
}

export default function StageDetailsPage() {
  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <DashboardTopBar />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-[#063142] opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-[#33434A] opacity-100 blur-[160px]" />
        <div className="absolute left-[903px] top-[1112px] h-[765px] w-[765px] rounded-full bg-[#33434A] opacity-100 blur-[160px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="animate-fade-up flex flex-col gap-4 pt-[53px] lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-[#7F7F7F]">
              Stage 1 of 3
            </p>
            <h1 className="mt-3 flex h-7 max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-[#DDDDDD]">
              Own a domain, build technical depth
            </h1>
            <p className="mt-3 flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-[#7F7F7F]">
              12-18 months | 2 milestones | Target Completion: Aug 2027
            </p>
          </div>
          <Link
            href="/rise"
            className="inline-flex h-[50px] w-[180px] shrink-0 items-center justify-center gap-[10px] rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-normal text-[#BCBCBC] transition-opacity hover:opacity-90"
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
          className="relative mt-[40px] grid min-h-[255px] grid-cols-1 rounded-[40px] lg:grid-cols-[657px_1fr]"
          style={{ background: 'linear-gradient(90deg, #011E28 0%, #00333D 100%)' }}
        >
          <div
            className="pointer-events-none absolute left-[657px] top-[34px] hidden h-[190px] border-l-[0.67px] border-[#494949] lg:block"
            aria-hidden
          />
          <section className="py-7 pl-[48px] pr-8">
            <h2 className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-[#DDDDDD]">
              Stage Progress
            </h2>
            <div className="mt-4 flex w-full max-w-[566px] items-end justify-between gap-4">
              <p className="flex h-[34px] w-[177px] max-w-full items-center font-outfit text-[40px] font-semibold capitalize leading-4 tracking-normal text-[#DDDDDD]">
                50%
              </p>
              <p className="flex h-4 w-[177px] items-center justify-end text-right font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-[#DDDDDD]">
                4/10 actions Completed
              </p>
            </div>
            <div className="mt-[17px] h-[11px] w-full max-w-[566px] overflow-hidden rounded-[100px] bg-[#262E3A]">
              <div
                className="h-full w-[52.9%] rounded-[100px]"
                style={{ background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)' }}
              />
            </div>
            <div className="mt-[33px] flex h-[29px] w-full max-w-[566px] items-center justify-center rounded-[6px] bg-[#1D232B]">
              <p className="brand-gradient-text flex h-[21px] w-[354px] max-w-full items-center justify-center text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                Keep going! You are on great track.
              </p>
            </div>
          </section>

          <section className="py-7 pl-[38px] pr-[48px]">
            <p className="flex h-4 w-[105px] max-w-full items-center font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-[#16F3A2]">
              Next Milestone
            </p>
            <div className="mt-[21px] flex items-end justify-between gap-4">
              <div className="h-[65px] w-[424px] max-w-full">
                <h2 className="flex h-[34px] w-[232px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-[#DDDDDD]">
                  Write your first RFC
                </h2>
                <p className="mt-[5px] flex items-center gap-2 whitespace-nowrap font-outfit text-[14px] leading-5 text-[#8E8E8E]">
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
                className="flex h-[34px] w-[117px] shrink-0 items-center justify-center rounded-[12px] bg-white text-center font-outfit text-[16px] font-normal leading-6 text-[#1D1D1D] transition-opacity hover:opacity-90"
              >
                Start Now
              </button>
            </div>
            <div className="mt-6 flex min-h-[44px] w-full max-w-[634px] items-center gap-3 rounded-[15px] bg-[#0C3D48] py-1 pl-[19px] pr-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/why-matters-icon.png"
                alt=""
                className="h-[29.31px] w-[29.31px] shrink-0"
                aria-hidden
              />
              <div className="min-w-0">
                <p className="flex h-6 max-w-full items-center font-outfit text-[14px] font-normal leading-5 tracking-normal text-[#DDDDDD]">
                  Why this matters
                </p>
                <p className="flex h-6 max-w-full items-center font-outfit text-[12px] font-light leading-5 tracking-normal text-[#848484]">
                  RFCs show ownership &amp; influence technical direction- key for Staff Level
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Main two-column layout */}
        <div className="mt-[36px] grid min-h-[964px] grid-cols-1 gap-6 lg:grid-cols-[639px_1fr] lg:gap-[54px]">
          {/* Left: Your Milestones */}
          <section className="min-h-[976px] rounded-[40.46px] border-[0.67px] border-[#1E2227] bg-[#11161DB2] px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
            <h2 className="font-outfit text-[24px] font-semibold leading-5 text-auth-text">
              Your Milestones
            </h2>

            <div className="mt-8 flex flex-col">
              {MILESTONES.map((milestone, index) => (
                <div key={milestone.title} className="relative flex gap-4 pb-8 last:pb-0">
                  {index < MILESTONES.length - 1 && (
                    <span
                      className="pointer-events-none absolute left-[26px] top-[61px] w-[2px]"
                      style={{ height: milestone.expanded ? 560 : 56 }}
                      aria-hidden
                    >
                      <svg
                        width="2"
                        height={milestone.expanded ? 560 : 56}
                        viewBox={`0 0 2 ${milestone.expanded ? 560 : 56}`}
                        fill="none"
                        className="block"
                      >
                        <line
                          x1="1"
                          y1="0"
                          x2="1"
                          y2={milestone.expanded ? 560 : 56}
                          stroke="#707374"
                          strokeWidth="2"
                          strokeDasharray="3 3"
                        />
                      </svg>
                    </span>
                  )}

                  <span className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-[#1D3237]">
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
                        opacity={milestone.status === 'locked' ? 0.35 : 1}
                      />
                    </svg>
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3
                        className={
                          milestone.expanded
                            ? 'flex min-h-[51px] w-[259px] max-w-full items-center font-outfit text-[20px] font-medium leading-[27px] tracking-normal text-[#DDDDDD]'
                            : 'flex min-h-[22px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-[#DDDDDD]'
                        }
                      >
                        {milestone.title}
                      </h3>
                      <MilestoneBadge status={milestone.status} label={milestone.statusLabel} />
                    </div>
                    <p className="mt-[11px] flex h-[19px] max-w-full items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-[#B8B5B5]">
                      {milestone.subtitle}
                    </p>

                    {milestone.expanded && (
                      <div className="mt-5">
                        <ul className="flex flex-col gap-3">
                          {MILESTONE_ACTIONS.map((action) => (
                            <li key={action.label} className="flex items-center gap-3">
                              {action.done ? <CheckIcon /> : <EmptyCircleIcon />}
                              <span
                                className={`font-outfit text-[15px] leading-5 ${
                                  action.done ? 'text-[#8E8E8E] line-through' : 'text-[#DDDDDD]'
                                }`}
                              >
                                {action.label}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="mt-5 flex h-[80px] w-full max-w-[525px] items-center justify-between gap-4 rounded-[13.49px] bg-[#232C3A] px-5">
                          <p className="font-outfit text-[14px] font-medium text-[#16F3A2]">
                            +150 XP + 5% Progress
                          </p>
                          <button
                            type="button"
                            className="flex h-[34px] w-[117px] items-center justify-center rounded-[12px] bg-auth-btn font-outfit text-[16px] font-normal leading-6 text-[#FDFFFF] transition-opacity hover:opacity-90"
                          >
                            Review
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right column */}
          <div className="flex flex-col gap-[41px]">
            {/* Skills Progress */}
            <section className="mb-[10px] min-h-[324px] rounded-[40.46px] border-[0.67px] border-[#1E2227] bg-[#11161DB2] px-[36px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-[#DDDDDD]">
                Skills Progress in Current Stage
              </h2>
              <div className="mt-6 flex flex-col gap-5">
                {SKILLS.map((skill) => (
                  <div key={skill.label} className="min-h-[41.33px] w-full max-w-[608px]">
                    <div className="relative flex items-center">
                      <p className="font-outfit text-[15px] font-medium text-[#DDDDDD]">{skill.label}</p>
                      <p
                        className="absolute flex h-4 -translate-x-1/2 items-center"
                        style={{ left: `${skill.pct}%` }}
                      >
                        <span className="brand-gradient-text font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal">
                          {skill.value}
                        </span>
                      </p>
                    </div>
                    <div className="mt-[13px] h-[8px] w-full overflow-hidden rounded-[100px] bg-[#1D2530]">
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
            <section className="relative min-h-[294px] rounded-[40.46px] border-[0.67px] border-[#1E2227] bg-[#62656933] px-[36px] py-[33px]">
              <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-[#DDDDDD]">
                Stage Lifter
              </h2>
              <div className="mt-5 flex items-start gap-4">
                <span className="flex h-[99px] w-[99px] shrink-0 items-center justify-center rounded-full bg-[#1D3237] font-outfit text-[28px] font-medium text-[#DDDDDD]">
                  MS
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex h-[22px] w-[111px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-[#DDDDDD]">
                    Myra Smith
                  </p>
                  <p className="mt-[3px] flex h-[22px] w-[93px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-[#868686]">
                    Sr. PM, Google
                  </p>
                  <p className="mt-[7px] flex h-[22px] w-[93px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-[#868686]">
                    Specialises in:
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="inline-flex h-[25px] min-w-[105px] items-center justify-center rounded-[6px] bg-[#1D232B] px-3">
                      <span className="brand-gradient-text text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                        Product Strategy
                      </span>
                    </span>
                    <span className="inline-flex h-[25px] min-w-[105px] items-center justify-center rounded-[6px] bg-[#1D232B] px-3">
                      <span className="brand-gradient-text text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                        Leadership
                      </span>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="absolute right-[36px] top-[164px] flex h-[34px] w-[131px] items-center justify-center rounded-[12px] bg-white text-center font-outfit text-[16px] font-normal leading-6 text-[#1D1D1D] transition-opacity hover:opacity-90"
              >
                Book Session
              </button>
              <div
                className="mt-[24px] w-[calc(100%+36px)] border-t-[0.67px] border-[#494949]"
                aria-hidden
              />
              <div className="mt-[16px] flex items-center justify-between gap-4">
                <p className="flex h-[22px] w-[243px] max-w-full items-center font-outfit text-[15px] font-normal leading-5 tracking-normal text-[#868686]">
                  Average Response Time
                </p>
                <p className="flex h-[22px] items-center justify-end text-right font-outfit text-[15px] font-medium leading-5 tracking-normal text-[#16F3A2]">
                  2 hours
                </p>
              </div>
            </section>

            {/* AI Insights */}
            <section className="mt-auto min-h-[254px] rounded-[30px] border-[0.5px] border-[#5B5B5B] bg-[#12171E] px-[36px] py-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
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
                <span className="flex h-[34px] items-center font-outfit text-[16px] font-semibold leading-5 tracking-normal text-[#8774DC]">
                  AI Insights
                </span>
              </div>
              <p className="mt-[25px] min-h-[59px] w-[579px] max-w-full font-outfit text-[14px] font-light leading-6 tracking-normal text-[#9A9898]">
                Based on your services company background, we have skipped heavy RFC rituals. You
                will start with a lightweight one pager approach &amp; scale as you grow.
              </p>
              <div
                className="ml-[-32px] mt-[16px] w-[calc(100%+68px)] border-t-[0.67px] border-[#494949]"
                aria-hidden
              />
              <div className="mt-[24px] flex items-center justify-between gap-4">
                <p className="flex h-[22px] w-[243px] max-w-full items-center font-outfit text-[15px] font-normal leading-5 tracking-normal text-[#868686]">
                  Time Saved
                </p>
                <p className="flex h-[22px] items-center justify-end text-right font-outfit text-[15px] font-medium leading-5 tracking-normal text-[#16F3A2]">
                  3 weeks
                </p>
              </div>
            </section>
          </div>
        </div>

        {/* Things that slow people down */}
        <section className="mt-[57px] min-h-[241px] rounded-[40.46px] border-[0.67px] border-[#1E2227] bg-[#11161DB2] px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
          <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-[#DDDDDD]">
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
                <span className="mt-[12.5px] h-[3px] w-[3px] shrink-0 rounded-full bg-[#6E6E6E]" aria-hidden />
                <p className="font-outfit text-[16px] font-normal leading-7 tracking-normal text-[#6E6E6E]">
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
