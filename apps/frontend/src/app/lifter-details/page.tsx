'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const LIFTER = {
  name: 'Arun Kumar',
  role: 'Senior Product Manager',
  company: 'Google',
  companyLogo: '/images/google-logo.png',
  avatar: '/images/arun-kumar-avatar.png',
  rating: 4.8,
  sessions: 130,
  match: 94,
  availability: ['Mon to Fri | 10 am-9 pm', 'Saturdays & Sundays | 12 pm-4 pm'],
  bio:
    '12+ years in product management across Google, Flipkart, and Freshworks. Passionate about helping aspiring PMs build data-driven decision making skills. Specialized in turning engineers into world class product thinkers',
};

const MATCH_REASONS = [
  {
    title: 'Strong SQL Expertise',
    description: 'You are building SQL skills, and Arun is an expert SQL instructor',
    iconBg: 'bg-dash-badge-purple',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
        <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
      </svg>
    ),
  },
  {
    title: 'Product Management Journey',
    description: 'Successfully transitioned from engineering to product leadership',
    iconBg: 'bg-brand-cyan',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" />
      </svg>
    ),
  },
  {
    title: 'Similar Career Path',
    description: 'Your trajectory aligns with Arun’s experience and career progression',
    iconBg: 'bg-dash-badge-red',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v10M9 10h6M9 14h6" />
      </svg>
    ),
  },
  {
    title: 'High Impact Sessions',
    description: '92% of similar risers rated sessions with Arun as “highly valuable”',
    iconBg: 'bg-dash-badge-gold',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    ),
  },
] as const;

const EXPERTISE_TAGS = [
  'Data PM Expert',
  'A/B Testing Expert',
  'SQL Expert',
  'Career Transitions',
  'Interview Preparation',
] as const;

const SUCCESS_STORIES = [
  {
    name: 'Priya Sharma',
    role: 'Software Engineer',
    quote: '“Arun’s guidance on product thinking and SQL was a real game changer for me.”',
    avatar: '/images/myra-smith-avatar.png',
    rating: 4,
  },
  {
    name: 'Michael Smith',
    role: 'Software Engineer',
    quote: '“The mock interviews and feedbacks helped me crack multiple interviews”',
    avatar: '/images/akash-rai-avatar.png',
    rating: 4,
  },
] as const;

const ALL_SUCCESS_STORIES = [SUCCESS_STORIES[0], SUCCESS_STORIES[1], SUCCESS_STORIES[1], SUCCESS_STORIES[1]] as const;

const SESSION_TAG_STYLES = {
  'Skill Building': { text: 'text-dash-tag-teal-text', bg: 'bg-dash-tag-teal-bg' },
  Strategy: { text: 'text-dash-tag-purple-text', bg: 'bg-dash-tag-purple-bg' },
  Review: { text: 'text-dash-tag-gold-text', bg: 'bg-dash-tag-gold-bg' },
  'Interview Prep': { text: 'text-dash-tag-blue-text', bg: 'bg-dash-tag-blue-bg' },
} as const;

const SESSIONS = [
  { title: 'SQLs for PMs Bootcamp', tag: 'Skill Building' as const, price: 1500 },
  { title: 'Career Strategy Session', tag: 'Strategy' as const, price: 1500 },
  { title: 'Resume + Portfolio Review', tag: 'Review' as const, price: 1500 },
  { title: 'Mock PM Interview', tag: 'Interview Prep' as const, price: 1500 },
];

const CAREER_JOURNEY = [
  {
    title: 'Software Engineer',
    period: '2014-2016',
    description: 'Built scalable backend system & APIs',
    icon: '/images/career-software-engineer-icon.png',
    iconBg: null,
  },
  {
    title: 'Data Analyst',
    period: '2016-2017',
    description: 'Discovered product through data and user insights',
    icon: '/images/career-data-analyst-icon.png',
    iconBg: '/images/career-data-analyst-icon-bg.png',
  },
  {
    title: 'Associate PM',
    period: '2017-2019',
    description: 'Started shaping product roadmap and features',
    icon: '/images/career-associate-pm-icon.png',
    iconBg: '/images/career-associate-pm-icon-bg.png',
  },
  {
    title: 'Product Manager',
    period: '2019-2021',
    description: 'Led end to end products impacting millions of users',
    icon: '/images/career-product-manager-icon.png',
    iconBg: '/images/career-product-manager-icon-bg.png',
  },
  {
    title: 'Senior PM',
    period: '2021-Present',
    description: 'Leading cross functional teams to build innovative Google products',
    icon: '/images/senior-pm-google-logo.png',
    iconBg: null,
  },
] as const;

const INSIGHTS = [
  { title: '5 PM Interview mistakes (and how to avoid them)', readTime: '5 min read', likes: 100 },
  { title: 'How I moved from Engineering to Product Management', readTime: '10 min read', likes: 100 },
  { title: 'Roadmap to become a Senior PM in 2026', readTime: '5 min read', likes: 100 },
] as const;

function StarRating({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
          <path
            d="M8 1.5l1.76 3.57 3.94.57-2.85 2.78.67 3.92L8 10.67l-3.52 1.85.67-3.92-2.85-2.78 3.94-.57L8 1.5z"
            className={i < count ? 'fill-dash-badge-gold' : 'fill-none stroke-dash-badge-gold'}
            strokeWidth={i < count ? 0 : 1}
          />
        </svg>
      ))}
    </span>
  );
}

function SessionOfferingCard({ session }: { session: (typeof SESSIONS)[number] }) {
  const tagStyle = SESSION_TAG_STYLES[session.tag];
  return (
    <article className="dash-session-card group relative flex h-full flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <span className={`inline-flex w-fit items-center justify-center rounded-md px-3 py-1 font-outfit text-xs transition-colors duration-200 group-hover:text-dash-tag-hover-text ${tagStyle.bg} ${tagStyle.text}`}>
        {session.tag}
      </span>
      <h3 className="mt-4 font-outfit text-xl font-medium text-auth-text">{session.title}</h3>
      <div className="mt-5 h-px w-full bg-dash-card-divider" aria-hidden />
      <div className="mt-4 flex items-center gap-4 font-outfit text-sm text-dash-text-quiet transition-colors duration-200 group-hover:text-white">
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert" aria-hidden />
          60 mins
        </span>
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/video-camera-icon.png" alt="" className="h-[18px] w-[18px] object-contain transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert" aria-hidden />
          Video Meet
        </span>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="flex items-center gap-1.5 rounded-md bg-dash-insight-tag-bg px-2.5 py-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
          <span className="brand-gradient-text font-outfit text-sm">4.8</span>
        </span>
        <p className="font-outfit text-lg text-white">Rs. {session.price}</p>
      </div>
      <Link
        href="/book-session"
        className="mt-4 flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-colors duration-200 group-hover:bg-white group-hover:text-dash-tab-active-text"
      >
        Book Session
      </Link>
    </article>
  );
}

function CareerJourneyStage({ stage }: { stage: (typeof CAREER_JOURNEY)[number] }) {
  return (
    <div className="flex gap-4">
      <div className="flex shrink-0 flex-col items-center">
        <div className="relative flex h-[54px] w-[54px] items-center justify-center overflow-hidden rounded-full bg-dash-icon-circle-bg">
          {stage.iconBg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={stage.iconBg} alt="" className="absolute inset-0 h-full w-full object-contain" aria-hidden />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={stage.icon} alt="" className="relative h-6 w-6 object-contain" aria-hidden />
        </div>
        <div className="mt-1 h-full w-px flex-1 border-l border-dashed border-white/30" aria-hidden />
      </div>
      <div className="pb-8">
        <div className="flex items-center gap-3">
          <p className="font-outfit text-lg font-medium text-auth-text">{stage.title}</p>
          <span className="brand-gradient-text font-outfit text-sm font-medium">{stage.period}</span>
        </div>
        <p className="mt-1 font-outfit text-sm font-light text-dash-text-description">{stage.description}</p>
      </div>
    </div>
  );
}

function InsightCard({ insight }: { insight: (typeof INSIGHTS)[number] }) {
  return (
    <article className="dash-mission-gradient-bg relative flex flex-col gap-3 rounded-[24px] border-[0.5px] border-dash-panel-border p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-4">
        <p className="font-outfit text-lg font-medium leading-snug text-auth-text">{insight.title}</p>
        <span className="flex shrink-0 items-center gap-1 font-outfit text-sm text-auth-text">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-dash-heart-red" fill="currentColor" aria-hidden>
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
          {insight.likes}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="brand-gradient-text font-outfit text-sm font-medium">{insight.readTime}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Save insight"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-auth-btn transition-opacity hover:opacity-90"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/insight-bookmark-icon.png" alt="" className="h-[15px] w-3 object-contain brightness-0 invert" aria-hidden />
          </button>
          <button
            type="button"
            className="flex h-9 items-center justify-center rounded-xl bg-auth-btn px-4 font-outfit text-sm text-white transition-opacity hover:opacity-90"
          >
            Read Insight
          </button>
        </div>
      </div>
    </article>
  );
}

function SuccessStoriesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(0,0,0,0.5)] p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="success-stories-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[80vh] w-full max-w-[580px] overflow-y-auto rounded-[28px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="success-stories-modal-title" className="mb-6 font-outfit text-xl font-semibold text-auth-text">
          Riser&apos;s Success Stories
        </h2>
        <div className="flex flex-col gap-4">
          {ALL_SUCCESS_STORIES.map((story, index) => (
            <article key={`${story.name}-${index}`} className="flex flex-col gap-2">
              <div className="flex items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={story.avatar} alt={story.name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
                  <div>
                    <p className="font-outfit text-lg text-auth-text">{story.name}</p>
                    <p className="mt-1 font-urbanist text-sm text-dash-insight-body">{story.role}</p>
                  </div>
                  <StarRating count={story.rating} />
                </div>
              </div>
              <p className="font-urbanist text-sm text-dash-insight-body">{story.quote}</p>
              {index < ALL_SUCCESS_STORIES.length - 1 && <div className="h-px w-full bg-dash-card-divider" aria-hidden />}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LifterDetailsPage() {
  const [isSuccessStoriesModalOpen, setIsSuccessStoriesModalOpen] = useState(false);

  useEffect(() => {
    if (!isSuccessStoriesModalOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSuccessStoriesModalOpen(false);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSuccessStoriesModalOpen]);

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Lifter Details</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career
            </p>
          </div>
          <nav aria-label="Breadcrumb" className="shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
              Home
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <Link href="/connect-lifter" className="hover:opacity-80">
              Connect
            </Link>
          </nav>
        </div>

        {/* Hero */}
        <section className="dash-hero-gradient-bg relative mt-6 overflow-hidden rounded-[24px] p-5 sm:p-8 lg:rounded-[40px] lg:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={LIFTER.avatar}
              alt={LIFTER.name}
              className="h-[220px] w-full rounded-[24px] object-cover object-top sm:h-[258px] sm:w-[365px] lg:rounded-[40px]"
            />

            <div className="flex flex-1 flex-col gap-4 rounded-[24px] bg-[rgba(0,0,0,0.06)] p-5 lg:rounded-[40px] lg:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h2 className="font-outfit text-2xl font-medium text-white lg:text-[30px]">{LIFTER.name}</h2>
                  <p className="mt-2 flex items-center gap-1.5 font-outfit text-sm text-dash-text-role">
                    {LIFTER.role},
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={LIFTER.companyLogo} alt={LIFTER.company} className="h-5 w-11 object-contain" />
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-dash-match-badge-bg px-3 py-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/match-target-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
                    <span className="font-outfit text-sm text-text-secondary">{LIFTER.match}% Match</span>
                  </span>
                </div>

                <span className="flex shrink-0 items-center gap-3 rounded-lg bg-dash-rating-pill-bg px-4 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/rating-star-icon.png" alt="" className="h-3.5 w-3.5 object-contain" aria-hidden />
                  <span className="brand-gradient-text font-outfit text-sm">{LIFTER.rating}</span>
                  <span className="h-4 w-px bg-white/20" aria-hidden />
                  <span className="brand-gradient-text font-outfit text-sm">{LIFTER.sessions} sessions</span>
                </span>
              </div>

              <div className="font-outfit text-sm leading-relaxed text-dash-text-quiet">
                <p>Availability:</p>
                {LIFTER.availability.map((line) => (
                  <p key={line} className="text-white">
                    {line}
                  </p>
                ))}
              </div>

              <Link
                href="/book-session"
                className="flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 sm:w-[181px]"
              >
                Book Session
              </Link>
            </div>
          </div>
        </section>

        {/* Why you are matched */}
        <section className="mt-10">
          <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Why you are matched</h2>
          <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Here&apos;s why Arun is a great match for your journey</p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MATCH_REASONS.map((reason) => (
              <article
                key={reason.title}
                className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]"
              >
                <div className={`flex h-[52px] w-[52px] items-center justify-center rounded-2xl ${reason.iconBg}`}>
                  {reason.icon}
                </div>
                <h3 className="mt-6 font-outfit text-lg font-medium text-auth-text">{reason.title}</h3>
                <p className="mt-2 font-outfit text-sm text-text-muted">{reason.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* About + Success stories */}
        <section className="-mx-4 mt-10 grid grid-cols-1 gap-6 bg-dash-section-bg px-4 py-10 sm:-mx-6 sm:px-6 lg:-mx-8 lg:grid-cols-[1fr_1fr] lg:px-8 2xl:-mx-10 2xl:px-10">
          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">About Arun</h2>
            <p className="mt-4 font-urbanist text-sm leading-relaxed text-dash-insight-body">{LIFTER.bio}</p>
            <h3 className="mt-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Areas of Expertise</h3>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {EXPERTISE_TAGS.map((tag) => (
                <span key={tag} className="rounded-lg bg-dash-insight-tag-bg px-4 py-2 font-outfit text-sm">
                  <span className="brand-gradient-text">{tag}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Riser&apos;s Success Stories</h2>
              <button
                type="button"
                onClick={() => setIsSuccessStoriesModalOpen(true)}
                className="flex shrink-0 items-center gap-2 font-outfit text-sm font-medium text-dash-link-teal hover:opacity-80"
              >
                View All
                <svg viewBox="0 0 20 10" fill="none" className="h-2.5 w-5" aria-hidden>
                  <path d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-4">
              {SUCCESS_STORIES.map((story, index) => (
                <article key={story.name} className="flex flex-col gap-2">
                  <div className="flex items-start gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={story.avatar} alt={story.name} className="h-[46px] w-[46px] shrink-0 rounded-full object-cover" />
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
                      <div>
                        <p className="font-outfit text-lg text-auth-text">{story.name}</p>
                        <p className="mt-1 font-urbanist text-sm text-dash-insight-body">{story.role}</p>
                      </div>
                      <StarRating count={story.rating} />
                    </div>
                  </div>
                  <p className="font-urbanist text-sm text-dash-insight-body">{story.quote}</p>
                  {index < SUCCESS_STORIES.length - 1 && <div className="h-px w-full bg-dash-card-divider" aria-hidden />}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Sessions & Offerings */}
        <section className="mt-10">
          <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Sessions &amp; Offerings</h2>
          <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Sessions designed to help you grow</p>

          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {SESSIONS.map((session) => (
              <SessionOfferingCard key={session.title} session={session} />
            ))}
          </div>
        </section>

        {/* Career journey + Latest insights */}
        <section className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div
            className="rounded-[40px] border border-white/10 bg-dash-card-bg bg-cover bg-center p-6 sm:p-8"
            style={{ backgroundImage: 'url(/images/career-journey-grid.png)' }}
          >
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Arun&apos;s Career Journey</h2>
            <div className="mt-6 flex flex-col">
              {CAREER_JOURNEY.map((stage) => (
                <CareerJourneyStage key={stage.title} stage={stage} />
              ))}
            </div>
          </div>

          <div className="rounded-[40px] border border-white/10 bg-dash-card-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Latest Insights from Arun</h2>
            <div className="mt-6 flex flex-col gap-6">
              {INSIGHTS.map((insight) => (
                <InsightCard key={insight.title} insight={insight} />
              ))}
            </div>
          </div>
        </section>
      </main>

      <SuccessStoriesModal open={isSuccessStoriesModalOpen} onClose={() => setIsSuccessStoriesModalOpen(false)} />
    </div>
  );
}
