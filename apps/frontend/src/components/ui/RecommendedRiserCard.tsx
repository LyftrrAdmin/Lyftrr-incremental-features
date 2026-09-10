import Link from 'next/link';
import { humanizeTag } from '@/lib/connect';
import type { RecommendedRiser } from '@/lib/lifter-dashboard-extras';

// Structurally mirrors LifterCard.tsx (avatar/name/role/match-badge/bio/
// skill-tags/footer-stat/two-buttons) for the reverse case: a Lifter
// discovering Risers instead of a Riser discovering Lifters. "+Connect"
// replaces "Book Session"; the footer stat is a real accepted-connection
// count rather than a rating (Risers aren't rated).
export function RecommendedRiserCard({
  riser,
  className = 'w-full',
  viewProfileHref,
  onConnect,
  connectionState = 'idle',
}: {
  riser: RecommendedRiser;
  className?: string;
  viewProfileHref: string;
  onConnect?: () => void;
  connectionState?: 'idle' | 'connecting' | 'pending' | 'accepted' | 'declined';
}) {
  const connectLabel =
    connectionState === 'connecting'
      ? 'Connecting…'
      : connectionState === 'pending'
        ? 'Requested'
        : connectionState === 'accepted'
          ? 'Connected'
          : connectionState === 'declined'
            ? 'Not Available'
            : '+ Connect';
  const title = [riser.current_role, riser.current_company].filter(Boolean).join(', ');

  return (
    <article
      className={`flex shrink-0 snap-start flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-4 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] ${className}`}
    >
      <div className="flex items-start gap-3">
        {riser.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={riser.avatar_url} alt={riser.name} className="h-[99px] w-[99px] shrink-0 rounded-full object-cover" />
        ) : (
          <div className="flex h-[99px] w-[99px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-lg font-bold uppercase text-text-primary">
            {riser.name.split(' ').map((n) => n[0]).join('')}
          </div>
        )}
        <div className="min-w-0 pt-1">
          <p className="truncate font-outfit text-[20px] font-medium capitalize text-auth-text">{riser.name}</p>
          {title && <p className="truncate font-outfit text-sm capitalize text-dash-text-role">{title}</p>}
          <div className="mt-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-dash-match-badge-bg px-2.5 py-1 text-sm font-normal text-dash-match-pct-text">
              {riser.match_pct}% Match
            </span>
          </div>
        </div>
      </div>

      {/* Always rendered (even empty) so its flex-1 can absorb the extra
          height once the card is stretched to match a taller sibling —
          matches LifterCard.tsx's same pattern. */}
      <p className={`mt-3 line-clamp-3 flex-1 font-urbanist text-sm leading-relaxed text-dash-text-body-muted ${riser.bio ? '' : 'italic opacity-60'}`}>
        {riser.bio || 'No bio yet.'}
      </p>

      {riser.skills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {riser.skills.map((skill) => (
            <span key={skill} className="rounded-md bg-dash-insight-tag-bg px-2.5 py-1 text-xs font-medium">
              <span className="brand-gradient-text">{humanizeTag(skill)}</span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-center gap-1 border-t border-dash-card-divider pt-3 font-outfit text-[16px] text-dash-connections-text">
        <span>
          {riser.connections_count} connection{riser.connections_count === 1 ? '' : 's'}
        </span>
      </div>

      <div className="mt-4 flex gap-2">
        <Link
          href={viewProfileHref}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-dash-view-profile-bg font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
        >
          View Profile
        </Link>
        <button
          type="button"
          onClick={onConnect}
          disabled={connectionState !== 'idle'}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {connectLabel}
        </button>
      </div>
    </article>
  );
}
