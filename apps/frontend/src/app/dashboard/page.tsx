'use client';

import Link from 'next/link';
import { useAuth, useUser } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const WEEKLY_ACTIONS = [
  { done: true, emoji: '✅', label: 'Complete SQL Basics Module', className: 'text-accent-green' },
  { done: false, emoji: '📖', label: "Read 'Inspired' Chapter 5–8", className: 'text-text-secondary' },
  { done: false, emoji: '🖋️', label: 'Practice A/B test design exercise', className: 'text-text-secondary' },
  { done: false, emoji: '🗓️', label: 'Schedule session with Data PM Lifter', className: 'text-text-secondary' },
];

const SKILLS = [
  { name: 'Product Strategy', pct: 72, color: 'bg-accent-cyan' },
  { name: 'SQL & Data Analysis', pct: 45, color: 'bg-blue-500' },
  { name: 'Stakeholder Mgmt', pct: 60, color: 'bg-accent-purple' },
];

const LIFTERS = [
  {
    initials: 'AK',
    name: 'Arun Kumar',
    title: 'Sr. PM, Google',
    match: 94,
    initialsColor: 'text-accent-gold',
    starFill: 5,
    profileHref: '/lifter/arun-kumar',
  },
  { initials: 'MS', name: 'Meera Shah', title: 'Dir.product,Razorpay', match: 91, initialsColor: 'text-accent-gold', starFill: 5 },
  { initials: 'VP', name: 'Vikram Patel', title: 'PM Lead,Phonepe', match: 88, initialsColor: 'text-accent-gold', starFill: 5 },
];

function formatHeaderDate() {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" aria-hidden>
      <path
        d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z"
        className={filled ? 'fill-accent-gold' : 'fill-none stroke-accent-gold'}
        strokeWidth={filled ? 0 : 1.25}
      />
    </svg>
  );
}

function StarRating({ starFill = 5, className = '' }: { starFill?: number; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${className}`.trim()}
      aria-label={`${starFill} out of 5 stars`}
    >
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < starFill} />
      ))}
    </span>
  );
}

export default function DashboardPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const firstName = user?.firstName ?? 'Priya';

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
        <p className="text-sm text-text-secondary">Sign in to view your dashboard.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-7">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Welcome back, {firstName} 👋
        </h1>
        <p className="mt-0.5 text-sm text-text-secondary">
          {formatHeaderDate()} · Rise Plan
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3">
        {/* My Trajectory */}
        <section className="rounded-card border border-[#4ECDC4] bg-[#2D2D30] p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#4ECDC4]">My Trajectory</h2>
            <Link href="/rise" className="text-xs font-medium text-accent-cyan hover:underline">
              View Full →
            </Link>
          </div>
          <p className="text-base font-bold text-text-primary">Product Manager → Senior PM</p>
          <p className="mt-0.5 text-xs text-text-secondary">Stage 2 of 4 — Data-Driven PM</p>
          <div className="mt-2">
            
            <div className="h-1.5 overflow-hidden rounded-md bg-[#3A3A3D]">
              <div className="h-full w-[42%] rounded-md bg-accent-cyan" />
            </div>
          </div>


          <div className="mt-1.5 mb-0.5 flex justify-between text-xs text-text-muted">
              <span>42% complete</span>
            </div>
          <p className="mt-1 text-sm font-medium text-accent-gold">
            Value Unlocked ₹1.2L of ₹16L
          </p>
        </section>

        {/* This Week's Actions */}
        <section className="rounded-card border border-white/[0.06] bg-[#2D2D30] p-4">
          <div className="mb-2 flex items-start justify-between">
            <h2 className="text-sm font-semibold text-text-primary">This Week&apos;s Actions</h2>
            <span className="text-xs text-text-muted">Refreshes Monday</span>
          </div>
          <ul className="space-y-1.5">
            {WEEKLY_ACTIONS.map((action) => (
              <li key={action.label} className={`flex items-start gap-2 text-sm ${action.className}`}>
                <span aria-hidden>{action.emoji}</span>
                <span>{action.label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Skill Progress */}
        <section className="rounded-card border border-white/[0.06] bg-[#2D2D30] p-4">
          <h2 className="mb-2 text-sm font-semibold text-text-primary">
            Skill Progress — Top 3 Skills
          </h2>
          <ul className="space-y-2">
            {SKILLS.map((skill) => (
              <li
                key={skill.name}
                className={
                  skill.name === 'SQL & Data Analysis'
                    ? 'mt-3'
                    : skill.name === 'Stakeholder Mgmt'
                      ? 'mt-3'
                      : ''
                }
              >
                <div className="mb-0.5  flex justify-between text-sm">
                  <span className="text-xs text-text-primary">{skill.name}</span>
                  <span
                    className={`mr-3 tabular-nums ${
                      skill.pct === 72
                        ? 'text-xs text-accent-cyan'
                        : skill.pct === 45
                          ? 'text-xs text-blue-500'
                          : skill.pct === 60
                            ? 'text-xs text-accent-purple'
                            : 'text-text-secondary'
                    }`}
                  >
                    {skill.pct}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-md bg-[#3A3A3D]">
                  <div
                    className={`h-full rounded-md ${skill.color}`}
                    style={{ width: `${skill.pct}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Pulse Insight */}
        <section className="rounded-card border border-accent-purple/40 bg-[#2D2D30] p-4">
          <div className="mb-1.5 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-accent-purple"><span aria-hidden>⚡</span>Pulse Insights</p>
              <h2 className="mt-1 flex items-center gap-2 text-sm font-semibold text-text-primary">
                
                AI Product Hiring Up 34% in Bangalore
              </h2>
            </div>
            <span className="shrink-0 text-xs text-text-muted">3/week on Rise plan</span>
          </div>
          <p className="text-xs leading-snug text-text-secondary">
            Companies like Flipkart, PhonePe, and Razorpay are actively hiring PMs with AI/ML product experience.
            Aligns with your trajectory -building data skills now positions you well.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Badge variant="green" className="px-3 py-1.5">
              Industry Trend
            </Badge>
            <Badge variant="cyan" className="px-3 py-1.5">
              Relevant to You
            </Badge>
          </div>
        </section>
      </div>

      {/* Recommended Lifters */}
      <section className='mt-4'>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Recommended Lifters</h2>
          <Link
            href="/connect"
            className="-translate-x-6 text-xs font-medium text-accent-cyan hover:underline"
          >
            Browse All →
          </Link>
        </div>
        <div className="ml-0 grid w-[99%] grid-cols-3 gap-4">
          {LIFTERS.map((lifter) => (
            <article
              key={lifter.initials}
              className="flex flex-col rounded-card bg-[#2D2D30] p-5"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#3A3A3D] text-sm font-bold ${lifter.initialsColor}`}
                  aria-hidden
                >
                  {lifter.initials}
                </div>
                <div className="min-w-0 flex-1 pl-1.5">
                  <p className="truncate text-sm font-semibold text-text-primary">{lifter.name}</p>
                  <p className="truncate text-xs text-text-secondary">{lifter.title}</p>
                  <div className="mt-0.5 flex flex-col items-start gap-1">
                    <Badge variant="cyan">{lifter.match}% Match</Badge>
                    <StarRating starFill={lifter.starFill} className="-translate-x-15" />
                  </div>
                </div>
              </div>
              {lifter.profileHref ? (
                <Link
                  href={lifter.profileHref}
                  className="mt-4 inline-flex w-full items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium !bg-accent-cyan/20 !text-accent-cyan transition-all hover:!bg-accent-cyan/30"
                >
                  View Profile
                </Link>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-4 w-full !bg-accent-cyan/20 !text-accent-cyan hover:!bg-accent-cyan/30"
                >
                  View Profile
                </Button>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
