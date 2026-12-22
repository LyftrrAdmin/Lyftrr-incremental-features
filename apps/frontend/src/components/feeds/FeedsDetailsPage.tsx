'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { FeedsTopBar } from '@/components/feeds/FeedsTopBar';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { useUser } from '@/lib/clerk-react';
import {
  fetchArticleBySlug,
  fetchPost,
  toggleLikePost,
  toggleBookmarkPost,
  fetchComments,
  createComment,
  createReply,
  feedRuleMessage,
  toggleLikeComment,
  deleteComment,
  reportComment,
  type PostView,
  type CommentView,
  type ReportReason,
} from '@/lib/feed-api';
import { formatRelativeTime } from '@/lib/feed-formatters';
import {
  FeedsLeftSidebar,
  FeedsRightSidebar,
  HeartIcon,
  FeedsCommentIcon,
} from '@/components/feeds/FeedsSidebars';
import { ShareMenu } from '@/components/feeds/ShareMenu';
import { ReportModal } from '@/components/feeds/ReportModal';
import { PollCard } from '@/components/feeds/PollCard';
import {
  MOCK_ARTICLE_DETAIL,
  MOCK_COMMENTS,
  MOCK_SAVED_ARTICLES,
  isMockArticleBookmarked,
  toggleMockArticleBookmark,
  FEED_BOOKMARK_CHANGED_EVENT,
} from '@/lib/feed-mock-data';

function resolveMockArticle(slug?: string): PostView | null {
  if (!slug) return MOCK_ARTICLE_DETAIL;
  if (
    slug === MOCK_ARTICLE_DETAIL.slug ||
    slug === MOCK_ARTICLE_DETAIL.id ||
    slug === '5-pm-interview-mistakes-1a2b3c' ||
    slug === 'art-saved-1'
  ) {
    return MOCK_ARTICLE_DETAIL;
  }
  const savedMatch = MOCK_SAVED_ARTICLES.find((a) => a.slug === slug || a.id === slug);
  if (savedMatch) {
    return {
      ...MOCK_ARTICLE_DETAIL,
      id: savedMatch.id,
      slug: savedMatch.slug,
      title: savedMatch.title,
      subtitle: savedMatch.subtitle,
      excerpt: savedMatch.excerpt,
      read_time_minutes: savedMatch.read_time_minutes,
    };
  }
  return null;
}

function CommentRowItem({
  comment,
  onLike,
  onReply,
  onDelete,
  onReport,
}: {
  comment: CommentView;
  onLike: (id: string) => void;
  onReply: (parentId: string, body: string) => Promise<void>;
  onDelete: (id: string) => void;
  onReport: (id: string, reason: ReportReason) => void;
}) {
  const { user } = useUser();
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isAuthor = comment.viewer.is_author || (user?.id && user.id === comment.author.id);
  const time = formatRelativeTime(comment.created_at);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim() || submittingReply) return;
    setSubmittingReply(true);
    try {
      await onReply(comment.id, replyBody.trim());
      setReplyBody('');
      setReplyOpen(false);
    } finally {
      setSubmittingReply(false);
    }
  };

  return (
    <div className="flex flex-col border-b border-feeds-divider/45 py-4 last:border-b-0 font-outfit">
      <div className="flex items-start gap-3">
        <Avatar name={comment.author.name} src={comment.author.avatar_url ?? undefined} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 font-outfit text-sm font-medium text-auth-text">
              {comment.author.name}
              <span className="font-outfit text-xs font-normal text-dash-text-role">{time}</span>
            </p>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="text-text-secondary hover:text-white px-1 text-xs"
              >
                •••
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 z-30 w-32 rounded-lg border border-dash-panel-border bg-dash-panel-bg p-1 shadow-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReport(comment.id, 'spam');
                    }}
                    className="flex w-full items-center px-2 py-1.5 text-text-secondary hover:bg-elevated hover:text-white rounded text-left"
                  >
                    Report
                  </button>
                  {isAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(comment.id);
                      }}
                      className="flex w-full items-center px-2 py-1.5 text-accent-red hover:bg-elevated rounded text-left"
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <p className="mt-1.5 font-outfit text-[13px] font-light leading-relaxed text-dash-text-dim whitespace-pre-wrap">
            {comment.body}
          </p>

          <div className="mt-2.5 flex items-center gap-5">
            <button
              type="button"
              onClick={() => onLike(comment.id)}
              className="flex items-center gap-1.5 text-dash-view-profile-text hover:text-white transition-colors"
            >
              <HeartIcon filled={comment.viewer.liked} className="h-3.5 w-3.5 shrink-0" />
              <span className="font-outfit text-xs">{comment.like_count}</span>
            </button>
            <button
              type="button"
              onClick={() => setReplyOpen(!replyOpen)}
              className="flex items-center gap-1.5 font-outfit text-xs text-dash-text-role transition-colors hover:text-white"
            >
              <FeedsCommentIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{replyOpen ? 'Cancel' : 'Reply'}</span>
            </button>
          </div>

          {/* Inline Reply input */}
          {replyOpen && (
            <form onSubmit={handleSendReply} className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={`Reply to ${comment.author.name}…`}
                className="flex-1 rounded-xl border border-feeds-comment-border bg-dash-panel-bg px-3 py-1.5 text-xs text-white outline-none focus:border-accent-cyan"
              />
              <button
                type="submit"
                disabled={submittingReply || !replyBody.trim()}
                className="rounded-lg bg-auth-btn px-3 py-1.5 text-xs text-white hover:opacity-90 disabled:opacity-50"
              >
                {submittingReply ? 'Sending…' : 'Reply'}
              </button>
            </form>
          )}

          {/* One-level Nested Replies */}
          {comment.replies && comment.replies.length > 0 && (
            <div className="mt-4 pl-6 border-l-2 border-divider flex flex-col gap-3">
              {comment.replies.map((reply) => (
                <div key={reply.id} className="flex items-start gap-2.5">
                  <Avatar name={reply.author.name} src={reply.author.avatar_url ?? undefined} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-outfit text-xs font-medium text-auth-text">
                      {reply.author.name}
                      <span className="font-normal text-dash-text-role">
                        {formatRelativeTime(reply.created_at)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-dash-text-role font-light whitespace-pre-wrap">
                      {reply.body}
                    </p>
                    <div className="mt-1 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onLike(reply.id)}
                        className="flex items-center gap-1 text-dash-view-profile-text hover:text-white text-xs"
                      >
                        <HeartIcon filled={reply.viewer.liked} className="h-3 w-3 shrink-0" />
                        <span>{reply.like_count}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function FeedsDetailsPage({
  slug,
  postId,
}: {
  slug?: string;
  postId?: string;
}) {
  const { user } = useUser();

  const [item, setItem] = useState<PostView | null>(null);
  const [loadingItem, setLoadingItem] = useState(true);
  const [itemError, setItemError] = useState<string | null>(null);

  // Comments state
  const [comments, setComments] = useState<CommentView[]>([]);
  const [commentsCursor, setCommentsCursor] = useState<string | null>(null);
  const [loadingComments, setLoadingComments] = useState(true);
  const [newCommentBody, setNewCommentBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Report modal
  const [reportOpen, setReportOpen] = useState(false);

  const isArticle = !!slug || item?.kind === 'article';
  const resolvedId = postId || item?.id;

  // Load Post / Article
  useEffect(() => {
    let mounted = true;
    async function loadContent() {
      setLoadingItem(true);
      setItemError(null);
      try {
        let data: PostView;
        if (slug) {
          try {
            data = await fetchArticleBySlug(slug);
          } catch (err) {
            const mockFallback = resolveMockArticle(slug);
            if (mockFallback) {
              data = mockFallback;
            } else {
              throw err;
            }
          }
        } else if (postId) {
          data = await fetchPost(postId);
        } else {
          // Default fallback
          try {
            data = await fetchArticleBySlug('5-pm-interview-mistakes-and-how-to-avoid-them');
          } catch {
            data = MOCK_ARTICLE_DETAIL;
          }
        }

        if (mounted) {
          if (data.id.startsWith('art-')) {
            const bookmarked = isMockArticleBookmarked(data.slug || data.id);
            setItem({
              ...data,
              viewer: { ...data.viewer, bookmarked },
            });
          } else {
            setItem(data);
          }
        }
      } catch (err: unknown) {
        if (mounted) {
          setItemError(err instanceof Error ? err.message : 'Content not found');
        }
      } finally {
        if (mounted) setLoadingItem(false);
      }
    }

    void loadContent();
    return () => {
      mounted = false;
    };
  }, [slug, postId]);

  // Load comments
  const loadCommentsList = useCallback(async (id: string, cursor?: string | null) => {
    if (id.startsWith('art-')) {
      setComments(MOCK_COMMENTS);
      setCommentsCursor(null);
      setLoadingComments(false);
      return;
    }
    try {
      const res = await fetchComments(id, cursor, 20);
      setComments((prev) => (cursor ? [...prev, ...res.items] : res.items));
      setCommentsCursor(res.next_cursor);
    } catch {
      // Non-blocking
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    if (resolvedId) {
      setLoadingComments(true);
      void loadCommentsList(resolvedId);
    }
  }, [resolvedId, loadCommentsList]);

  const isMockItem = !!item?.id.startsWith('art-');

  // Toggles
  const handleLikeToggle = async () => {
    if (!item) return;
    const liked = !item.viewer.liked;
    setItem({
      ...item,
      counts: {
        ...item.counts,
        likes: liked ? item.counts.likes + 1 : Math.max(0, item.counts.likes - 1),
      },
      viewer: { ...item.viewer, liked },
    });

    if (isMockItem) return;
    try {
      await toggleLikePost(item.id);
    } catch {
      // Rollback
      setItem(item);
    }
  };

  const handleBookmarkToggle = async () => {
    if (!item) return;
    const prevItem = item;

    if (isMockItem) {
      const bookmarked = toggleMockArticleBookmark(item.slug || item.id);
      setItem({
        ...item,
        counts: {
          ...item.counts,
          bookmarks: bookmarked
            ? item.counts.bookmarks + 1
            : Math.max(0, item.counts.bookmarks - 1),
        },
        viewer: { ...item.viewer, bookmarked },
      });
      return;
    }

    const bookmarked = !item.viewer.bookmarked;
    setItem({
      ...item,
      counts: {
        ...item.counts,
        bookmarks: bookmarked ? item.counts.bookmarks + 1 : Math.max(0, item.counts.bookmarks - 1),
      },
      viewer: { ...item.viewer, bookmarked },
    });

    try {
      await toggleBookmarkPost(item.id);
      window.dispatchEvent(new Event(FEED_BOOKMARK_CHANGED_EVENT));
    } catch {
      setItem(prevItem);
    }
  };

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedId || !newCommentBody.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      if (isMockItem) {
        const added: CommentView = {
          id: `c-${Date.now()}`,
          post_id: resolvedId,
          parent_id: null,
          body: newCommentBody.trim(),
          created_at: new Date().toISOString(),
          author: {
            id: user?.id || 'viewer-me',
            name: user?.fullName || user?.firstName || 'You',
            avatar_url: user?.imageUrl || null,
            headline: 'Member',
          },
          like_count: 0,
          reply_count: 0,
          viewer: { liked: false, is_author: true },
          replies: [],
        };
        setComments((prev) => [added, ...prev]);
        setNewCommentBody('');
        if (item) {
          setItem({
            ...item,
            counts: { ...item.counts, comments: item.counts.comments + 1 },
          });
        }
        return;
      }
      const added = await createComment(resolvedId, newCommentBody.trim());
      setComments((prev) => [added, ...prev]);
      setNewCommentBody('');
      if (item) {
        setItem({
          ...item,
          counts: { ...item.counts, comments: item.counts.comments + 1 },
        });
      }
    } catch (err) {
      alert(feedRuleMessage(err) ?? 'Failed to post comment');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleReply = async (parentId: string, body: string) => {
    try {
      if (isMockItem) {
        const addedReply: CommentView = {
          id: `c-reply-${Date.now()}`,
          post_id: resolvedId || 'art-full-1',
          parent_id: parentId,
          body,
          created_at: new Date().toISOString(),
          author: {
            id: user?.id || 'viewer-me',
            name: user?.fullName || user?.firstName || 'You',
            avatar_url: user?.imageUrl || null,
            headline: 'Member',
          },
          like_count: 0,
          reply_count: 0,
          viewer: { liked: false, is_author: true },
        };
        setComments((prev) =>
          prev.map((c) =>
            c.id === parentId
              ? {
                  ...c,
                  reply_count: c.reply_count + 1,
                  replies: [...(c.replies || []), addedReply],
                }
              : c,
          ),
        );
        if (item) {
          setItem({
            ...item,
            counts: { ...item.counts, comments: item.counts.comments + 1 },
          });
        }
        return;
      }
      const addedReply = await createReply(parentId, body);
      setComments((prev) =>
        prev.map((c) =>
          c.id === parentId
            ? {
                ...c,
                reply_count: c.reply_count + 1,
                replies: [...(c.replies || []), addedReply],
              }
            : c,
        ),
      );
      if (item) {
        setItem({
          ...item,
          counts: { ...item.counts, comments: item.counts.comments + 1 },
        });
      }
    } catch (err) {
      alert(feedRuleMessage(err) ?? 'Failed to post reply');
    }
  };

  const handleCommentLike = async (commentId: string) => {
    setComments((prev) =>
      prev.map((c) => {
        if (c.id === commentId) {
          const liked = !c.viewer.liked;
          return {
            ...c,
            like_count: liked ? c.like_count + 1 : Math.max(0, c.like_count - 1),
            viewer: { ...c.viewer, liked },
          };
        }
        if (c.replies) {
          return {
            ...c,
            replies: c.replies.map((r) =>
              r.id === commentId
                ? {
                    ...r,
                    like_count: !r.viewer.liked ? r.like_count + 1 : Math.max(0, r.like_count - 1),
                    viewer: { ...r.viewer, liked: !r.viewer.liked },
                  }
                : r,
            ),
          };
        }
        return c;
      }),
    );

    if (isMockItem || commentId.startsWith('c-')) return;
    try {
      await toggleLikeComment(commentId);
    } catch {
      if (resolvedId) void loadCommentsList(resolvedId);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!confirm('Delete this comment?')) return;
    try {
      await deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch {
      alert('Failed to delete comment');
    }
  };

  const handleReportComment = async (commentId: string, reason: ReportReason) => {
    try {
      await reportComment(commentId, reason);
      alert('Comment reported. Thank you for keeping our community safe.');
    } catch {
      alert('Failed to report comment.');
    }
  };

  if (itemError) {
    return notFound();
  }

  const authorHeadline =
    item?.author.headline ||
    [item?.author.current_role, item?.author.current_company].filter(Boolean).join(', ') ||
    'Member';

  const readTimeStr =
    item?.read_time_minutes != null ? `${item.read_time_minutes} min read` : null;

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-dash-header-bg">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute right-[8%] top-[40px] h-[380px] w-[380px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-160px] top-[480px] h-[720px] w-[720px] rounded-full bg-dash-glow-slate opacity-90 blur-[160px]" />
        <div className="absolute right-[10%] top-[1050px] h-[720px] w-[720px] rounded-full bg-dash-glow-slate opacity-90 blur-[160px]" />
      </div>

      <FeedsTopBar />

      <main className="relative z-10 mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10 font-outfit">
        {/* Header Breadcrumb */}
        <header className="mb-8 flex items-center justify-between gap-4">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Feeds</h1>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <Link href="/feeds" className="transition-colors hover:text-white">
              Feeds
            </Link>
            {isArticle && (
              <>
                <span className="mx-1">&gt;&gt;</span>
                <Link href="/feeds?tab=articles" className="transition-colors hover:text-white">
                  Articles
                </Link>
              </>
            )}
          </p>
        </header>

        {/* 3 Columns Layout */}
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[302px_1fr_302px] xl:grid-cols-[340px_1fr_340px] 2xl:grid-cols-[380px_1fr_380px] lg:items-start">
          <FeedsLeftSidebar />

          {/* Center Column: Content & Comments */}
          <article className="flex min-w-0 flex-col gap-6">
            {loadingItem ? (
              <div className="flex flex-col gap-4">
                <Skeleton className="h-[316px] w-full rounded-[16px]" />
                <Skeleton className="h-8 w-3/4 rounded" />
                <Skeleton className="h-6 w-1/2 rounded" />
              </div>
            ) : item ? (
              <>
                {/* Article Cover Image */}
                {isArticle && (
                  <div className="overflow-hidden rounded-[16px] border border-dash-panel-border/30 bg-dash-panel-bg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.cover_url || '/images/feeds-article-thumbnail.png'}
                      alt={item.title || 'Cover image'}
                      className="h-[316px] w-full object-cover"
                    />
                  </div>
                )}

                {/* Title & Read Time Row */}
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="font-outfit text-2xl font-medium text-white md:text-[26px] leading-tight">
                    {item.title || item.excerpt || 'Post details'}
                  </h2>
                  {isArticle && readTimeStr && (
                    <span className="brand-gradient-text shrink-0 font-outfit text-[15px] font-medium">
                      {readTimeStr}
                    </span>
                  )}
                </div>

                {/* Author & Bookmark Row */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-feeds-divider/45 pb-5">
                  <div className="flex items-center gap-3">
                    <Avatar
                      name={item.author.name}
                      src={item.author.avatar_url ?? undefined}
                      size="md"
                    />
                    <div>
                      <p className="font-outfit text-[16px] font-medium text-auth-text">
                        {item.author.name}
                      </p>
                      <p className="flex items-center gap-2 font-outfit text-sm text-dash-text-role">
                        <span>{authorHeadline}</span>
                        <span className="h-1 w-1 rounded-full bg-feeds-meta-text" aria-hidden />
                        <span>{formatRelativeTime(item.published_at || item.created_at)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleBookmarkToggle}
                      className="flex items-center gap-2 font-outfit text-[16px] transition-colors"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill={item.viewer.bookmarked ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        strokeWidth={1.75}
                        className="h-[18px] w-[18px] text-brand-green"
                        aria-hidden
                      >
                        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                      </svg>
                      <span
                        className={
                          item.viewer.bookmarked
                            ? 'brand-gradient-text font-medium'
                            : 'text-dash-view-profile-text hover:text-white'
                        }
                      >
                        {item.viewer.bookmarked ? 'Bookmarked' : 'Bookmark'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Body Content */}
                {isArticle && item.body_html ? (
                  <div
                    className="prose prose-invert max-w-none font-outfit text-[15.5px] font-light leading-[1.7] text-dash-text-dim [&_h2]:text-white [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:mt-7 [&_h2]:mb-3 [&_h3]:text-white [&_h3]:text-lg [&_h3]:font-medium [&_p]:mt-4 [&_blockquote]:my-4 [&_blockquote]:border-none [&_blockquote]:pl-0 [&_blockquote]:not-italic [&_blockquote]:text-dash-text-dim [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6 [&_ul]:my-3 [&_a]:text-accent-cyan [&_a]:underline [&_a]:underline-offset-2 [&_a.lyftrr-button]:inline-block [&_a.lyftrr-button]:rounded-xl [&_a.lyftrr-button]:bg-accent-cyan [&_a.lyftrr-button]:px-5 [&_a.lyftrr-button]:py-2.5 [&_a.lyftrr-button]:text-sm [&_a.lyftrr-button]:font-semibold [&_a.lyftrr-button]:text-base [&_a.lyftrr-button]:no-underline [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-6 [&_ol]:my-3 [&_ul.lyftrr-checklist]:list-none [&_ul.lyftrr-checklist]:pl-0 [&_li.lyftrr-checklist-item]:flex [&_li.lyftrr-checklist-item]:items-start [&_li.lyftrr-checklist-item]:gap-2 [&_img]:rounded-xl [&_img]:max-w-full [&_img]:h-auto"
                    dangerouslySetInnerHTML={{ __html: item.body_html }}
                  />
                ) : (
                  <div className="font-outfit text-[15.5px] font-light leading-[1.7] text-dash-text-dim whitespace-pre-wrap">
                    {item.body}
                  </div>
                )}

                {/* Poll if post has poll */}
                {item.poll && <PollCard postId={item.id} initialPoll={item.poll} />}

                {/* Counts / Engagement Bar */}
                <div className="border-b border-feeds-divider/45 pb-5 flex items-center gap-7">
                  <button
                    type="button"
                    onClick={handleLikeToggle}
                    className={`flex items-center gap-2 font-outfit text-base transition-colors ${
                      item.viewer.liked ? 'text-white' : 'text-dash-view-profile-text hover:text-white'
                    }`}
                  >
                    <HeartIcon filled={item.viewer.liked} className="h-[18px] w-[18px]" />
                    <span>{item.counts.likes}</span>
                  </button>

                  <div className="flex items-center gap-2 font-outfit text-base text-dash-view-profile-text">
                    <FeedsCommentIcon className="h-[18px] w-[18px]" />
                    <span>{item.counts.comments}</span>
                  </div>

                  <div className="flex items-center gap-2 font-outfit text-base text-dash-view-profile-text">
                    <ShareMenu postId={item.id} postTitle={item.title || item.excerpt} />
                    <span>{item.counts.shares}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="ml-auto text-xs text-text-secondary/75 hover:text-white"
                  >
                    Report
                  </button>
                </div>

                {/* Comment Box */}
                <form onSubmit={handleCreateComment} className="flex items-center gap-3">
                  <Avatar
                    name={user?.fullName || 'User'}
                    src={user?.imageUrl ?? undefined}
                    size="md"
                  />
                  <div className="flex h-[50px] flex-1 items-center gap-2 rounded-[14px] border border-feeds-divider/45 bg-dash-panel-bg/60 px-4 focus-within:border-accent-cyan">
                    <input
                      type="text"
                      value={newCommentBody}
                      onChange={(e) => setNewCommentBody(e.target.value)}
                      placeholder="Add your thoughts..."
                      className="min-w-0 flex-1 bg-transparent font-outfit text-sm text-white outline-none placeholder:text-feeds-comment-placeholder"
                    />
                    {newCommentBody.trim().length > 0 && (
                      <button
                        type="submit"
                        disabled={submittingComment}
                        className="shrink-0 rounded-lg bg-auth-btn px-3.5 py-1.5 font-outfit text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {submittingComment ? 'Posting…' : 'Post'}
                      </button>
                    )}
                  </div>
                </form>

                {/* All Comments List */}
                <div id="comments" className="border-b border-feeds-divider/45 pb-2 mt-2">
                  <h3 className="mb-2 font-outfit text-[18px] font-medium text-white">
                    All Comments
                  </h3>

                  {loadingComments ? (
                    Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="flex gap-3 py-4 border-b border-feeds-divider/45">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="flex-1 flex flex-col gap-2">
                          <Skeleton className="h-4 w-32 rounded" />
                          <Skeleton className="h-12 w-full rounded" />
                        </div>
                      </div>
                    ))
                  ) : comments.length === 0 ? (
                    <p className="text-sm text-text-secondary py-4">
                      No comments yet. Be the first to share your thoughts!
                    </p>
                  ) : (
                    comments.map((comment) => (
                      <CommentRowItem
                        key={comment.id}
                        comment={comment}
                        onLike={handleCommentLike}
                        onReply={handleReply}
                        onDelete={handleDeleteComment}
                        onReport={handleReportComment}
                      />
                    ))
                  )}
                </div>

                {/* Load All Comments */}
                {(commentsCursor || isMockItem) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (commentsCursor && resolvedId) {
                        void loadCommentsList(resolvedId, commentsCursor);
                      }
                    }}
                    className="brand-gradient-text self-center font-outfit text-sm font-medium hover:underline py-2"
                  >
                    Load All Comments
                  </button>
                )}
              </>
            ) : null}
          </article>

          {/* Right column: Mentors label on article view */}
          <FeedsRightSidebar mentorsLabel={isArticle} />
        </div>
      </main>

      {item && (
        <ReportModal
          open={reportOpen}
          postId={item.id}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
