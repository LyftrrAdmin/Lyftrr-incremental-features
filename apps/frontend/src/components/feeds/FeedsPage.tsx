'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FeedsTopBar } from '@/components/feeds/FeedsTopBar';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useUser } from '@/lib/clerk-react';
import {
  fetchFeed,
  fetchFeedPermissions,
  toggleLikePost,
  deletePost,
  FeedApiError,
  type PostView,
  type FeedTab,
  DEMO_FILL_ENABLED,
} from '@/lib/feed-api';
import { formatRelativeTime, renderBodyWithHashtags } from '@/lib/feed-formatters';
import { useFeedImpressions } from '@/hooks/useFeedImpressions';
import {
  FeedsLeftSidebar,
  FeedsRightSidebar,
  HeartIcon,
  FeedsCommentIcon,
} from '@/components/feeds/FeedsSidebars';
import { CreatePostModal } from '@/components/feeds/CreatePostModal';
import { ReportModal } from '@/components/feeds/ReportModal';
import { ShareMenu } from '@/components/feeds/ShareMenu';
import { PollCard } from '@/components/feeds/PollCard';
import { MOCK_ARTICLE_DETAIL } from '@/lib/feed-mock-data';

export const FEED_TABS = ['For You', 'Posts', 'Articles'] as const;
export type FeedTabLabel = (typeof FEED_TABS)[number];

const TAB_TO_API_MAP: Record<FeedTabLabel, FeedTab> = {
  'For You': 'for-you',
  Posts: 'posts',
  Articles: 'articles',
};

function PostItem({
  post,
  onLikeToggle,
  onDelete,
  onCardRef,
}: {
  post: PostView;
  onLikeToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onCardRef: (el: HTMLElement | null, id: string) => void;
}) {
  const router = useRouter();
  const { user } = useUser();
  const [reportOpen, setReportOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const headline =
    post.author.headline ||
    [post.author.current_role, post.author.current_company].filter(Boolean).join(', ') ||
    'Member';
  const time = formatRelativeTime(post.published_at || post.created_at);
  const isAuthor = post.viewer.is_author || (user?.id && user.id === post.author.id);

  const imageMedia = post.media?.find((m) => m.media_type === 'image' && m.status === 'ready');
  const imageUrl =
    imageMedia?.variants?.w800 || imageMedia?.variants?.w400 || imageMedia?.url;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this post?')) return;
    try {
      await deletePost(post.id);
      onDelete(post.id);
    } catch {
      alert('Failed to delete post');
    }
  };

  return (
    <article
      ref={(el) => {
        if (!post.id.startsWith('art-') && !post.id.startsWith('post-')) {
          onCardRef(el, post.id);
        }
      }}
      className="border-b border-feeds-divider/55 pb-6 font-outfit"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar
            name={post.author.name}
            src={post.author.avatar_url ?? undefined}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <p className="font-outfit text-lg font-normal text-auth-text">{post.author.name}</p>
            <p className="flex items-center gap-2 font-outfit text-sm text-dash-text-role">
              <span className="truncate">{headline}</span>
              <span className="h-1 w-1 shrink-0 rounded-full brand-gradient-bg" aria-hidden />
              <span className="shrink-0">{time}</span>
            </p>
          </div>
        </div>

        {/* ... Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Post options"
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-1 text-text-secondary hover:text-white transition-colors"
          >
            •••
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 z-40 w-36 rounded-xl border border-dash-panel-border bg-dash-panel-bg p-1 shadow-xl text-xs">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setReportOpen(true);
                }}
                className="flex w-full items-center px-3 py-2 text-text-secondary hover:bg-elevated hover:text-white rounded-lg text-left"
              >
                Report
              </button>
              {isAuthor && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void handleDelete();
                  }}
                  className="flex w-full items-center px-3 py-2 text-accent-red hover:bg-elevated rounded-lg text-left"
                >
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      {post.body && (
        <p className="mt-3 font-outfit text-sm font-light leading-relaxed text-dash-text-role whitespace-pre-wrap">
          {renderBodyWithHashtags(post.body)}
        </p>
      )}

      {/* Image */}
      {imageUrl && (
        <div className="mt-4 overflow-hidden rounded-[24px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt="Post attachment"
            className="h-auto max-h-[380px] w-full object-cover"
          />
        </div>
      )}

      {/* Poll */}
      {post.poll && <PollCard postId={post.id} initialPoll={post.poll} />}

      {/* Counts / Engagement Bar */}
      <div className="mt-4 flex items-center gap-6">
        <button
          type="button"
          onClick={() => onLikeToggle(post.id)}
          className={`flex items-center gap-1.5 font-outfit text-sm transition-colors ${
            post.viewer.liked ? 'text-white' : 'text-dash-view-profile-text hover:text-white'
          }`}
        >
          <HeartIcon filled={post.viewer.liked} />
          <span>{post.counts.likes}</span>
        </button>

        <button
          type="button"
          onClick={() => router.push(`/feeds/posts/${post.id}`)}
          className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text hover:text-white transition-colors"
        >
          <FeedsCommentIcon />
          <span>{post.counts.comments}</span>
        </button>

        <div className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text">
          <ShareMenu
            postId={post.id}
            postTitle={post.excerpt || post.body.slice(0, 50)}
          />
          <span>{post.counts.shares}</span>
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        postId={post.id}
        onClose={() => setReportOpen(false)}
      />
    </article>
  );
}

function ArticleItem({
  post,
  onLikeToggle,
  onCardRef,
}: {
  post: PostView;
  onLikeToggle: (id: string) => void;
  onCardRef: (el: HTMLElement | null, id: string) => void;
}) {
  const router = useRouter();
  const slugOrId = post.slug || post.id;
  const readTime = post.read_time_minutes != null ? `${post.read_time_minutes} min read` : null;

  return (
    <article
      ref={(el) => {
        if (!post.id.startsWith('art-') && !post.id.startsWith('post-')) {
          onCardRef(el, post.id);
        }
      }}
      className="border-b border-feeds-divider/55 pb-6 font-outfit"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link
            href={`/feeds/articles/${slugOrId}`}
            className="font-outfit text-lg font-normal text-auth-text hover:underline line-clamp-2"
          >
            {post.title || 'Untitled Article'}
          </Link>
          <p className="mt-2.5 flex flex-wrap items-center gap-2 font-outfit text-sm">
            {readTime && (
              <>
                <span className="brand-gradient-text font-medium">{readTime}</span>
                <span className="h-1 w-1 rounded-full bg-feeds-meta-text" aria-hidden />
              </>
            )}
            <span className="text-feeds-meta-text">by {post.author.name}</span>
          </p>

          <div className="mt-3.5 flex items-center gap-6">
            <button
              type="button"
              onClick={() => onLikeToggle(post.id)}
              className={`flex items-center gap-1.5 font-outfit text-sm transition-colors ${
                post.viewer.liked ? 'text-white' : 'text-dash-view-profile-text hover:text-white'
              }`}
            >
              <HeartIcon filled={post.viewer.liked} />
              <span>{post.counts.likes}</span>
            </button>

            <button
              type="button"
              onClick={() => router.push(`/feeds/articles/${slugOrId}#comments`)}
              className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text hover:text-white transition-colors"
            >
              <FeedsCommentIcon />
              <span>{post.counts.comments}</span>
            </button>

            <div className="flex items-center gap-1.5 font-outfit text-sm text-dash-view-profile-text">
              <ShareMenu postId={post.id} postTitle={post.title} />
              <span>{post.counts.shares}</span>
            </div>
          </div>
        </div>

        {/* Thumbnail on the right */}
        <Link
          href={`/feeds/articles/${slugOrId}`}
          className="h-[82px] w-[176px] shrink-0 overflow-hidden rounded-[12px] bg-dash-card-bg border border-dash-panel-border/35 transition-transform hover:scale-[1.02]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.cover_url || '/images/feeds-article-thumbnail.png'}
            alt=""
            className="h-full w-full object-cover"
          />
        </Link>
      </div>
    </article>
  );
}

export function FeedsPage({
  initialTab = 'For You',
}: {
  initialTab?: FeedTabLabel;
  showArticleInFeed?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { registerCardRef } = useFeedImpressions();

  // URL query sync
  const tabFromQuery = searchParams.get('tab');
  const activeTab: FeedTabLabel =
    tabFromQuery === 'posts'
      ? 'Posts'
      : tabFromQuery === 'articles'
        ? 'Articles'
        : initialTab;

  const activeTabIndex = FEED_TABS.indexOf(activeTab);

  // Data states
  const [items, setItems] = useState<PostView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer / Modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const activeRequestIdRef = useRef(0);

  const [canWriteArticles, setCanWriteArticles] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetchFeedPermissions()
      .then((p) => {
        if (mounted) setCanWriteArticles(p.can_write_articles);
      })
      .catch(() => {
        if (mounted) setCanWriteArticles(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    }
    if (createMenuOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [createMenuOpen]);

  // Load feed on tab change
  const loadInitialFeed = useCallback(async (tabLabel: FeedTabLabel) => {
    const requestId = ++activeRequestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const apiTab = TAB_TO_API_MAP[tabLabel];
      const res = await fetchFeed({ tab: apiTab, limit: 10 });
      if (activeRequestIdRef.current !== requestId) return;
      const shouldIncludeDummyArticle =
        DEMO_FILL_ENABLED &&
        tabLabel !== 'Posts' &&
        res.items.length < 3 &&
        !res.items.some((i) => i.slug === MOCK_ARTICLE_DETAIL.slug || i.id === MOCK_ARTICLE_DETAIL.id);
      setItems(shouldIncludeDummyArticle ? [...res.items, MOCK_ARTICLE_DETAIL] : res.items);
      setNextCursor(res.next_cursor);
    } catch (err: unknown) {
      if (activeRequestIdRef.current !== requestId) return;
      setError(err instanceof Error ? err.message : 'Failed to load feed items.');
    } finally {
      if (activeRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadInitialFeed(activeTab);
  }, [activeTab, loadInitialFeed]);

  const handleTabClick = (tab: FeedTabLabel) => {
    const apiTab = TAB_TO_API_MAP[tab];
    router.push(`/feeds?tab=${apiTab}`);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const apiTab = TAB_TO_API_MAP[activeTab];
      const res = await fetchFeed({ tab: apiTab, cursor: nextCursor, limit: 10 });
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.next_cursor);
    } catch {
      // Non-blocking
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLikeToggle = async (postId: string) => {
    let prevLiked = false;
    // Optimistic toggle
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === postId) {
          prevLiked = item.viewer.liked;
          const liked = !prevLiked;
          return {
            ...item,
            counts: {
              ...item.counts,
              likes: liked ? item.counts.likes + 1 : Math.max(0, item.counts.likes - 1),
            },
            viewer: {
              ...item.viewer,
              liked,
            },
          };
        }
        return item;
      }),
    );

    if (postId.startsWith('art-') || postId.startsWith('post-')) {
      return;
    }

    try {
      await toggleLikePost(postId);
    } catch (err: unknown) {
      // Roll back only this post
      setItems((prev) =>
        prev.map((item) => {
          if (item.id === postId) {
            return {
              ...item,
              counts: {
                ...item.counts,
                likes: prevLiked ? item.counts.likes + 1 : Math.max(0, item.counts.likes - 1),
              },
              viewer: {
                ...item.viewer,
                liked: prevLiked,
              },
            };
          }
          return item;
        }),
      );

      if (err instanceof FeedApiError && err.status === 429) {
        showToast(
          err.retryAfter
            ? `You're liking too fast. Try again in ${err.retryAfter} seconds.`
            : 'You are liking posts too fast. Please slow down.',
        );
      } else {
        showToast('Could not like post. Please try again.');
      }
    }
  };

  const handleDeletePost = (postId: string) => {
    setItems((prev) => prev.filter((i) => i.id !== postId));
  };

  const handlePostCreated = (newPost: PostView) => {
    if (newPost.status === 'draft') {
      showToast('Saved as draft');
      return;
    }
    if (newPost.status === 'scheduled') {
      const formattedTime = newPost.scheduled_at
        ? new Date(newPost.scheduled_at).toLocaleString()
        : 'scheduled time';
      showToast(`Scheduled for ${formattedTime}`);
      return;
    }
    if (newPost.status === 'published') {
      if (activeTab !== 'Articles') {
        setItems((prev) => [newPost, ...prev]);
      }
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-dash-header-bg">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute right-[8%] top-[40px] h-[380px] w-[380px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-160px] top-[480px] h-[720px] w-[720px] rounded-full bg-dash-glow-slate opacity-90 blur-[160px]" />
        <div className="absolute right-[10%] top-[1050px] h-[720px] w-[720px] rounded-full bg-dash-glow-slate opacity-90 blur-[160px]" />
      </div>

      <FeedsTopBar />

      <main className="relative z-10 mx-auto max-w-450 px-4 pb-16 pt-6 sm:px-6 lg:px-[2.8%]">
        {/* Page Title & Breadcrumb */}
        <header className="mb-8 flex items-center justify-between gap-4">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Feeds</h1>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span className="text-white">Feeds</span>
          </p>
        </header>

        {/* 3 Columns Layout */}
        {/* Exact Figma ratios: 376 / 865 / 376, gap ~2.3% of width */}
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,376fr)_minmax(0,865fr)_minmax(0,376fr)] lg:gap-[clamp(16px,2.3vw,41px)] lg:items-start">
          <FeedsLeftSidebar />

          {/* Center Column */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Composer Bar with Create Button Inside */}
            <section
              onClick={() => setCreateModalOpen(true)}
              className="flex min-h-[66px] cursor-pointer items-center justify-between gap-4 rounded-[16px] bg-dash-payment-tab-bg/90 px-6 py-4 transition-colors hover:bg-dash-payment-tab-bg"
            >
              <input
                type="text"
                readOnly
                placeholder="What's on your mind?"
                className="min-w-0 flex-1 cursor-pointer bg-transparent font-outfit text-[16px] text-white outline-none placeholder:text-dash-text-dim"
              />

              {/* Create Dropdown inside Composer */}
              <div
                className="relative shrink-0"
                ref={createMenuRef}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setCreateMenuOpen(!createMenuOpen)}
                  className="flex h-[38px] shrink-0 items-center gap-2 rounded-[10px] bg-auth-btn px-4 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  Create
                  <svg viewBox="0 0 12 12" fill="none" className="h-3.5 w-3.5" aria-hidden>
                    <path
                      d="M3 4.5 6 7.5 9 4.5"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {createMenuOpen && (
                  <div className="absolute right-0 top-full z-40 mt-1.5 w-36 rounded-xl border border-dash-panel-border/50 bg-dash-panel-bg p-1 font-outfit text-sm shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setCreateMenuOpen(false);
                        setCreateModalOpen(true);
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-text-secondary hover:bg-elevated hover:text-white"
                    >
                      Post
                    </button>
                    {canWriteArticles && (
                      <Link
                        href="/feeds/articles/new"
                        onClick={() => setCreateMenuOpen(false)}
                        className="flex w-full items-center rounded-lg px-3 py-2 text-left text-text-secondary hover:bg-elevated hover:text-white"
                      >
                        Article
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Segmented Tabs Row */}
            <div className="border-b border-feeds-divider/40 pb-6">
              <div
                role="tablist"
                aria-label="Feed tabs"
                className="flex h-[46px] w-full max-w-[290px] items-center rounded-[18px] bg-elevated/75 p-1.5 shadow-[inset_0_0_8px_rgba(255,255,255,0.16),inset_0_0_0_1px_rgba(255,255,255,0.28)] backdrop-blur-md"
              >
                <div className="relative flex h-full w-full items-center">
                  <div
                    className="brand-gradient-bg pointer-events-none absolute inset-y-0 left-0 z-0 rounded-[12px] transition-transform duration-300 ease-in-out"
                    style={{
                      width: `${100 / FEED_TABS.length}%`,
                      transform: `translateX(${activeTabIndex * 100}%)`,
                    }}
                    aria-hidden
                  />
                  {FEED_TABS.map((tab) => {
                    const active = tab === activeTab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleTabClick(tab)}
                        className={`relative z-[1] flex h-full flex-1 items-center justify-center font-outfit text-sm transition-colors ${
                          active
                            ? 'font-medium text-dash-tab-active-text'
                            : 'font-normal text-dash-tab-inactive-text hover:text-white'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Feed Items List */}
            <div className="flex flex-col gap-6">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex flex-col gap-3 pb-6 border-b border-feeds-divider">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <div className="flex flex-col gap-1.5">
                        <Skeleton className="h-4 w-32 rounded" />
                        <Skeleton className="h-3 w-24 rounded" />
                      </div>
                    </div>
                    <Skeleton className="h-16 w-full rounded-xl" />
                  </div>
                ))
              ) : error ? (
                <div className="rounded-xl border border-accent-red/30 bg-accent-red/10 p-6 text-center">
                  <p className="font-outfit text-sm text-accent-red mb-3">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadInitialFeed(activeTab)}
                    className="rounded-lg bg-auth-btn px-4 py-1.5 font-outfit text-xs text-white hover:opacity-90"
                  >
                    Retry
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dash-panel-border bg-dash-panel-bg p-12 text-center font-outfit">
                  <p className="text-lg font-medium text-white mb-1">No content yet</p>
                  <p className="text-sm text-text-secondary mb-4">
                    Be the first to share an update with the Lyftrr community.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="rounded-xl bg-auth-btn px-5 py-2 text-sm text-white hover:opacity-90 font-medium"
                  >
                    Create Post
                  </button>
                </div>
              ) : (
                items.map((post) =>
                  post.kind === 'article' ? (
                    <ArticleItem
                      key={post.id}
                      post={post}
                      onLikeToggle={handleLikeToggle}
                      onCardRef={registerCardRef}
                    />
                  ) : (
                    <PostItem
                      key={post.id}
                      post={post}
                      onLikeToggle={handleLikeToggle}
                      onDelete={handleDeletePost}
                      onCardRef={registerCardRef}
                    />
                  ),
                )
              )}

              {/* Load more button */}
              {nextCursor && !loading && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                    className="rounded-xl border border-dash-panel-border bg-dash-panel-bg px-6 py-2.5 font-outfit text-sm font-medium text-text-secondary hover:text-white hover:border-accent-cyan transition-colors disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <FeedsRightSidebar />
        </div>
      </main>

      <CreatePostModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onPostCreated={handlePostCreated}
      />

      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-accent-cyan px-5 py-3 text-sm font-semibold text-base shadow-2xl transition-all">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
