'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { MatchBadge } from '@/components/ui/LifterCard';
import {
  fetchLifterAvailability,
  fetchLifterProfile,
  fetchLifterReviews,
  humanizeTag,
  initialsFromName,
  type LifterAvailability,
  type LifterProfile,
  type LifterReview,
} from '@/lib/connect';
import { experienceLabel } from '@/lib/user-profile';

const DELIVERY_LABEL: Record<string, string> = {
  video_call: 'Video Meet',
  async_feedback: 'Async Feedback',
  chat: 'Chat',
};

// Offering category chips cycle through the four Figma tag palettes.
const TAG_STYLES = [
  { text: 'text-dash-tag-teal-text', bg: 'bg-dash-tag-teal-bg' },
  { text: 'text-dash-tag-purple-text', bg: 'bg-dash-tag-purple-bg' },
  { text: 'text-dash-tag-gold-text', bg: 'bg-dash-tag-gold-bg' },
  { text: 'text-dash-tag-blue-text', bg: 'bg-dash-tag-blue-bg' },
] as const;

function SkillMatchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </svg>
  );
}

function JourneyFitIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" />
    </svg>
  );
}

function RatingIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9 10h6M9 14h6" />
    </svg>
  );
}

function ReputationIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}

interface MatchReasonCard {
  key: string;
  title: string;
  description: string;
  iconBg: string;
  icon: React.ReactNode;
}

/**
 * Up to 4 "why you are matched" cards, each built from a real scoring signal
 * (skill overlap, career-journey fit, real rating, real reputation score) --
 * only shown when that specific signal is actually strong, so the card count
 * varies 0-4 by pair instead of always showing a fixed set.
 */
function buildMatchReasons(profile: LifterProfile, firstNameCap: string): MatchReasonCard[] {
  const { match } = profile;
  if (!match) return [];

  const cards: MatchReasonCard[] = [];

  if (match.covered_skills.length > 0) {
    const skillNames = match.covered_skills.map(humanizeTag).join(', ');
    cards.push({
      key: 'skills',
      title: match.covered_skills.length > 1 ? 'Strong Skill Match' : 'Skill Match',
      description: `You're building ${skillNames}, and ${firstNameCap} has real expertise there.`,
      iconBg: 'bg-dash-badge-purple',
      icon: <SkillMatchIcon />,
    });
  }

  if (match.journey_fit >= 0.6) {
    cards.push({
      key: 'journey',
      title: match.journey_fit >= 1.0 ? 'Reached Your Target Level' : 'Ahead on Your Track',
      description: match.lifter_current_title
        ? `${firstNameCap} has reached ${match.lifter_current_title}, right where you're headed.`
        : `${firstNameCap}'s career path aligns with where you're headed.`,
      iconBg: 'bg-brand-cyan',
      icon: <JourneyFitIcon />,
    });
  }

  if (profile.rating != null && profile.rating >= 4) {
    cards.push({
      key: 'rating',
      title: 'Highly Rated',
      description: `${profile.rating.toFixed(1)}/5 average rating across ${profile.session_count} session${profile.session_count === 1 ? '' : 's'}.`,
      iconBg: 'bg-dash-badge-gold',
      icon: <RatingIcon />,
    });
  }

  if (
    profile.reputation_status === 'scored' &&
    profile.reputation_score != null &&
    profile.reputation_score >= 80
  ) {
    cards.push({
      key: 'reputation',
      title: 'Trusted & Reliable',
      description: `${profile.reputation_score}/100 reputation score, built from real session history.`,
      iconBg: 'bg-dash-badge-red',
      icon: <ReputationIcon />,
    });
  }

  return cards;
}

/**
 * Replaces the old fake 5-stage career timeline -- there is no structured work-history
 * data anywhere in the schema (only a single current role/company + experience band),
 * so this shows what's actually real instead of fabricating a multi-stage journey.
 * Real multi-role history is logged as a follow-up (drift-log.md), not built here.
 */
function CurrentPositionCard({ profile }: { profile: LifterProfile }) {
  return (
    <div className="flex gap-4">
      <div className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
        <JourneyFitIcon />
      </div>
      <div>
        <p className="font-outfit text-lg font-medium text-auth-text">{profile.title}</p>
        <p className="mt-1 font-outfit text-sm font-light text-dash-text-description">
          {experienceLabel(profile.years_experience)}
          {profile.industry ? ` · ${profile.industry}` : ''}
        </p>
      </div>
    </div>
  );
}

/** Mirrors the dashboard page's CommunityUnlockCard blur-and-lock pattern --
 * not plan-gated like that one (no tier unlocks this), since there's no content/
 * insights platform behind it at all yet, for any plan. */
function InsightsComingSoon() {
  return (
    <div className="relative min-h-[220px] overflow-hidden rounded-[24px]">
      <div aria-hidden className="pointer-events-none flex flex-col gap-4 blur-[6px]">
        {[0, 1].map((i) => (
          <div key={i} className="dash-mission-gradient-bg h-[88px] rounded-[24px] border-[0.5px] border-dash-panel-border" />
        ))}
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="flex w-full max-w-[320px] flex-col items-center rounded-[24px] bg-dash-card-bg p-6 text-center shadow-[0px_0px_15px_0px_rgba(132,132,132,0.10)]">
          <div className="brand-gradient-bg flex h-10 w-10 items-center justify-center rounded-full">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5 text-white" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <h3 className="mt-3 font-outfit text-lg font-semibold text-auth-text">Insights Coming Soon</h3>
          <p className="mt-2 font-outfit text-sm font-light leading-6 text-dash-text-quiet">
            Articles and posts from this Lifter will appear here once Feeds launches.
          </p>
        </div>
      </div>
    </div>
  );
}

const DAY_LABEL: Record<string, string> = {
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
  monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri',
  saturday: 'Sat', sunday: 'Sun',
};

/** "10:00" → "10 am", "21:30" → "9:30 pm" */
function formatTime(time: string): string {
  const [hRaw, m] = time.split(':');
  const h = Number(hRaw);
  if (Number.isNaN(h)) return time;
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return m && m !== '00' ? `${hour12}:${m} ${suffix}` : `${hour12} ${suffix}`;
}

/** Group windows sharing the same time range: "Mon, Wed | 10 am-9 pm" */
function formatAvailability(availability: LifterAvailability): string[] {
  const byRange = new Map<string, string[]>();
  for (const w of availability.windows) {
    const range = `${formatTime(w.start_time)}-${formatTime(w.end_time)}`;
    const day = DAY_LABEL[w.day_of_week.toLowerCase()] ?? humanizeTag(w.day_of_week);
    const days = byRange.get(range) ?? [];
    if (!days.includes(day)) days.push(day);
    byRange.set(range, days);
  }
  return [...byRange.entries()].map(([range, days]) => `${days.join(', ')} | ${range}`);
}

function formatPrice(inr: number): string {
  return `₹${inr.toLocaleString('en-IN')}`;
}

function StarRating({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} out of 5 stars`}>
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

function formatReviewDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function ReviewEntry({ review, divider }: { review: LifterReview; divider: boolean }) {
  const tags = [...review.outcome_tags, ...review.result_tags];
  return (
    <article className="flex flex-col gap-2">
      <div className="flex items-start gap-4">
        <div className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-sm font-bold uppercase text-text-primary">
          {initialsFromName(review.author_name)}
        </div>
        <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
          <div>
            <p className="font-outfit text-lg capitalize text-auth-text">{review.author_name}</p>
            <p className="mt-1 font-urbanist text-sm capitalize text-dash-insight-body">{review.author_title}</p>
            <p className="mt-1 font-urbanist text-xs text-dash-text-quiet">{formatReviewDate(review.session_date)}</p>
          </div>
          <StarRating count={review.rating} />
        </div>
      </div>
      {review.comment && <p className="font-urbanist text-sm text-dash-insight-body">&ldquo;{review.comment}&rdquo;</p>}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span key={tag} className="rounded-md bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs text-dash-text-quiet">
              {humanizeTag(tag)}
            </span>
          ))}
        </div>
      )}
      {divider && <div className="h-px w-full bg-dash-card-divider" aria-hidden />}
    </article>
  );
}

function SessionOfferingCard({
  offering,
  index,
  lifterId,
  isOwnProfile,
}: {
  offering: LifterProfile['offerings'][number];
  index: number;
  lifterId: string;
  isOwnProfile: boolean;
}) {
  const tagStyle = TAG_STYLES[index % TAG_STYLES.length]!;
  return (
    <article className="dash-session-card group relative flex h-full flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <span className={`inline-flex w-fit items-center justify-center rounded-md px-3 py-1 font-outfit text-xs transition-colors duration-200 group-hover:text-dash-tag-hover-text ${tagStyle.bg} ${tagStyle.text}`}>
        {humanizeTag(offering.category)}
      </span>
      <h3 className="mt-4 font-outfit text-xl font-medium text-auth-text">{offering.title}</h3>
      {offering.description && (
        <p className="mt-2 font-urbanist text-sm leading-relaxed text-dash-text-quiet">{offering.description}</p>
      )}
      <div className="mt-auto pt-5">
        <div className="h-px w-full bg-dash-card-divider" aria-hidden />
        <div className="mt-4 flex items-center gap-4 font-outfit text-sm text-dash-text-quiet transition-colors duration-200 group-hover:text-white">
          <span className="flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert" aria-hidden />
            {offering.duration_minutes} mins
          </span>
          <span className="flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/video-camera-icon.png" alt="" className="h-[18px] w-[18px] object-contain transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert" aria-hidden />
            {DELIVERY_LABEL[offering.delivery_format] ?? humanizeTag(offering.delivery_format)}
          </span>
        </div>
        <div className="mt-4 flex items-center justify-end">
          <p className="font-outfit text-lg text-white">{formatPrice(offering.price_inr)}</p>
        </div>
        {isOwnProfile ? (
          <button
            type="button"
            disabled
            title="You can't book a session with yourself."
            className="mt-4 flex h-[44px] cursor-not-allowed items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white opacity-40"
          >
            Book Session
          </button>
        ) : (
          <Link
            href={`/book-session?lifter=${lifterId}&offering=${offering.id}`}
            className="mt-4 flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-colors duration-200 group-hover:bg-white group-hover:text-dash-tab-active-text"
          >
            Book Session
          </Link>
        )}
      </div>
    </article>
  );
}

function ReviewsModal({
  open,
  onClose,
  reviews,
}: {
  open: boolean;
  onClose: () => void;
  reviews: LifterReview[];
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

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
          {reviews.map((review, index) => (
            <ReviewEntry key={review.id} review={review} divider={index < reviews.length - 1} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LifterProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const params = useParams<{ lifterId: string }>();
  const lifterId = params?.lifterId ?? '';

  const [profile, setProfile] = useState<LifterProfile | null>(null);
  const [reviews, setReviews] = useState<LifterReview[]>([]);
  const [availabilityLines, setAvailabilityLines] = useState<string[]>([]);
  const [error, setError] = useState<'not_found' | 'generic' | null>(null);
  const [loading, setLoading] = useState(true);
  const [isReviewsModalOpen, setIsReviewsModalOpen] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !lifterId) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      // Reviews and availability are non-fatal decorations — a failure on either
      // must not blank the profile.
      const [profileRes, reviewsRes, availabilityRes] = await Promise.allSettled([
        fetchLifterProfile(lifterId, ac.signal),
        fetchLifterReviews(lifterId, { limit: 20 }, ac.signal),
        fetchLifterAvailability(lifterId, {}, ac.signal),
      ]);
      if (ac.signal.aborted) return;
      if (profileRes.status === 'rejected') {
        setError(
          profileRes.reason instanceof Error && profileRes.reason.message === 'not_found'
            ? 'not_found'
            : 'generic',
        );
      } else {
        setProfile(profileRes.value);
        setReviews(reviewsRes.status === 'fulfilled' ? reviewsRes.value.reviews : []);
        setAvailabilityLines(
          availabilityRes.status === 'fulfilled' ? formatAvailability(availabilityRes.value) : [],
        );
      }
      setLoading(false);
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, lifterId]);

  if (!isLoaded || (isSignedIn && loading)) {
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn || error || !profile) {
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center px-6">
          <p className="max-w-md text-center font-outfit text-sm text-dash-text-quiet">
            {!isSignedIn
              ? 'Sign in to view this profile.'
              : error === 'not_found'
                ? 'This lifter could not be found.'
                : 'Could not load this profile.'}
          </p>
        </div>
      </div>
    );
  }

  const visibleReviews = reviews.slice(0, 2);
  const firstName = profile.name.split(' ')[0] ?? profile.name;
  const firstNameCap = firstName ? firstName[0]!.toUpperCase() + firstName.slice(1) : firstName;
  const matchReasons = buildMatchReasons(profile, firstNameCap);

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
            <Link href={RISER_HOME_URL} className="hover:opacity-80">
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
            {profile.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.photo_url}
                alt={profile.name}
                className="h-[220px] w-full rounded-[24px] object-cover object-top sm:h-[258px] sm:w-[365px] lg:rounded-[40px]"
              />
            ) : (
              <div className="flex h-[220px] w-full items-center justify-center rounded-[24px] bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-6xl font-bold uppercase text-text-primary sm:h-[258px] sm:w-[365px] lg:rounded-[40px]">
                {initialsFromName(profile.name)}
              </div>
            )}

            <div className="flex flex-1 flex-col gap-4 rounded-[24px] border-[0.5px] border-dash-hero-panel-border bg-[rgba(0,0,0,0.06)] p-5 lg:self-stretch lg:rounded-[40px] lg:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h2 className="font-outfit text-2xl font-medium capitalize text-white lg:text-[30px]">
                    {profile.name}
                  </h2>
                  <p className="mt-2 font-outfit text-sm capitalize text-dash-text-role">{profile.title}</p>
                  {profile.match && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <MatchBadge match={profile.match.score} />
                    </div>
                  )}
                </div>

                <span className="flex shrink-0 items-center gap-3 rounded-lg bg-dash-rating-pill-bg px-4 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/rating-star-icon.png" alt="" className="h-3.5 w-3.5 object-contain" aria-hidden />
                  <span className="brand-gradient-text font-outfit text-sm">{profile.rating ?? 'New'}</span>
                  <span className="h-4 w-px bg-white/20" aria-hidden />
                  <span className="brand-gradient-text font-outfit text-sm">{profile.session_count} sessions</span>
                </span>
              </div>

              <div className="mt-auto flex flex-col gap-4 sm:flex-row sm:items-center">
                {availabilityLines.length > 0 && (
                  <div className="font-outfit text-sm leading-relaxed text-dash-text-quiet">
                    <p>Availability:</p>
                    {availabilityLines.map((line) => (
                      <p key={line} className="text-white">
                        {line}
                      </p>
                    ))}
                  </div>
                )}

                {profile.is_own_profile ? (
                  <button
                    type="button"
                    disabled
                    title="You can't book a session with yourself."
                    className="flex h-[44px] w-full shrink-0 cursor-not-allowed items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white opacity-40 sm:ml-auto sm:w-[181px]"
                  >
                    Book Session
                  </button>
                ) : (
                  <Link
                    href={`/book-session?lifter=${profile.lifter_id}`}
                    className="flex h-[44px] w-full shrink-0 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 sm:ml-auto sm:w-[181px]"
                  >
                    Book Session
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {matchReasons.length > 0 && (
          <section className="mt-10">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Why you are matched</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              Here&apos;s why {firstNameCap} is a great match for your journey
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {matchReasons.map((reason) => (
                <article
                  key={reason.key}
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
        )}

        {/* About + Success stories */}
        <section className="-mx-4 mt-10 grid grid-cols-1 gap-6 bg-dash-section-bg px-4 py-10 sm:-mx-6 sm:px-6 lg:-mx-8 lg:grid-cols-[1fr_1fr] lg:px-8 2xl:-mx-10 2xl:px-10">
          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6">
            <h2 className="font-outfit text-xl font-semibold capitalize text-auth-text lg:text-2xl">
              About {firstName}
            </h2>
            <p className="mt-4 font-urbanist text-sm leading-relaxed text-dash-insight-body">
              {profile.bio || 'This lifter has not added a bio yet.'}
            </p>
            {profile.key_achievements && (
              <>
                <h3 className="mt-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Key Achievements</h3>
                <p className="mt-4 font-urbanist text-sm leading-relaxed text-dash-insight-body">
                  {profile.key_achievements}
                </p>
              </>
            )}
            {profile.expertise_tags.length > 0 && (
              <>
                <h3 className="mt-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
                  Areas of Expertise
                </h3>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {profile.expertise_tags.map((tag) => (
                    <span key={tag} className="rounded-lg bg-dash-insight-tag-bg px-4 py-2 font-outfit text-sm capitalize">
                      <span className="brand-gradient-text">{humanizeTag(tag)}</span>
                    </span>
                  ))}
                </div>
              </>
            )}
            {profile.certifications.length > 0 && (
              <>
                <h3 className="mt-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Certifications</h3>
                <ul className="mt-4 flex flex-col gap-2">
                  {profile.certifications.map((cert) => (
                    <li key={cert.name} className="font-urbanist text-sm text-dash-insight-body">
                      {cert.name}
                      {cert.issuer ? ` — ${cert.issuer}` : ''}
                      {cert.year ? ` (${cert.year})` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
                Riser&apos;s Success Stories
              </h2>
              {reviews.length > 2 && (
                <button
                  type="button"
                  onClick={() => setIsReviewsModalOpen(true)}
                  className="flex shrink-0 items-center gap-2 font-outfit text-sm font-medium text-dash-link-teal hover:opacity-80"
                >
                  View All
                  <svg viewBox="0 0 20 10" fill="none" className="h-2.5 w-5" aria-hidden>
                    <path d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>

            {visibleReviews.length > 0 ? (
              <div className="mt-4 flex flex-col gap-4">
                {visibleReviews.map((review, index) => (
                  <ReviewEntry key={review.id} review={review} divider={index < visibleReviews.length - 1} />
                ))}
              </div>
            ) : (
              <p className="mt-4 font-urbanist text-sm text-dash-insight-body">
                No reviews yet — be the first riser to book a session.
              </p>
            )}
          </div>
        </section>

        {/* Sessions & Offerings */}
        {profile.offerings.length > 0 && (
          <section className="mt-10">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Sessions &amp; Offerings</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Sessions designed to help you grow</p>

            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {profile.offerings.map((offering, index) => (
                <SessionOfferingCard
                  key={offering.id}
                  offering={offering}
                  index={index}
                  lifterId={profile.lifter_id}
                  isOwnProfile={profile.is_own_profile}
                />
              ))}
            </div>
          </section>
        )}

        <section className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div
            className="rounded-[40px] border border-white/10 bg-dash-card-bg bg-cover bg-center p-6 sm:p-8"
            style={{ backgroundImage: 'url(/images/career-journey-grid.png)' }}
          >
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
              {firstNameCap}&apos;s Current Position
            </h2>
            <div className="mt-6">
              <CurrentPositionCard profile={profile} />
            </div>
          </div>

          <div className="rounded-[40px] border border-white/10 bg-dash-card-bg p-6 sm:p-8">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
              Latest Insights from {firstNameCap}
            </h2>
            <div className="mt-6">
              <InsightsComingSoon />
            </div>
          </div>
        </section>
      </main>

      <ReviewsModal open={isReviewsModalOpen} onClose={() => setIsReviewsModalOpen(false)} reviews={reviews} />
    </div>
  );
}
