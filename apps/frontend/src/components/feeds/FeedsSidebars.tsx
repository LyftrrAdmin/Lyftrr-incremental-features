'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  fetchMyAnalytics,
  fetchSavedArticles,
  fetchTrendingArticles,
  fetchSuggestions,
  DEMO_FILL_ENABLED,
  type FeedAnalytics,
  type PostView,
  type TrendingArticle,
  type RiserSuggestion,
  type LifterSuggestion,
} from '@/lib/feed-api';
import { formatCount } from '@/lib/feed-formatters';
import { sendConnectRequest, ConnectRequestError, riserConnectHref } from '@/lib/peer-connect';
import { IncomingRequestsCard } from '@/components/connections/IncomingRequestsCard';
import {
  MOCK_SUGGESTIONS as DEMO_SUGGESTIONS,
  MOCK_SAVED_ARTICLES as DEMO_SAVED_ARTICLES,
  MOCK_TRENDING_ARTICLES as DEMO_TRENDING_ARTICLES,
  getMockBookmarkedSlugs,
  FEED_BOOKMARK_CHANGED_EVENT,
} from '@/lib/feed-mock-data';

// Fake filler cards only exist in demo mode (NEXT_PUBLIC_FEED_MOCK=true); otherwise only real database content shows.
const MOCK_SAVED_ARTICLES = DEMO_FILL_ENABLED ? DEMO_SAVED_ARTICLES : [];
const MOCK_TRENDING_ARTICLES = DEMO_FILL_ENABLED ? DEMO_TRENDING_ARTICLES : [];
const MOCK_SUGGESTIONS = DEMO_FILL_ENABLED
  ? DEMO_SUGGESTIONS
  : { risers: [], lifters: [] };

export function HeartIcon({
  filled = false,
  className = 'h-4 w-4',
}: {
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <path
        d="M8 13.5s-5-3.2-5-6.8a3 3 0 0 1 5.2-2.1A3 3 0 0 1 13 6.7c0 3.6-5 6.8-5 6.8Z"
        fill={filled ? '#FF0404' : '#FF4D6D'}
      />
    </svg>
  );
}

export function FeedsCommentIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-feeds-meta-text ${className}`}
      style={{
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskImage: 'url(/images/feeds-comment-icon.png)',
        maskImage: 'url(/images/feeds-comment-icon.png)',
      }}
    />
  );
}

export function FeedsRepostIcon({ className = 'h-[13px] w-[13px] shrink-0' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-feeds-meta-text ${className}`}
      style={{
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskImage: 'url(/images/feeds-repost-icon.png)',
        maskImage: 'url(/images/feeds-repost-icon.png)',
      }}
    />
  );
}

export function EngagementBar({
  likes = '100',
  comments = '30',
  reposts = '10',
}: {
  likes?: string;
  comments?: string;
  reposts?: string;
}) {
  return (
    <div className="mt-3 flex items-center gap-6">
      <button type="button" className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text">
        <HeartIcon />
        {likes}
      </button>
      <button type="button" className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text">
        <FeedsCommentIcon />
        {comments}
      </button>
      <button type="button" aria-label="Repost" className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text">
        <FeedsRepostIcon className="h-[13px] w-[13px] shrink-0 rotate-90" />
        {reposts}
      </button>
    </div>
  );
}

export function AnalyticsMetricsGrid({
  analytics,
  loading,
}: {
  analytics: FeedAnalytics | null;
  loading: boolean;
}) {
  const items = [
    { label: 'Impressions', value: formatCount(analytics?.impressions ?? 0) },
    { label: 'Posts', value: formatCount(analytics?.posts ?? 0) },
    { label: 'Articles', value: formatCount(analytics?.articles ?? 0) },
    { label: 'Comments', value: formatCount(analytics?.comments ?? 0) },
    { label: 'Likes', value: formatCount(analytics?.likes ?? 0) },
    { label: 'Saves', value: formatCount(analytics?.saves ?? 0) },
  ];

  if (loading) {
    return (
      <div className="grid grid-cols-3 grid-rows-2 gap-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-16 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="relative grid grid-cols-3 grid-rows-2">
      {items.map((item, index) => {
        const row = Math.floor(index / 3);
        const col = index % 3;
        const isCheckerLight = (row + col) % 2 === 0;
        const cellAlignClass =
          col === 0 ? 'items-start pl-3 pr-2' : 'items-center px-2';
        return (
          <div
            key={item.label}
            className={`flex flex-col justify-center py-3.5 ${cellAlignClass} ${
              isCheckerLight ? 'bg-white/[0.03]' : 'bg-transparent'
            }`}
          >
            <div className={`flex flex-col items-start gap-1 ${col > 0 ? 'min-w-[52px]' : ''}`}>
              <p className="brand-gradient-text font-outfit text-[22px] font-medium leading-tight">
                {item.value}
              </p>
              <p className="font-outfit text-[12.5px] font-normal text-dash-text-quiet">
                {item.label}
              </p>
            </div>
          </div>
        );
      })}
      {/* Soft inset hairline dividers matching Figma */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-2.5 top-1/2 z-10 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-white/[0.22] to-transparent"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-2 left-1/3 z-10 w-px bg-gradient-to-b from-transparent via-white/[0.22] to-transparent"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-2 left-2/3 z-10 w-px bg-gradient-to-b from-transparent via-white/[0.22] to-transparent"
      />
    </div>
  );
}

export function InsightCard({
  title,
  likes = 100,
  readTime,
  href,
}: {
  title: string;
  likes?: number;
  readTime?: string | null;
  href?: string;
}) {
  return (
    <article className="relative flex shrink-0 flex-col gap-2.5 rounded-[14px] border border-white/[0.12] bg-gradient-to-r from-dash-icon-bg/35 via-dash-section-bg/75 to-dash-card-bg/95 px-3.5 py-3 shadow-[0px_0px_8px_0px_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-2">
        <p className="font-outfit text-[13px] font-normal leading-[1.35] text-auth-text line-clamp-2">
          {title}
        </p>
        <span className="flex shrink-0 items-center gap-1 font-outfit text-xs font-normal text-feeds-like-count">
          <HeartIcon filled className="h-[13px] w-[13px]" />
          {likes}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2">
        {readTime ? (
          <span className="brand-gradient-text font-outfit text-[11px] font-normal">
            {readTime}
          </span>
        ) : (
          <span />
        )}
        {href ? (
          <Link
            href={href}
            className="flex h-[25px] min-w-[88px] items-center justify-center rounded-[6px] bg-auth-btn px-3 font-outfit text-[11.5px] font-normal text-white transition-opacity hover:opacity-90"
          >
            Read Insight
          </Link>
        ) : (
          <button
            type="button"
            className="flex h-[25px] min-w-[88px] items-center justify-center rounded-[6px] bg-auth-btn px-3 font-outfit text-[11.5px] font-normal text-white"
          >
            Read Insight
          </button>
        )}
      </div>
    </article>
  );
}

export function PersonSuggestionRow({
  id,
  name,
  match,
  avatar,
  actionType,
  connectStatus = 'none',
  profileHref,
  onConnectChanged,
}: {
  id: string;
  name: string;
  match?: string | null;
  avatar: string | null;
  actionType: 'connect' | 'profile';
  connectStatus?: 'none' | 'pending_sent' | 'pending_received' | 'connected';
  profileHref?: string;
  onConnectChanged?: (status: 'pending_sent') => void;
}) {
  const [connecting, setConnecting] = useState(false);
  const [status, setStatus] = useState(connectStatus);

  if (actionType === 'connect' && status === 'connected') {
    return null; // hide when already connected per spec
  }

  const isMockSuggestion = id.startsWith('riser-') || id.startsWith('lifter-');

  const handleConnect = async () => {
    if (connecting || status !== 'none') return;
    if (isMockSuggestion) {
      setStatus('pending_sent');
      onConnectChanged?.('pending_sent');
      return;
    }
    setConnecting(true);
    try {
      await sendConnectRequest(id);
      setStatus('pending_sent');
      onConnectChanged?.('pending_sent');
    } catch (err: unknown) {
      if (err instanceof ConnectRequestError && err.connectionStatus) {
        setStatus(err.connectionStatus === 'accepted' ? 'connected' : 'pending_sent');
      }
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 border-b border-feeds-divider/40 py-3.5 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          name={name}
          src={avatar ?? undefined}
          size="md"
          className="shrink-0 ring-1 ring-accent-cyan/70"
        />
        <div className="min-w-0">
          <p className="truncate font-outfit text-sm font-normal text-auth-text">{name}</p>
          {match && <p className="brand-gradient-text font-outfit text-xs">{match}</p>}
        </div>
      </div>

      {actionType === 'profile' ? (
        <Link
          href={isMockSuggestion ? '/connect-lifter' : profileHref || `/lifter/${id}`}
          className="inline-flex h-[28px] min-w-[88px] shrink-0 items-center justify-center rounded-[7px] bg-auth-btn px-3 font-outfit text-xs font-normal text-white transition-opacity hover:opacity-90"
        >
          View Profile
        </Link>
      ) : status === 'pending_received' ? (
        <Link
          href={riserConnectHref('requests')}
          className="inline-flex h-[28px] min-w-[88px] shrink-0 items-center justify-center rounded-[7px] bg-auth-btn px-3 font-outfit text-xs font-normal text-white transition-opacity hover:opacity-90"
        >
          Respond
        </Link>
      ) : status === 'pending_sent' ? (
        <button
          type="button"
          disabled
          className="inline-flex h-[28px] min-w-[88px] shrink-0 items-center justify-center rounded-[7px] bg-elevated px-3 font-outfit text-xs font-normal text-text-secondary cursor-not-allowed opacity-75"
        >
          Pending
        </button>
      ) : (
        <button
          type="button"
          disabled={connecting}
          onClick={handleConnect}
          className="inline-flex h-[28px] min-w-[88px] shrink-0 items-center justify-center rounded-[7px] bg-auth-btn px-3 font-outfit text-xs font-normal text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {connecting ? 'Connecting…' : '+Connect'}
        </button>
      )}
    </div>
  );
}

export function SidebarSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 font-outfit text-[15px] font-normal text-auth-text">{title}</h3>
      {children}
    </div>
  );
}

export function FeedsLeftSidebar() {
  const [analytics, setAnalytics] = useState<FeedAnalytics | null>(null);
  const [savedArticles, setSavedArticles] = useState<PostView[]>([]);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [loadingSaved, setLoadingSaved] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const [analyticsData, savedData] = await Promise.allSettled([
          fetchMyAnalytics(),
          fetchSavedArticles({ limit: 5 }),
        ]);

        if (mounted) {
          const mockSlugs = getMockBookmarkedSlugs();
          const bookmarkedMocks = MOCK_SAVED_ARTICLES.filter(
            (m) => m.slug && mockSlugs.includes(m.slug),
          );

          if (analyticsData.status === 'fulfilled') {
            setAnalytics({
              ...analyticsData.value,
              saves: analyticsData.value.saves + bookmarkedMocks.length,
            });
          } else {
            setAnalytics({
              impressions: 0,
              posts: 0,
              articles: 0,
              comments: 0,
              likes: 0,
              saves: bookmarkedMocks.length,
            });
          }

          if (savedData.status === 'fulfilled') {
            const realSaved = savedData.value.items;
            const mergedSaved = [
              ...realSaved,
              ...bookmarkedMocks.filter(
                (m) => !realSaved.some((r) => r.slug === m.slug || r.title === m.title),
              ),
            ];
            if (mergedSaved.length >= 3) {
              setSavedArticles(mergedSaved);
            } else {
              const extras = MOCK_SAVED_ARTICLES.filter(
                (m) => !mergedSaved.some((r) => r.slug === m.slug || r.title === m.title),
              ).slice(0, 3 - mergedSaved.length);
              setSavedArticles([...mergedSaved, ...extras]);
            }
          } else {
            setSavedArticles(
              bookmarkedMocks.length >= 3
                ? bookmarkedMocks
                : [
                    ...bookmarkedMocks,
                    ...MOCK_SAVED_ARTICLES.filter(
                      (m) => !bookmarkedMocks.some((b) => b.slug === m.slug),
                    ).slice(0, 3 - bookmarkedMocks.length),
                  ],
            );
          }
        }
      } finally {
        if (mounted) {
          setLoadingAnalytics(false);
          setLoadingSaved(false);
        }
      }
    }

    void loadData();

    const handleBookmarkChanged = () => {
      void loadData();
    };
    window.addEventListener(FEED_BOOKMARK_CHANGED_EVENT, handleBookmarkChanged);
    return () => {
      mounted = false;
      window.removeEventListener(FEED_BOOKMARK_CHANGED_EVENT, handleBookmarkChanged);
    };
  }, []);

  return (
    <div className="flex flex-col gap-6 lg:sticky lg:top-[97px]">
      {/* My Analytics */}
      <section className="rounded-[24px] border border-dash-panel-border/55 bg-dash-panel-bg/85 p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] backdrop-blur-sm">
        <h2 className="mb-4 font-outfit text-[17px] font-normal text-white">My Analytics</h2>
        <AnalyticsMetricsGrid analytics={analytics} loading={loadingAnalytics} />
      </section>

      {/* Saved Articles */}
      <section className="rounded-[24px] border border-dash-panel-border/55 bg-dash-panel-bg/85 p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] backdrop-blur-sm">
        <h2 className="mb-4 font-outfit text-[17px] font-normal text-auth-text">Saved Articles</h2>
        <div className="flex flex-col gap-3">
          {loadingSaved ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} className="h-20 w-full rounded-[16px]" />
            ))
          ) : savedArticles.length === 0 ? (
            <p className="font-outfit text-xs text-text-secondary py-2">No saved articles yet.</p>
          ) : (
            savedArticles.map((art) => (
              <InsightCard
                key={art.id}
                title={art.title || 'Untitled Article'}
                likes={art.counts.likes}
                readTime={art.read_time_minutes != null ? `${art.read_time_minutes} min read` : null}
                href={`/feeds/articles/${art.slug || art.id}`}
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export function FeedsRightSidebar({
  mentorsLabel = false,
}: {
  mentorsLabel?: boolean;
}) {
  const [trending, setTrending] = useState<TrendingArticle[]>([]);
  const [risers, setRisers] = useState<RiserSuggestion[]>([]);
  const [lifters, setLifters] = useState<LifterSuggestion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const [trendRes, suggRes] = await Promise.allSettled([
          fetchTrendingArticles(3),
          fetchSuggestions(3),
        ]);

        if (mounted) {
          if (trendRes.status === 'fulfilled') {
            const realTrend = trendRes.value.items;
            if (realTrend.length >= 2) {
              setTrending(realTrend);
            } else {
              const extras = MOCK_TRENDING_ARTICLES.filter(
                (m) => !realTrend.some((r) => r.slug === m.slug || r.title === m.title),
              ).slice(0, 2 - realTrend.length);
              setTrending([...realTrend, ...extras]);
            }
          } else {
            setTrending(MOCK_TRENDING_ARTICLES);
          }
          if (suggRes.status === 'fulfilled') {
            setRisers(
              suggRes.value.risers.length > 0 ? suggRes.value.risers : MOCK_SUGGESTIONS.risers,
            );
            setLifters(
              suggRes.value.lifters.length > 0 ? suggRes.value.lifters : MOCK_SUGGESTIONS.lifters,
            );
          } else {
            setRisers(MOCK_SUGGESTIONS.risers);
            setLifters(MOCK_SUGGESTIONS.lifters);
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadData();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6 lg:sticky lg:top-[97px]">
      <IncomingRequestsCard />
      <section className="overflow-hidden rounded-[24px] border border-white/[0.08] bg-dash-panel-bg/85 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] backdrop-blur-sm">
        {/* Header */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] bg-feeds-header-band-bg/90 p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/feeds-trending-flame-icon.png" alt="" className="h-[17px] w-[17px]" />
          <h2 className="font-outfit text-[16px] font-normal text-auth-text">Trending this week</h2>
        </div>

        <div className="flex flex-col gap-5 p-5">
          {/* Trending Articles */}
          <SidebarSection title="Articles">
            <div className="flex flex-col gap-3">
              {loading ? (
                Array.from({ length: 2 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-20 w-full rounded-[16px]" />
                ))
              ) : trending.length === 0 ? (
                <p className="font-outfit text-xs text-text-secondary">No trending articles.</p>
              ) : (
                trending.map((art) => (
                  <InsightCard
                    key={art.id}
                    title={art.title || 'Untitled Article'}
                    likes={art.likes}
                    readTime={art.read_time_minutes != null ? `${art.read_time_minutes} min read` : null}
                    href={`/feeds/articles/${art.slug || art.id}`}
                  />
                ))
              )}
            </div>
          </SidebarSection>

          {/* Risers */}
          {risers.length > 0 && (
            <SidebarSection title="Risers">
              <div>
                {risers.map((r) => (
                  <PersonSuggestionRow
                    key={r.id}
                    id={r.id}
                    name={r.name}
                    match={r.match_score != null ? `${r.match_score}% Match` : null}
                    avatar={r.avatar_url}
                    actionType="connect"
                    connectStatus={r.connect_status}
                  />
                ))}
              </div>
            </SidebarSection>
          )}

          {/* Lifters / Mentors */}
          {lifters.length > 0 && (
            <div className="border-t border-feeds-divider/40 pt-5">
              <SidebarSection title={mentorsLabel ? 'Mentors' : 'Lifters'}>
                <div>
                  {lifters.map((l) => (
                    <PersonSuggestionRow
                      key={l.id}
                      id={l.id}
                      name={l.name}
                      match={l.match_score != null ? `${l.match_score}% Match` : null}
                      avatar={l.avatar_url}
                      actionType="profile"
                      profileHref={`/lifter/${l.id}`}
                    />
                  ))}
                </div>
              </SidebarSection>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
