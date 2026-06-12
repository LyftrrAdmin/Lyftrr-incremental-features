'use client';

import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

// Placeholder profile rendered for every lifterId until the page is wired to
// GET /api/connect/lifters/:id (P2 follow-up). Replace this object with the
// fetched payload — the markup below already renders from it.
const PLACEHOLDER_PROFILE = {
  name: 'Arun Kumar',
  initials: 'AK',
  title: 'Sr. Product Manager, Google India',
  level: 'Level 3 Lifter',
  verified: true,
  bio: '12+ years in Product Management across Google, Flipkart, and Freshworks. Passionate about helping aspiring PMs build data-driven decision-making skills. Specializes in turning engineers into world-class product thinkers.',
  stats: { sessions: 47, avgRating: 4.9, repeatRatePct: 92 },
  matchScorePct: 94,
  expertiseTags: [
    { label: 'Data PM Expert', variant: 'gold' as const },
    { label: 'A/B Testing Expert', variant: 'gold' as const },
    { label: 'SQL Expert', variant: 'gold' as const },
    { label: 'Career Transitions Can advise', variant: 'muted' as const },
    { label: 'Interview Prep Can advise', variant: 'muted' as const },
  ],
  matchReasons: [
    'Your trajectory needs SQL Advanced — this Lifter is an expert SQL instructor',
    'Both focused on Technology/Product Management in India',
    'Their PM transition experience matches your career path',
    '92% of similar Risers rated sessions "highly valuable"',
  ],
  offerings: [
    {
      title: 'SQL for PMs Bootcamp',
      tag: 'Skill Building',
      duration: '60 min Video Call',
      description:
        "Hands-on SQL session tailored to your current level. Covers queries you'll actually use as a PM.",
      price: 'Rs 1,500',
    },
    {
      title: 'Career Strategy Session',
      tag: 'Strategy',
      tagVariant: 'purple' as const,
      duration: '45 min Video Call',
      description:
        'Review your career trajectory, identify gaps, and create a focused 90-day action plan.',
      price: 'Rs 2,500',
    },
    {
      title: 'Resume + Profile Review',
      tag: 'Review',
      tagVariant: 'green' as const,
      duration: 'Async Written Feedback',
      description:
        'Detailed written feedback on your resume and LinkedIn profile within 48 hours.',
      price: 'Rs 1,200',
    },
    {
      title: 'Mock PM Interview',
      tag: 'Interview',
      duration: '60 min Video Call',
      description:
        'Full mock product sense or execution interview with detailed debrief and scoring.',
      price: 'Rs 2,000',
    },
  ],
  reviews: [
    {
      initials: 'PK',
      name: 'Prateek K.',
      quote:
        '"The SQL session was incredibly practical. Everything was tailored to my PM use cases and I was writing complex queries within the same week. Best investment in my career growth."',
    },
    {
      initials: 'SG',
      name: 'Shreya G.',
      quote:
        '"The career strategy session gave me clarity I\'d been searching for months. It helped me see a path from engineering to PM that I couldn\'t see on my own."',
    },
    {
      initials: 'RD',
      name: 'Rohit D.',
      rating: 4,
      quote:
        '"Great mock interview experience. The feedback was detailed and actionable. Helped me land my PM role at a top startup."',
    },
  ],
};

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

function StarRating({ count = 5 }: { count?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < count} />
      ))}
    </span>
  );
}

function ExpertiseTag({ label, variant }: { label: string; variant: 'gold' | 'muted' }) {
  if (variant === 'gold') {
    const expertSuffix = ' Expert';
    const main = label.endsWith(expertSuffix) ? label.slice(0, -expertSuffix.length) : label;
    const hasExpertSuffix = label.endsWith(expertSuffix);

    return (
      <span className="inline-flex items-center rounded-md border border-accent-gold/50 bg-accent-gold/10 px-2.5 py-1 text-xs font-medium">
        <span className="text-accent-gold">{main}</span>
        {hasExpertSuffix && <span className="text-text-secondary">&nbsp; Expert</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-md border border-white/[0.12] bg-[#3A3A3D] px-2.5 py-1 text-xs font-medium text-text-secondary">
      {label}
    </span>
  );
}

export default function LifterProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const profile = PLACEHOLDER_PROFILE;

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
        <p className="text-sm text-text-secondary">Sign in to view this profile.</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-full">
      {/* Left profile sidebar */}
      <aside className="w-[460px] shrink-0 px-8 py-7">
        <div>
          <div className="flex flex-col items-center text-center">
            <div
              className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-accent-gold/20 text-lg font-bold text-accent-gold"
              aria-hidden
            >
              {profile.initials}
            </div>
            <h1 className="text-lg font-bold text-text-primary">{profile.name}</h1>
            <p className="mt-0.5 text-xs text-text-secondary">{profile.title}</p>

            <div className="mt-2.5 flex flex-wrap justify-center gap-2">
              <Badge variant="purple" className="!py-1">
                {profile.level}
              </Badge>
              {profile.verified && (
                <Badge variant="green" className="!py-1">
                  <span aria-hidden>✓&nbsp; </span>
                  Verified
                </Badge>
              )}
            </div>
          </div>

            <p className="mt-4 text-xs leading-relaxed text-text-secondary">{profile.bio}</p>

            <h2 className="mt-5 mb-2 text-sm font-semibold text-text-primary">Expertise</h2>
            <div className="flex flex-wrap gap-1.5">
              {profile.expertiseTags.map((tag) => (
                <ExpertiseTag key={tag.label} label={tag.label} variant={tag.variant} />
              ))}
            </div>

            <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-muted">
              <span><span className="text-white">{profile.stats.sessions}</span> sessions</span>
              <span><span className="text-white">{profile.stats.avgRating}</span> avg rating</span>
              <span><span className="text-white">{profile.stats.repeatRatePct}%</span> repeat rate</span>
            </div>
        </div>
      </aside>

      <div className="w-px shrink-0 self-stretch bg-[#3A3A3D]" aria-hidden />

      {/* Right content */}
      <div className="min-w-0 flex-1 space-y-5 px-8 py-7">
          <section className="rounded-card border border-accent-cyan/50 bg-accent-cyan/20 p-5">
            <div className="mb-3 flex items-start justify-between gap-4">
              <h2 className="text-sm font-semibold text-white">Why This Match</h2>
              <Badge variant="cyan" className="!px-3 !py-1.5">
                {profile.matchScorePct}% Match
              </Badge>
            </div>
            <ul className="space-y-2">
              {profile.matchReasons.map((reason) => (
                <li key={reason} className="flex items-start gap-2 text-sm text-text-secondary">
                  <span className="shrink-0 text-accent-green" aria-hidden>
                    ✓
                  </span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Offerings</h2>
            <div className="grid grid-cols-2 gap-3">
              {profile.offerings.map((offering) => (
                <article
                  key={offering.title}
                  className="flex flex-col rounded-card border border-white/[0.06] bg-[#2D2D30] p-4"
                >
                  <div className="mb-2 flex w-full flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="text-sm font-semibold text-text-primary">{offering.title}</h3>
                    <Badge
                      variant={'tagVariant' in offering && offering.tagVariant ? offering.tagVariant : 'cyan'}
                      className="shrink-0 !px-2 !py-1"
                    >
                      {offering.tag}
                    </Badge>
                  </div>
                  <p className="mb-1 text-xs text-text-muted">{offering.duration}</p>
                  {'description' in offering && offering.description && (
                    <p className="mb-2 text-xs leading-relaxed text-text-secondary">
                      {offering.description}
                    </p>
                  )}
                  <p className="mb-3 text-sm font-semibold text-accent-gold">{offering.price}</p>
                  <div className="mt-auto">
                    <div className="inline-flex items-stretch overflow-hidden rounded-md bg-accent-gold">
                      <Button
                        size="sm"
                        className="!rounded-none !bg-transparent !text-base hover:!bg-black/5"
                      >
                        Upgrade to Book
                      </Button>
                      <span className="flex items-center px-2.5 text-[10px] font-medium text-base">
                        Requires Accelerate plan
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-text-primary">Reviews</h2>
            <div className="mb-4 flex items-center gap-3">
              <span className="text-3xl font-bold text-accent-gold">{profile.stats.avgRating}</span>
              <div>
                <StarRating />
                <p className="mt-0.5 text-xs text-text-muted">Based on {profile.stats.sessions} reviews</p>
              </div>
            </div>

            <div className="space-y-3">
              {profile.reviews.map((review) => (
                <article
                  key={review.name}
                  className="rounded-card border border-white/[0.06] bg-[#232325] p-4"
                >
                  <div className="mb-2 flex items-center gap-2.5">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3A3A3D] text-xs font-bold text-accent-cyan"
                      aria-hidden
                    >
                      {review.initials}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-text-primary">{review.name}</p>
                      <StarRating count={'rating' in review ? review.rating : 5} />
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-text-secondary">{review.quote}</p>
                </article>
              ))}
            </div>
          </section>
      </div>
    </div>
  );
}
