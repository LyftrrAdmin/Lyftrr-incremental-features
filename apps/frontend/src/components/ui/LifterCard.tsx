import Link from 'next/link';
import { humanizeTag } from '@/lib/connect';

export type LifterData = {
  id: string;
  name: string;
  role: string;
  /** Omitted when the matching engine has no score for this lifter — badge is hidden. */
  match?: number;
  bio: string;
  skills: string[];
  /** null → not yet rated */
  rating?: number | null;
  sessions?: number;
  /** Fallback footer stat when a session count isn't available (connect list DTO). */
  reviews?: number;
  avatar?: string;
};

function StarIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 fill-accent-gold" aria-hidden>
      <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
    </svg>
  );
}

export function MatchBadge({ match }: { match: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-dash-match-badge-bg px-2.5 py-1 text-xs font-normal text-text-secondary">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/match-target-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
      {match}% Match
    </span>
  );
}

export function LifterCard({
  lifter,
  className = 'w-full',
  viewProfileHref = '/connect-lifter',
  bookSessionHref = '/settings/subscription',
}: {
  lifter: LifterData;
  className?: string;
  viewProfileHref?: string;
  bookSessionHref?: string;
}) {
  return (
    <article
      className={`flex shrink-0 snap-start flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-4 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] ${className}`}
    >
      <div className="flex items-start gap-3">
        {lifter.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lifter.avatar} alt={lifter.name} className="h-[99px] w-[99px] shrink-0 rounded-full object-cover" />
        ) : (
          <div className="flex h-[99px] w-[99px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-lg font-bold uppercase text-text-primary">
            {lifter.name.split(' ').map((n) => n[0]).join('')}
          </div>
        )}
        <div className="min-w-0 pt-1">
          <p className="truncate font-outfit text-[18px] font-medium capitalize text-auth-text">{lifter.name}</p>
          <p className="truncate font-outfit text-sm capitalize text-dash-text-role">{lifter.role}</p>
          {lifter.match !== undefined && (
            <div className="mt-2">
              <MatchBadge match={lifter.match} />
            </div>
          )}
        </div>
      </div>

      <p className={`mt-3 line-clamp-3 flex-1 font-urbanist text-sm leading-relaxed text-text-muted ${lifter.bio ? '' : 'italic opacity-60'}`}>
        {lifter.bio || 'No bio yet.'}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {lifter.skills.map((skill) => (
          <span key={skill} className="rounded-md bg-dash-insight-tag-bg px-2.5 py-1 text-xs font-medium">
            <span className="brand-gradient-text">{humanizeTag(skill)}</span>
          </span>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-3 border-t border-dash-card-divider pt-3 font-outfit text-sm text-dash-text-quiet">
        <span className="flex items-center gap-1">
          <StarIcon />
          {lifter.rating ?? 'New'}
        </span>
        {(lifter.sessions !== undefined || lifter.reviews !== undefined) && (
          <>
            <span aria-hidden>|</span>
            <span>
              {lifter.sessions !== undefined
                ? `${lifter.sessions} sessions`
                : `${lifter.reviews} reviews`}
            </span>
          </>
        )}
      </div>

      <div className="mt-4 flex gap-2">
        <Link
          href={viewProfileHref}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-dash-view-profile-bg font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
        >
          View Profile
        </Link>
        <Link
          href={bookSessionHref}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
        >
          Book Session
        </Link>
      </div>
    </article>
  );
}
