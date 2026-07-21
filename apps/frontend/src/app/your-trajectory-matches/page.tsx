'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

type SourceBadge = 'curated' | 'ai';

type InfoBox =
  | { kind: 'aiImpact'; level: string; body: string }
  | { kind: 'salaryDip'; title: string; body: string };

type TrajectoryMatch = {
  option: string;
  fitPct: number;
  source: SourceBadge;
  title: string;
  titleWidth: number;
  subtitleWidth: number;
  subtitle: ReactNode;
  salary: string;
  timeline: string;
  difficulty: string;
  stages: string;
  reasons: string[];
  info: InfoBox;
};

const MATCHES: TrajectoryMatch[] = [
  {
    option: 'Option A',
    fitPct: 94,
    source: 'curated',
    title: 'Senior SWE → Staff Engineer',
    titleWidth: 273,
    subtitleWidth: 237,
    subtitle: 'Vertical growth · same track',
    salary: 'Typ 2.0–2.5x',
    timeline: 'Typ 24–26 months',
    difficulty: 'Moderate',
    stages: '3',
    reasons: ['Strong Backend Skills', 'System Design Strength', 'Leadership Potential'],
    info: {
      kind: 'aiImpact',
      level: 'Low',
      body: 'This is role resilient. AI tools to adopt are listed inside.',
    },
  },
  {
    option: 'Option B',
    fitPct: 87,
    source: 'curated',
    title: 'Senior SWE → Staff Engineer',
    titleWidth: 273,
    subtitleWidth: 237,
    subtitle: 'Vertical · people track',
    salary: 'Typ 2.0–2.5x',
    timeline: 'Typ 24–26 months',
    difficulty: 'Moderate',
    stages: '3',
    reasons: ['People Leadership', 'Cross Functional Impact', 'Strategic Thinking'],
    info: {
      kind: 'aiImpact',
      level: 'Low',
      body: 'This is role resilient. AI tools to adopt are listed inside.',
    },
  },
  {
    option: 'Option C',
    fitPct: 94,
    source: 'ai',
    title: 'Senior SWE → Engineering Manager',
    titleWidth: 320,
    subtitleWidth: 372,
    subtitle: (
      <>
        Career switch via bridge role:{' '}
        <span className="text-brand-green">Technical PM</span>
      </>
    ),
    salary: 'Typ 2.0–2.5x',
    timeline: 'Typ 24–26 months',
    difficulty: 'Moderate',
    stages: '3',
    reasons: ['Strong Backend Skills', 'System Design Strength', 'Leadership Potential'],
    info: {
      kind: 'salaryDip',
      title: 'Salary Dip Risk',
      body: 'Possible dip for 6–8 months.',
    },
  },
];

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

function ReasonTag({ label, width }: { label: string; width?: number }) {
  return (
    <span
      className="inline-flex h-[25px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg px-[11px]"
      style={width ? { width } : undefined}
    >
      <span className="brand-gradient-text flex h-[21px] items-center justify-center whitespace-nowrap text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
        {label}
      </span>
    </span>
  );
}

function StatCell({
  label,
  value,
  labelWidth,
  valueWidth,
}: {
  label: string;
  value: string;
  labelWidth?: number;
  valueWidth?: number;
}) {
  return (
    <div className="min-w-0">
      <p
        className="flex h-5 items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role"
        style={labelWidth ? { width: labelWidth } : undefined}
      >
        {label}
      </p>
      <p
        className="mt-[3px] flex h-[26px] items-center whitespace-nowrap font-outfit text-[16px] font-light leading-[26.97px] tracking-normal text-auth-text"
        style={valueWidth ? { width: valueWidth } : undefined}
      >
        {value}
      </p>
    </div>
  );
}

function TrajectoryCard({ match, index }: { match: TrajectoryMatch; index: number }) {
  return (
    <article
      className="relative flex h-[624px] w-full min-w-0 animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[26px] pb-5 pt-[34px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]"
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <div className="relative h-[26px]">
        <span className="absolute left-0 top-0 flex h-[26px] w-[149px] items-center font-outfit text-[16px] font-light leading-[26.97px] tracking-normal text-brand-green">
          {match.option}
        </span>
        <span className="absolute left-[71px] top-0 inline-flex h-[26px] w-[102px] items-center justify-center rounded-[8.09px] border-[1.35px] border-dash-match-badge-bg bg-dash-match-badge-bg">
          <span className="flex h-[17px] w-[89px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-[#C3C1C1]">
            {match.fitPct}% Profile Fit
          </span>
        </span>
        <div className="absolute right-0 top-0">
          <SourceBadgePill source={match.source} />
        </div>
      </div>

      <h2
        className="mt-[6px] flex h-[26px] max-w-full items-center font-outfit text-[18px] font-medium leading-[26.97px] tracking-normal text-auth-text"
        style={{ width: match.titleWidth }}
      >
        {match.title}
      </h2>
      <p
        className="mt-[3px] flex h-5 max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role"
        style={{ width: match.subtitleWidth }}
      >
        {match.subtitle}
      </p>

      <div
        className="mt-[17px] h-0 w-full border-t-[0.67px] border-dash-card-divider"
        aria-hidden
      />

      <div className="mt-[18px] grid grid-cols-2 gap-y-[18px]">
        <StatCell label="Salary" value={match.salary} labelWidth={49} valueWidth={90} />
        <StatCell label="Timeline" value={match.timeline} labelWidth={80} valueWidth={137} />
        <StatCell label="Difficulty" value={match.difficulty} labelWidth={78} valueWidth={90} />
        <StatCell label="Stages" value={match.stages} labelWidth={80} valueWidth={137} />
      </div>

      <div
        className="mt-[23px] h-0 w-full border-t-[0.67px] border-dash-card-divider"
        aria-hidden
      />

      <div className="mt-[18px]">
        <p className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
          The reason this fits you
        </p>
        <div className="mt-[12px] flex flex-wrap gap-2">
          {match.reasons.map((reason) => (
            <ReasonTag
              key={reason}
              label={reason}
              width={reason === 'Strong Backend Skills' ? 141 : undefined}
            />
          ))}
        </div>
      </div>

      <div
        className={`${match.option === 'Option B' ? 'mt-[72px]' : 'mt-[40px]'} flex h-[72px] w-full flex-col justify-start gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent pb-[16.18px] pl-[26.55px] pr-[26.54px] pt-1.5`}
        style={{
          backgroundImage:
            'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
          backgroundOrigin: 'border-box',
          backgroundClip: 'padding-box, border-box',
        }}
      >
        {match.info.kind === 'aiImpact' ? (
          <>
            <p className="flex h-[33px] w-[106px] items-center justify-center text-center font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text whitespace-nowrap">
              AI Impact: {match.info.level}
            </p>
            <p className="-mt-3 flex h-5 w-[348px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
              {match.info.body}
            </p>
          </>
        ) : (
          <>
            <p className="flex h-[33px] items-center font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text whitespace-nowrap">
              {match.info.title}
            </p>
            <p className="-mt-3 flex h-5 w-[348px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
              {match.info.body}
            </p>
          </>
        )}
      </div>

      <Link
        href="/trajectory-detail"
        className="group mt-[31px] flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-auth-btn px-5 py-3 transition-colors hover:bg-white"
      >
        <span className="flex h-[13px] w-[110px] items-center justify-center whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
          View All Details
        </span>
      </Link>
    </article>
  );
}

export default function YourTrajectoryMatchesPage() {
  return (
    <div className="relative min-h-[993px] bg-dash-header-bg">
      <DashboardTopBar />

      {/* Ambient shades — Figma */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-[#063142] opacity-100 blur-[160px]" />
        {/* 553×553 @ -65×726, #33434A */}
        <div className="absolute left-[-65px] top-[726px] h-[553px] w-[553px] rounded-full bg-[#33434A] opacity-100 blur-[160px]" />
      </div>

      {/* Same horizontal layout as DashboardTopBar: max-w-[1600px] + px-4/6/8 */}
      <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up pt-[53px]">
          <h1 className="flex h-7 max-w-full items-center overflow-visible font-outfit text-[30px] font-semibold leading-[60px] tracking-normal text-white">
            Your Trajectory Matches
          </h1>
          <p className="mt-3 flex h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
            Based on your profile, skills and goals
          </p>
        </header>

        <main className="pb-16 pt-10">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {MATCHES.map((match, index) => (
              <TrajectoryCard key={match.option} match={match} index={index} />
            ))}
          </div>
        </main>

        <Link
          href="/trajectory/refine"
          className="mx-auto mb-10 flex h-[34px] w-full max-w-[438px] animate-fade-up items-center justify-center text-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green underline transition-opacity hover:opacity-80"
          style={{ animationDelay: '280ms' }}
        >
          None of these fit. Refine Inputs
        </Link>
      </div>
    </div>
  );
}
