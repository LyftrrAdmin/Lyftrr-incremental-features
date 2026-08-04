'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import {
  fetchLifters,
  initialsFromName,
  parsePriceRange,
  type ExperienceBand,
  type LifterCard,
} from '@/lib/connect';
import { fetchCompatiblePeers, sendConnectRequest, type PeerCard as PeerCardData } from '@/lib/peer-connect';
import { experienceLabel } from '@/lib/user-profile';

type Tab = 'experts' | 'peers';

const FILTER_OPTIONS = {
  industry: ['Any', 'Technology', 'Finance', 'Healthcare', 'E-commerce'],
  experience: [
    { label: 'Any', value: '' as const },
    { label: '0–2 years', value: '0-2' as const },
    { label: '3–5 years', value: '3-5' as const },
    { label: '6–10 years', value: '6-10' as const },
    { label: '10–15 years', value: '10-15' as const },
    { label: '15+ years', value: '15+' as const },
  ],
  priceRange: ['Any', 'Rs 500–2,000', 'Rs 2,000–5,000', 'Rs 5,000+'],
};

const PAGE_SIZE = 9;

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

function StarRating({ rating }: { rating: number }) {
  const filled = Math.floor(rating) + (rating % 1 >= 0.5 ? 1 : 0);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < filled} />
      ))}
    </span>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none rounded-md border border-white/[0.08] bg-surface-2 px-3 py-2 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

function ExpertCard({ lifter }: { lifter: LifterCard }) {
  const initials = initialsFromName(lifter.name);

  return (
    <article className="relative flex flex-col rounded-card border border-white/[0.06] bg-surface p-5">
      <div className="mb-3">
        {lifter.photo_url ? (
          <img
            src={lifter.photo_url}
            alt={lifter.name}
            className="mb-2.5 h-12 w-12 rounded-full object-cover"
          />
        ) : (
          <div
            className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-full bg-accent-gold/20 text-sm font-bold text-accent-gold"
            aria-hidden
          >
            {initials}
          </div>
        )}
        <p className="text-sm font-semibold text-text-primary">{lifter.name}</p>
        <p className="mt-0.5 text-xs text-text-secondary">{lifter.title || '—'}</p>
      </div>

      {lifter.expertise_tags.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {lifter.expertise_tags.map((tag) => (
            <Badge key={tag} variant="cyan" className="!px-3 !py-1">
              {tag}
            </Badge>
          ))}
        </div>
      )}

      {lifter.price ? (
        <p className="mb-2 text-xs font-medium text-text-secondary">
          Rs {lifter.price.min_inr.toLocaleString('en-IN')} – Rs{' '}
          {lifter.price.max_inr.toLocaleString('en-IN')}/session
        </p>
      ) : (
        <p className="mb-2 text-xs text-text-muted">Pricing on request</p>
      )}

      {lifter.rating !== null ? (
        <div className="mb-2 flex items-center gap-2">
          <StarRating rating={lifter.rating} />
          <span className="text-xs text-text-secondary">
            {lifter.rating} ({lifter.review_count} reviews)
          </span>
        </div>
      ) : (
        <p className="mb-2 text-xs text-text-muted">No ratings yet</p>
      )}

      <div className="mb-4 flex items-center gap-2">
        <span
          className={[
            'h-2 w-2 shrink-0 rounded-full',
            lifter.bookable ? 'bg-accent-green' : 'bg-accent-gold',
          ].join(' ')}
          aria-hidden
        />
        <span
          className={[
            'text-xs',
            lifter.bookable ? 'text-accent-green' : 'text-accent-gold',
          ].join(' ')}
        >
          {lifter.bookable ? 'Available to book' : 'Browse only — upgrade to Accelerate'}
        </span>
      </div>

      <Link
        href={`/lifter/${lifter.lifter_id}`}
        className="mt-auto inline-flex w-full items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium !bg-accent-cyan !text-base transition-all hover:!opacity-90"
      >
        View Profile
      </Link>
    </article>
  );
}

function PeerCard({
  peer,
  onConnect,
  connecting,
  requested,
}: {
  peer: PeerCardData;
  onConnect: (peerId: string) => void;
  connecting: boolean;
  requested: boolean;
}) {
  const initials = initialsFromName(peer.name);

  return (
    <article className="relative flex flex-col rounded-card border border-white/[0.06] bg-surface p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          {peer.avatar_url ? (
            <img src={peer.avatar_url} alt={peer.name} className="h-12 w-12 rounded-full object-cover" />
          ) : (
            <div
              className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-gold/20 text-sm font-bold text-accent-gold"
              aria-hidden
            >
              {initials}
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-text-primary">{peer.name}</p>
            <p className="mt-0.5 text-xs text-text-secondary">{peer.current_role || '—'}</p>
          </div>
        </div>
        {peer.match_score !== null && (
          <Badge variant="cyan" className="!px-2.5 !py-1 shrink-0">
            {Math.round(peer.match_score)}% Match
          </Badge>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {peer.current_company && (
          <span className="rounded-md bg-surface-2 px-2.5 py-1 text-xs text-text-secondary">
            {peer.current_company}
          </span>
        )}
        {peer.industry && (
          <span className="rounded-md bg-surface-2 px-2.5 py-1 text-xs text-text-secondary">
            {peer.industry}
          </span>
        )}
        {peer.years_experience && (
          <span className="rounded-md bg-surface-2 px-2.5 py-1 text-xs text-text-secondary">
            {experienceLabel(peer.years_experience)}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => onConnect(peer.peer_id)}
        disabled={connecting || requested}
        className="mt-auto inline-flex w-full items-center justify-center rounded-md !bg-accent-cyan px-3 py-1.5 text-sm font-medium !text-base transition-all hover:!opacity-90 disabled:cursor-default disabled:opacity-60"
      >
        {requested ? 'Request sent' : connecting ? 'Sending…' : 'Connect'}
      </button>
    </article>
  );
}

export default function ConnectPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('experts');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sortBy, setSortBy] = useState('Highest Rated');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [filters, setFilters] = useState({
    industry: 'Any',
    experience: '',
    priceRange: 'Any',
  });

  const [lifters, setLifters] = useState<LifterCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [peers, setPeers] = useState<PeerCardData[]>([]);
  const [peersTotal, setPeersTotal] = useState(0);
  const [peersPage, setPeersPage] = useState(1);
  const [peersLoading, setPeersLoading] = useState(false);
  const [peersLoadingMore, setPeersLoadingMore] = useState(false);
  const [peersError, setPeersError] = useState<string | null>(null);
  const [connectingPeerId, setConnectingPeerId] = useState<string | null>(null);
  const [requestedPeerIds, setRequestedPeerIds] = useState<Set<string>>(new Set());

  // Debounce the search box so each keystroke doesn't fire a request.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const buildQuery = useCallback(
    (pageNum: number) => {
      const price = parsePriceRange(filters.priceRange);
      return {
        page: pageNum,
        limit: PAGE_SIZE,
        industry: filters.industry !== 'Any' ? filters.industry : undefined,
        experience: (filters.experience || undefined) as ExperienceBand | undefined,
        q: debouncedQ || undefined,
        ...price,
      };
    },
    [filters, debouncedQ],
  );

  useEffect(() => {
    if (!isLoaded || !isSignedIn || activeTab !== 'experts') return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      setPage(1);
      try {
        const res = await fetchLifters(buildQuery(1), ac.signal);
        if (ac.signal.aborted) return;
        setLifters(res.lifters);
        setTotal(res.total);
        setPage(res.page);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setError(
          err instanceof Error && err.message === 'riser_only'
            ? 'Connect is for Risers. Visit your Lifter home instead.'
            : 'Could not load experts.',
        );
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, activeTab, buildQuery]);

  const loadMore = () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    fetchLifters(buildQuery(nextPage))
      .then((res) => {
        setLifters((prev) => [...prev, ...res.lifters]);
        setTotal(res.total);
        setPage(res.page);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  useEffect(() => {
    if (!isLoaded || !isSignedIn || activeTab !== 'peers') return;
    const ac = new AbortController();
    void (async () => {
      setPeersLoading(true);
      setPeersError(null);
      try {
        const res = await fetchCompatiblePeers({ page: 1, limit: PAGE_SIZE }, ac.signal);
        if (ac.signal.aborted) return;
        setPeers(res.peers);
        setPeersTotal(res.total);
        setPeersPage(res.page);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        setPeersError(
          err instanceof Error && err.message === 'riser_only'
            ? 'Connect is for Risers. Visit your Lifter home instead.'
            : 'Could not load peers.',
        );
      } finally {
        if (!ac.signal.aborted) setPeersLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, activeTab]);

  const loadMorePeers = () => {
    const nextPage = peersPage + 1;
    setPeersLoadingMore(true);
    fetchCompatiblePeers({ page: nextPage, limit: PAGE_SIZE })
      .then((res) => {
        setPeers((prev) => [...prev, ...res.peers]);
        setPeersTotal(res.total);
        setPeersPage(res.page);
      })
      .catch(() => {})
      .finally(() => setPeersLoadingMore(false));
  };

  const handleConnect = (peerId: string) => {
    setConnectingPeerId(peerId);
    sendConnectRequest(peerId)
      .then(() => {
        setRequestedPeerIds((prev) => new Set(prev).add(peerId));
        setTimeout(() => {
          setPeers((prev) => prev.filter((p) => p.peer_id !== peerId));
          setRequestedPeerIds((prev) => {
            const next = new Set(prev);
            next.delete(peerId);
            return next;
          });
        }, 1500);
      })
      .catch(() => {
        setPeersError('Could not send connect request. Try again.');
      })
      .finally(() => setConnectingPeerId(null));
  };

  const displayedLifters = useMemo(() => {
    // Search is server-side (via the `q` query param); only sorting is local.
    const list = [...lifters];
    if (sortBy === 'Highest Rated') {
      list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sortBy === 'Lowest Price') {
      list.sort((a, b) => (a.price?.min_inr ?? Infinity) - (b.price?.min_inr ?? Infinity));
    } else if (sortBy === 'Most Reviews') {
      list.sort((a, b) => b.review_count - a.review_count);
    }
    return list;
  }, [lifters, sortBy]);

  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (filters.industry !== 'Any') chips.push(filters.industry);
    if (filters.experience) {
      const label = FILTER_OPTIONS.experience.find((e) => e.value === filters.experience)?.label;
      if (label) chips.push(label);
    }
    if (filters.priceRange !== 'Any') chips.push(filters.priceRange);
    return chips;
  }, [filters]);

  const removeFilterChip = (chip: string) => {
    if (chip === filters.industry) setFilters((f) => ({ ...f, industry: 'Any' }));
    else if (FILTER_OPTIONS.experience.some((e) => e.label === chip)) {
      setFilters((f) => ({ ...f, experience: '' }));
    } else if (chip === filters.priceRange) {
      setFilters((f) => ({ ...f, priceRange: 'Any' }));
    }
  };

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
        <p className="text-sm text-text-secondary">Sign in to find experts and peers.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-7">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">Connect</h1>
        <p className="mt-1 text-xs text-text-secondary">
          Find experts and peers matched to your career trajectory.
        </p>
      </header>

      <div className="mb-4 flex gap-6 border-b border-white/[0.06] pl-3">
        {(['experts', 'peers'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={[
              'pb-2.5 text-sm font-medium capitalize transition-colors',
              tab === 'peers' ? 'ml-3' : '',
              activeTab === tab
                ? 'relative text-accent-cyan after:absolute after:-bottom-px after:-left-3 after:-right-3 after:h-0.5 after:bg-accent-cyan'
                : 'text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === 'experts' ? (
        <>
          <div className="mb-3 flex items-center gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by role, skill, or industry…"
              className="flex-1 rounded-lg border border-white/[0.08] bg-surface-2 px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none transition-colors focus:border-accent-cyan"
            />
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-surface-2 px-4 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4" aria-hidden>
                <path strokeLinecap="round" d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              Filters
            </button>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="shrink-0 rounded-lg border border-white/[0.08] bg-surface-2 px-4 py-2.5 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan"
            >
              <option>Highest Rated</option>
              <option>Lowest Price</option>
              <option>Most Reviews</option>
            </select>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {activeFilterChips.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => removeFilterChip(filter)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent-cyan/20 px-2.5 py-1 text-xs font-medium text-accent-cyan transition-colors hover:bg-accent-cyan/30"
                >
                  {filter}
                  <span aria-hidden>×</span>
                </button>
              ))}
            </div>
          )}

          {filtersOpen && (
            <section className="mb-6 rounded-card border border-white/[0.06] bg-surface p-4">
              <div className="grid grid-cols-3 gap-4">
                <FilterSelect
                  label="Industry"
                  value={filters.industry}
                  options={FILTER_OPTIONS.industry}
                  onChange={(v) => setFilters((prev) => ({ ...prev, industry: v }))}
                />
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">Experience</span>
                  <select
                    value={filters.experience}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, experience: e.target.value }))
                    }
                    className="appearance-none rounded-md border border-white/[0.08] bg-surface-2 px-3 py-2 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan"
                  >
                    {FILTER_OPTIONS.experience.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <FilterSelect
                  label="Price Range"
                  value={filters.priceRange}
                  options={FILTER_OPTIONS.priceRange}
                  onChange={(v) => setFilters((prev) => ({ ...prev, priceRange: v }))}
                />
              </div>
            </section>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <p className="text-sm text-text-muted">Loading experts…</p>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center py-16">
              <p className="text-sm text-text-secondary">{error}</p>
            </div>
          ) : displayedLifters.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-card border border-white/[0.06] bg-surface py-16">
              <p className="text-sm font-medium text-text-primary">No experts found</p>
              <p className="mt-1 text-xs text-text-muted">
                {total === 0
                  ? 'Approved Lifters will appear here once they join the platform.'
                  : 'Try adjusting your search or filters.'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-4">
                {displayedLifters.map((lifter) => (
                  <ExpertCard key={lifter.lifter_id} lifter={lifter} />
                ))}
              </div>

              {lifters.length < total && (
                <div className="mt-3 flex items-center justify-center gap-4">
                  <p className="text-sm text-text-muted">
                    Showing {lifters.length} of {total} experts.
                  </p>
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="-ml-2 text-sm font-medium text-accent-cyan transition-colors hover:underline disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading…' : 'Load More'}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : peersLoading ? (
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-text-muted">Loading peers…</p>
        </div>
      ) : peersError ? (
        <div className="flex items-center justify-center py-16">
          <p className="text-sm text-text-secondary">{peersError}</p>
        </div>
      ) : peers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-card border border-white/[0.06] bg-surface py-16">
          <p className="text-sm font-medium text-text-primary">No peers found</p>
          <p className="mt-1 text-xs text-text-muted">
            Connect with professionals at a similar career stage — check back as more Risers join.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4">
            {peers.map((peer) => (
              <PeerCard
                key={peer.peer_id}
                peer={peer}
                onConnect={handleConnect}
                connecting={connectingPeerId === peer.peer_id}
                requested={requestedPeerIds.has(peer.peer_id)}
              />
            ))}
          </div>

          {peers.length < peersTotal && (
            <div className="mt-3 flex items-center justify-center gap-4">
              <p className="text-sm text-text-muted">
                Showing {peers.length} of {peersTotal} peers.
              </p>
              <button
                type="button"
                onClick={loadMorePeers}
                disabled={peersLoadingMore}
                className="-ml-2 text-sm font-medium text-accent-cyan transition-colors hover:underline disabled:opacity-50"
              >
                {peersLoadingMore ? 'Loading…' : 'Load More'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
