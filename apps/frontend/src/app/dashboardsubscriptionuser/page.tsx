'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useUser } from '@/lib/clerk-react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterCard, MatchBadge, type LifterData } from '@/components/ui/LifterCard';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

const MISSIONS = [
  {
    id: '1',
    icon: 'people' as const,
    iconBg: 'bg-accent-cyan/15',
    iconColor: 'text-accent-cyan',
    title: 'Mentor 2 Junior Developers',
    description: 'Build leadership by guiding others',
    tag: '2 hrs | Product Strategy',
  },
  {
    id: '2',
    icon: 'code' as const,
    iconSrc: '/images/display-code-icon.png',
    iconBg: 'bg-accent-purple/15',
    iconColor: 'text-accent-purple',
    title: 'Complete TypeScript Deepdive',
    description: 'Level up your technical depth',
    tag: '1 hr | Data Analysis',
  },
  {
    id: '3',
    icon: 'book' as const,
    iconBg: 'bg-accent-gold/15',
    iconColor: 'text-accent-gold',
    title: 'Study System Design Patterns',
    description: 'Strengthen your architecture skills',
    tag: 'Recommended Match: 94%',
  },
];

const SKILLS = [
  {
    id: 'product-strategy',
    icon: 'brain' as const,
    name: 'Product Strategy',
    pct: 72,
    tag: 'Top Skill',
    tagColor: 'text-dash-skill-cyan',
    barColor: 'bg-dash-skill-cyan',
  },
  {
    id: 'sql-data-analysis',
    icon: 'sql' as const,
    name: 'SQL & Data Analysis',
    pct: 45,
    tag: 'Focus Area',
    tagColor: 'text-dash-skill-purple',
    barColor: 'bg-dash-skill-purple',
  },
  {
    id: 'stakeholder-management',
    icon: 'users' as const,
    name: 'Stakeholder Management',
    pct: 60,
    tag: 'Fastest Growing',
    tagColor: 'text-dash-skill-gold',
    barColor: 'bg-dash-skill-gold',
  },
];

const LIFTERS: LifterData[] = [
  {
    id: '1',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '2',
    name: 'Myra Smith',
    role: 'Sr. PM, Google',
    match: 92,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/myra-smith-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    role: 'Sr. PM, Google',
    match: 91,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/akash-rai-avatar.png',
  },
  {
    // Figma repeats Arun Kumar's card (same photo, id "10257.jpg") as the 4th lifter — not a data bug, matches source design
    id: '4',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/arun-kumar-avatar.png',
  },
];

type RiserData = {
  id: string;
  name: string;
  role: string;
  match: number;
  bio: string;
  skills: string[];
  connections: string;
  avatar?: string;
};

// Figma gives each riser a distinct photo (oleg-ivanov/katsiaryna/.../fotoweedio — none of these
// are in public/images yet, and reusing the Lifter photos would mislabel their identity), so these
// fall back to initials avatars until the real riser photos are exported from Figma into the repo.
const RISERS: RiserData[] = [
  {
    id: '1',
    name: 'Myra Rai',
    role: 'Sr. PM, Apple',
    match: 94,
    bio: '8 years building consumer products at Apple. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
  },
  {
    id: '2',
    name: 'Aarav Rathore',
    role: 'Lead Designer, AppInf',
    match: 92,
    bio: '8 years building consumer products at Apple. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
  },
  {
    id: '3',
    name: 'Ria Sharma',
    role: 'PM, Nintendo',
    match: 91,
    bio: '8 years building consumer products at Nintendo. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
  },
  {
    id: '4',
    name: 'Rohan Shah',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
  },
];

function MissionIcon({ type, className }: { type: (typeof MISSIONS)[number]['icon']; className: string }) {
  if (type === 'people') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }
  if (type === 'code') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3M16 9l-3 3 3 3M4 5h16v14H4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  );
}

function SkillIcon({ type, className }: { type: (typeof SKILLS)[number]['icon']; className: string }) {
  if (type === 'brain') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d="M19.864 8.465a3.505 3.505 0 0 0-3.03-4.449A3.005 3.005 0 0 0 14 2a2.98 2.98 0 0 0-2 .78A2.98 2.98 0 0 0 10 2c-1.301 0-2.41.831-2.825 2.015a3.505 3.505 0 0 0-3.039 4.45A4.028 4.028 0 0 0 2 12c0 1.075.428 2.086 1.172 2.832A4.067 4.067 0 0 0 3 16c0 1.957 1.412 3.59 3.306 3.934A3.515 3.515 0 0 0 9.5 22c.979 0 1.864-.407 2.5-1.059A3.484 3.484 0 0 0 14.5 22a3.51 3.51 0 0 0 3.19-2.06 4.006 4.006 0 0 0 3.138-5.108A4.003 4.003 0 0 0 22 12a4.028 4.028 0 0 0-2.136-3.535zM9.5 20c-.711 0-1.33-.504-1.47-1.198L7.818 18H7c-1.103 0-2-.897-2-2 0-.352.085-.682.253-.981l.456-.816-.784-.51A2.019 2.019 0 0 1 4 12c0-.977.723-1.824 1.682-1.972l1.693-.26-1.059-1.346a1.502 1.502 0 0 1 1.498-2.39L9 6.207V5a1 1 0 0 1 2 0v13.5c0 .827-.673 1.5-1.5 1.5zm9.575-6.308-.784.51.456.816c.168.3.253.63.253.982 0 1.103-.897 2-2.05 2h-.818l-.162.802A1.502 1.502 0 0 1 14.5 20c-.827 0-1.5-.673-1.5-1.5V5c0-.552.448-1 1-1s1 .448 1 1.05v1.207l1.186-.225a1.502 1.502 0 0 1 1.498 2.39l-1.059 1.347 1.693.26A2.002 2.002 0 0 1 20 12c0 .683-.346 1.315-.925 1.692z" />
      </svg>
    );
  }
  if (type === 'users') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d="M16.604 11.048a5.67 5.67 0 0 0 .751-3.44c-.179-1.784-1.175-3.361-2.803-4.44l-1.105 1.666c1.119.742 1.8 1.799 1.918 2.974a3.693 3.693 0 0 1-1.072 2.986l-1.192 1.192 1.618.475C18.951 13.701 19 17.957 19 18h2c0-1.789-.956-5.285-4.396-6.952z" />
        <path d="M9.5 12c2.206 0 4-1.794 4-4s-1.794-4-4-4-4 1.794-4 4 1.794 4 4 4zm0-6c1.103 0 2 .897 2 2s-.897 2-2 2-2-.897-2-2 .897-2 2-2zm1.5 7H8c-3.309 0-6 2.691-6 6v1h2v-1c0-2.206 1.794-4 4-4h3c2.206 0 4 1.794 4 4v1h2v-1c0-3.309-2.691-6-6-6z" />
      </svg>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/sql-data-analysis-icon.png" alt="" className={className} aria-hidden />
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 10" fill="none" className={className} aria-hidden>
      <path d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SkillRow({ skill }: { skill: (typeof SKILLS)[number] }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-[49px] w-[49px] shrink-0 items-center justify-center rounded-2xl bg-dash-icon-bg">
          <SkillIcon type={skill.icon} className={`h-6 w-6 ${skill.tagColor}`} />
        </div>
        <span className="truncate font-outfit text-[16px] capitalize text-auth-text">{skill.name}</span>
      </div>
      <div className="flex flex-1 items-center gap-4">
        <div className="h-[7px] flex-1 overflow-hidden rounded-[100px] bg-dash-track-bg">
          <div className={`h-full rounded-[100px] ${skill.barColor}`} style={{ width: `${skill.pct}%` }} />
        </div>
        <span className="brand-gradient-text w-10 shrink-0 font-outfit text-[16px]">{skill.pct}%</span>
        <span className={`hidden w-32 shrink-0 font-outfit text-[16px] capitalize sm:block ${skill.tagColor}`}>
          {skill.tag}
        </span>
      </div>
    </div>
  );
}

function RiserCard({ riser }: { riser: (typeof RISERS)[number] }) {
  return (
    <article className="flex h-full w-[280px] shrink-0 snap-start flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-4 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:w-[300px] lg:w-[321px]">
      <div className="flex items-start gap-3">
        {riser.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={riser.avatar} alt={riser.name} className="h-[99px] w-[99px] shrink-0 rounded-full object-cover" />
        ) : (
          <div className="flex h-[99px] w-[99px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-green/20 to-accent-cyan/30 text-lg font-bold text-text-primary">
            {riser.name.split(' ').map((n) => n[0]).join('')}
          </div>
        )}
        <div className="min-w-0 pt-1">
          <p className="truncate font-outfit text-[18px] font-medium text-auth-text">{riser.name}</p>
          <p className="truncate font-outfit text-sm text-dash-text-role">{riser.role}</p>
          <div className="mt-2">
            <MatchBadge match={riser.match} />
          </div>
        </div>
      </div>

      <p className="mt-3 flex-1 font-urbanist text-sm leading-relaxed text-text-muted">{riser.bio}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        {riser.skills.map((skill) => (
          <span key={skill} className="rounded-md bg-dash-insight-tag-bg px-2.5 py-1 text-xs font-medium">
            <span className="brand-gradient-text">{skill}</span>
          </span>
        ))}
      </div>

      <p className="mt-4 border-t border-dash-card-divider pt-3 font-outfit text-sm text-dash-text-quiet">
        {riser.connections} connections
      </p>

      <div className="mt-4 flex gap-2">
        <Link
          href="/connect-lifter"
          className="flex flex-1 items-center justify-center rounded-[10px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text transition-opacity hover:opacity-90"
        >
          View Profile
        </Link>
        <Link
          href="/connect-lifter"
          className="flex flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          + Connect
        </Link>
      </div>
    </article>
  );
}

function CarouselRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 sm:gap-5 lg:gap-6 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  viewAllHref,
  id,
}: {
  title: string;
  subtitle: string;
  viewAllHref: string;
  id?: string;
}) {
  return (
    <div id={id} className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">{title}</h2>
        <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">{subtitle}</p>
      </div>
      <Link
        href={viewAllHref}
        className="flex shrink-0 items-center gap-2 font-outfit text-sm font-medium text-dash-link-teal hover:opacity-80 lg:text-[18px]"
      >
        View All
        <ArrowRightIcon className="h-[10px] w-5" />
      </Link>
    </div>
  );
}

export default function DashboardSubscriptionUserPage() {
  const { user } = useUser();
  const firstName = user?.firstName ?? 'Priya';
  const missionsRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateMissionScroll = useCallback(() => {
    const el = missionsRef.current;
    if (!el) return;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = missionsRef.current;
    if (!el) return;
    updateMissionScroll();
    el.addEventListener('scroll', updateMissionScroll, { passive: true });
    window.addEventListener('resize', updateMissionScroll);
    return () => {
      el.removeEventListener('scroll', updateMissionScroll);
      window.removeEventListener('resize', updateMissionScroll);
    };
  }, [updateMissionScroll]);

  const scrollMissions = (direction: 'prev' | 'next') => {
    const el = missionsRef.current;
    if (!el) return;
    const card = el.querySelector('article');
    const amount = (card?.getBoundingClientRect().width ?? 320) + 16;
    el.scrollBy({ left: direction === 'next' ? amount : -amount, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-6">
          <h1 className="flex items-center gap-2 font-outfit text-xl font-semibold text-dash-text-dim lg:text-[30px]">
            {getGreeting()}, <span className="brand-gradient-text">{firstName}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/waving-hand.png" alt="" className="h-6 w-6 object-contain lg:h-7 lg:w-7" aria-hidden />
          </h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            Let&apos;s keep building your future.
          </p>
        </header>

        {/* Trajectory hero — one full-bleed mountain image with a left-side fade so text stays readable */}
        <section className="relative mb-6 overflow-hidden rounded-[24px] border border-white/[0.06] lg:rounded-[40px]">
          <div className="pointer-events-none absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/trajectory-mountain-bg.png" alt="" className="h-full w-full object-cover object-center" />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(270.67deg, rgba(12,16,23,0) 0.83%, #0C1017 63.49%)' }}
            />
          </div>

          <div className="relative z-10 flex flex-col gap-6 p-5 sm:p-8 lg:p-10">
            <div className="flex items-center justify-between gap-4">
              <span className="font-outfit text-sm text-dash-text-subtle">My Trajectory</span>
              <Link href="/dashboardrise" className="font-outfit text-sm font-medium text-white hover:underline">
                View All
              </Link>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-outfit text-xl font-medium text-dash-text-strong sm:text-2xl lg:text-[30px]">
                Product Manager
              </span>
              <ArrowRightIcon className="h-4 w-6 brand-gradient-text shrink-0" />
              <span className="font-outfit text-xl font-medium text-dash-text-strong sm:text-2xl lg:text-[30px]">
                Senior PM
              </span>
            </div>

            <div className="flex flex-col gap-6 rounded-[24px] bg-[rgba(0,0,0,0.06)] p-5 sm:flex-row sm:items-center lg:w-[682px] lg:rounded-[40px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/trajectory-progress-42.png"
                alt="42% complete"
                className="h-[130px] w-[122px] shrink-0 self-center object-contain"
              />
              <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-6">
                <div className="flex-1">
                  <p className="dash-insight-gradient-bg inline bg-clip-text font-outfit text-sm font-medium text-transparent">
                    Career Potential Unlocked
                  </p>
                  <p className="mt-1 font-outfit text-lg text-dash-text-body">Rs. 1.2L of Rs. 16L</p>
                  <p className="brand-gradient-text mt-3 font-outfit text-sm font-medium">Next Milestone</p>
                  <p className="mt-1 font-outfit text-lg text-dash-text-body">SQL Advanced</p>
                </div>
                <span className="brand-gradient-bg self-start rounded-lg px-5 py-2 font-outfit text-sm text-white sm:self-end">
                  2 weeks to go
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Missions */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">This Week&apos;s Missions</h2>
              <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Refreshes on Monday</p>
            </div>
            <div className="hidden gap-2 sm:flex">
              <button
                type="button"
                onClick={() => scrollMissions('prev')}
                disabled={!canScrollPrev}
                aria-label="Scroll missions left"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white bg-dash-scroll-prev-bg text-dash-header-bg transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => scrollMissions('next')}
                disabled={!canScrollNext}
                aria-label="Scroll missions right"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-auth-btn text-white transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          </div>

          <div ref={missionsRef} className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {MISSIONS.map((mission) => (
              <article
                key={mission.id}
                className="dash-mission-gradient-bg flex h-[140px] w-[300px] shrink-0 snap-start flex-col rounded-[30px] border-[0.5px] border-dash-panel-border px-5 py-4 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:w-[380px] lg:w-[460px]"
              >
                <div className="flex items-start gap-2.5">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${mission.iconBg}`}>
                    {'iconSrc' in mission && mission.iconSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mission.iconSrc} alt="" className="h-4 w-4 object-contain" aria-hidden />
                    ) : (
                      <MissionIcon type={mission.icon} className={`h-4 w-4 ${mission.iconColor}`} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-outfit text-sm font-semibold leading-snug text-text-primary">{mission.title}</h3>
                    <p className="mt-1.5 font-urbanist text-xs leading-snug text-text-secondary">{mission.description}</p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="brand-gradient-text shrink-0 text-xs font-medium">{mission.tag}</p>
                      <button
                        type="button"
                        className="shrink-0 rounded-xl bg-auth-btn px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Skills progress + AI insights — sits on its own full-bleed band, distinct from the page bg */}
        <section className="-mx-4 mb-10 grid grid-cols-1 gap-6 bg-dash-section-bg px-4 py-10 sm:-mx-6 sm:px-6 lg:-mx-8 lg:grid-cols-[1fr_400px] lg:px-8 2xl:-mx-10 2xl:px-10">
          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
            <h2 className="mb-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Skills Progress</h2>
            <div className="flex flex-col gap-6">
              {SKILLS.map((skill) => (
                <SkillRow key={skill.id} skill={skill} />
              ))}
            </div>
          </div>

          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
            <div className="dash-insight-gradient-bg inline-flex items-center gap-1.5 rounded-lg p-px">
              <span className="flex items-center gap-1.5 rounded-lg bg-dash-insight-badge-bg px-4 py-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-dash-insight-purple" fill="currentColor" aria-hidden>
                  <path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                </svg>
                <span className="font-outfit text-sm font-semibold text-dash-insight-purple">AI Insights</span>
              </span>
            </div>

            <h3 className="mt-4 font-outfit text-xl font-semibold leading-snug text-auth-text">
              AI Product Management hiring up by 34% in Bangalore
            </h3>
            <p className="mt-3 font-urbanist text-sm leading-relaxed text-dash-insight-body">
              Companies like Flipkart, PhonePe, and Razorpay are actively hiring PMs with AI/ML experience.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <span className="brand-gradient-text rounded-lg bg-dash-insight-tag-bg px-3 py-1.5 font-outfit text-sm">
                Industry Trend
              </span>
              <span className="brand-gradient-text rounded-lg bg-dash-insight-tag-bg px-3 py-1.5 font-outfit text-sm">
                Relevant to you
              </span>
            </div>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ai-insights-chart.png" alt="" className="pointer-events-none mt-4 h-auto w-full object-contain" aria-hidden />
          </div>
        </section>

        {/* Recommended lifters */}
        <section className="mb-10">
          <SectionHeader
            title="Recommended Lifters"
            subtitle="Mentors matched to your career stage, skills and goals"
            viewAllHref="/connect-lifter"
          />
          <CarouselRow>
            {LIFTERS.map((lifter) => (
              <LifterCard
                key={lifter.id}
                lifter={lifter}
                className="w-[280px] sm:w-[300px] lg:w-[321px]"
              />
            ))}
          </CarouselRow>
        </section>

        {/* Recommended risers */}
        <section>
          <SectionHeader
            id="feeds"
            title="Recommended Risers"
            subtitle="Peers matched to your career stage, skills and goals"
            viewAllHref="/connect-lifter"
          />
          <CarouselRow>
            {RISERS.map((riser) => (
              <RiserCard key={riser.id} riser={riser} />
            ))}
          </CarouselRow>
        </section>
      </main>
    </div>
  );
}
