'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { fetchLifterProfile, initialsFromName, type LifterProfile } from '@/lib/connect';

const DELIVERY_LABEL: Record<string, string> = {
  video_call: 'Video Call',
  async_feedback: 'Async Written Feedback',
  chat: 'Chat',
};

function formatPrice(inr: number): string {
  return `₹${inr.toLocaleString('en-IN')}`;
}

// Backend sends snake_case keys (e.g. "api_design", "skill_coaching"); render them human-readable.
function humanize(key: string): string {
  return key
    .split('_')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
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

function StarRating({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < count} />
      ))}
    </span>
  );
}

export default function LifterProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const params = useParams<{ lifterId: string }>();
  const lifterId = params?.lifterId ?? '';

  const [profile, setProfile] = useState<LifterProfile | null>(null);
  const [error, setError] = useState<'not_found' | 'generic' | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !lifterId) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchLifterProfile(lifterId, ac.signal);
        if (!ac.signal.aborted) setProfile(data);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setError(err instanceof Error && err.message === 'not_found' ? 'not_found' : 'generic');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, lifterId]);

  if (!isLoaded || (isSignedIn && loading)) {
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

  if (error === 'not_found') {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">This Lifter profile isn’t available.</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Could not load this profile.</p>
      </div>
    );
  }

  const initials = initialsFromName(profile.name) || '?';
  const ratingRounded = profile.rating ? Math.round(profile.rating) : 0;

  return (
    <div className="flex min-h-full">
      {/* Left profile sidebar */}
      <aside className="w-[460px] shrink-0 px-8 py-7">
        <div>
          <div className="flex flex-col items-center text-center">
            {profile.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- external avatar URL
              <img src={profile.photo_url} alt={profile.name} className="mb-3 h-16 w-16 rounded-full object-cover" />
            ) : (
              <div
                className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-accent-gold/20 text-lg font-bold text-accent-gold"
                aria-hidden
              >
                {initials}
              </div>
            )}
            <h1 className="text-lg font-bold text-text-primary">{profile.name}</h1>
            <p className="mt-0.5 text-xs text-text-secondary">{profile.title}</p>

            <div className="mt-2.5 flex flex-wrap justify-center gap-2">
              {profile.verified && (
                <Badge variant="green" className="!py-1">
                  <span aria-hidden>✓&nbsp; </span>
                  Verified
                </Badge>
              )}
              {profile.industry && (
                <Badge variant="cyan" className="!py-1">
                  {profile.industry}
                </Badge>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 text-xs leading-relaxed text-text-secondary">{profile.bio}</p>
          )}

          {profile.expertise_tags.length > 0 && (
            <>
              <h2 className="mt-5 mb-2 text-sm font-semibold text-text-primary">Expertise</h2>
              <div className="flex flex-wrap gap-1.5">
                {profile.expertise_tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center rounded-md border border-accent-gold/50 bg-accent-gold/10 px-2.5 py-1 text-xs font-medium text-accent-gold"
                  >
                    {humanize(tag)}
                  </span>
                ))}
              </div>
            </>
          )}

          <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-muted">
            <span><span className="text-white">{profile.session_count}</span> sessions</span>
            <span><span className="text-white">{profile.rating ?? '—'}</span> avg rating</span>
            {profile.years_experience && (
              <span><span className="text-white">{profile.years_experience}</span> yrs experience</span>
            )}
          </div>

          {profile.certifications.length > 0 && (
            <>
              <h2 className="mt-5 mb-2 text-sm font-semibold text-text-primary">Certifications</h2>
              <ul className="space-y-1.5">
                {profile.certifications.map((cert) => (
                  <li key={cert.name} className="flex items-start gap-2 text-xs text-text-secondary">
                    <span className="shrink-0 text-accent-gold" aria-hidden>✦</span>
                    <span>
                      {cert.name}
                      {cert.issuer && <span className="text-text-muted"> · {cert.issuer}</span>}
                      {cert.year && <span className="text-text-muted"> ({cert.year})</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {profile.linkedin_url && (
            <a
              href={profile.linkedin_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block text-xs font-semibold text-accent-cyan hover:underline"
            >
              View LinkedIn ↗
            </a>
          )}
        </div>
      </aside>

      <div className="w-px shrink-0 self-stretch bg-divider" aria-hidden />

      {/* Right content */}
      <div className="min-w-0 flex-1 space-y-5 px-8 py-7">
        {profile.key_achievements && (
          <section className="rounded-card border border-white/[0.06] bg-surface p-5">
            <h2 className="mb-2 text-sm font-semibold text-text-primary">Key Achievements</h2>
            <p className="text-sm leading-relaxed text-text-secondary">{profile.key_achievements}</p>
          </section>
        )}

        <section>
          <h2 className="mb-3 text-sm font-semibold text-text-primary">Offerings</h2>
          {profile.offerings.length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {profile.offerings.map((offering) => (
                <article
                  key={offering.id}
                  className="flex flex-col rounded-card border border-white/[0.06] bg-surface p-4"
                >
                  <div className="mb-2 flex w-full flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="text-sm font-semibold text-text-primary">{offering.title}</h3>
                    <Badge variant="cyan" className="shrink-0 !px-2 !py-1">
                      {humanize(offering.category)}
                    </Badge>
                  </div>
                  <p className="mb-1 text-xs text-text-muted">
                    {offering.duration_minutes} min · {DELIVERY_LABEL[offering.delivery_format] ?? offering.delivery_format}
                  </p>
                  {offering.description && (
                    <p className="mb-2 text-xs leading-relaxed text-text-secondary">{offering.description}</p>
                  )}
                  <p className="mb-3 text-sm font-semibold text-accent-gold">{formatPrice(offering.price_inr)}</p>
                  <div className="mt-auto">
                    {profile.bookable ? (
                      <Button size="sm" disabled className="w-full !bg-accent-gold !text-base" title="Booking coming soon">
                        Book — coming soon
                      </Button>
                    ) : (
                      <a
                        href="/settings"
                        className="inline-flex w-full items-center justify-center rounded-md bg-accent-gold px-3 py-1.5 text-sm font-semibold text-base hover:opacity-90"
                      >
                        Upgrade to book
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-text-secondary">This Lifter hasn’t published any offerings yet.</p>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold text-text-primary">Reviews</h2>
          {profile.review_count > 0 && profile.rating ? (
            <div className="flex items-center gap-3">
              <span className="text-3xl font-bold text-accent-gold">{profile.rating}</span>
              <div>
                <StarRating count={ratingRounded} />
                <p className="mt-0.5 text-xs text-text-muted">Based on {profile.review_count} reviews</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-text-secondary">No reviews yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
