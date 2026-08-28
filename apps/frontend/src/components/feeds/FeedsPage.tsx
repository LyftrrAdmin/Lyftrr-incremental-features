'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useRouter } from 'next/navigation';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { Avatar } from '@/components/ui/Avatar';
import { EngagementBar, FeedsLeftSidebar, FeedsRightSidebar } from '@/components/feeds/FeedsSidebars';
import { usePlan } from '@/contexts/PlanContext';

export const FEED_TABS = ['For You', 'Posts', 'Articles'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

const FEED_TAB_HREFS: Record<FeedTab, string> = {
  'For You': '/feeds-all',
  Posts: '/feeds-post',
  Articles: '/feeds-articles',
};

const FEED_ARTICLES = [
  { id: '1', title: '5 PM Interview mistakes (and how to avoid them)', readTime: '10 min read', author: 'by Priya Kapoor' },
  { id: '2', title: 'How I moved from Engineering to Product Management', readTime: '10 min read', author: 'by Priya Kapoor' },
  { id: '3', title: 'Roadmap to become a Senior PM in 2026', readTime: '10 min read', author: 'by Priya Kapoor' },
  { id: '4', title: '5 PM Interview mistakes (and how to avoid them)', readTime: '10 min read', author: 'by Priya Kapoor' },
  { id: '5', title: 'How to Crack Product Sense Interviews', readTime: '10 min read', author: 'by Priya Kapoor' },
  { id: '6', title: 'Building a Strong Case Study Portfolio', readTime: '10 min read', author: 'by Priya Kapoor' },
] as const;

const BASE_POSTS = [
  {
    id: 'priya',
    author: 'Priya Kapoor',
    avatar: '/images/myra-smith-avatar.png',
    role: 'Product Designer',
    company: 'Swiggy',
    time: '2 hr',
    body: 'Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.',
  },
  {
    id: 'jia',
    author: 'Jia Sharma',
    avatar: '/images/akash-rai-avatar.png',
    role: 'Product Designer',
    company: 'Swiggy',
    time: '2 hr',
    body: 'Just received an offer from RazorPay. This is such an amazing opportunity I am thrilled.',
    image: '/images/jia-sharma-post.png',
  },
  {
    id: 'aarav',
    author: 'Aarav Rai',
    avatar: '/images/aarav-rai-avatar.png',
    role: 'Product Designer',
    company: 'Swiggy',
    time: '2 hr',
    body: 'Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.',
  },
] as const;

const AKASH_POST = {
  id: 'akash',
  author: 'Akash Roy',
  avatar: '/images/akash-rai-avatar.png',
  role: 'Product Designer',
  company: 'Swiggy',
  time: '2 hr',
  body: "What are the best PM books you've read that changed your way of thinking completely?",
  hashtags: '#ProductDesign #AI/ML #DesignThinking',
} as const;

const EMBEDDED_ARTICLE = {
  id: 'embedded-roadmap',
  title: 'Roadmap to become a Senior PM in 2026',
  readTime: '10 min read',
  author: 'by Priya Kapoor',
  thumbnail: '/images/feeds-article-thumbnail.png',
} as const;

function PostHeader({
  author,
  avatar,
  role,
  company,
  time,
}: {
  author: string;
  avatar: string;
  role: string;
  company: string;
  time: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={author} src={avatar} size="md" />
      <div className="min-w-0 flex-1">
        <p className="font-outfit text-lg font-medium text-auth-text">{author}</p>
        <p className="flex items-center gap-2 font-outfit text-sm text-dash-text-role">
          {role}, {company}
          <span className="h-1 w-1 rounded-full brand-gradient-bg" aria-hidden />
          {time}
        </p>
      </div>
    </div>
  );
}

function PostCard({ post }: { post: (typeof BASE_POSTS)[number] | typeof AKASH_POST }) {
  const hashtags = 'hashtags' in post ? post.hashtags : undefined;
  const image = 'image' in post ? post.image : undefined;

  return (
    <article className="border-b border-feeds-divider pb-6">
      <PostHeader author={post.author} avatar={post.avatar} role={post.role} company={post.company} time={post.time} />
      <p className="mt-3 font-outfit text-sm font-light leading-relaxed text-dash-text-role">{post.body}</p>
      {hashtags && <p className="mt-2 brand-gradient-text font-outfit text-sm">{hashtags}</p>}
      {image && (
        <div className="mt-4 overflow-hidden rounded-[24px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" className="h-auto max-h-[269px] w-full object-cover" />
        </div>
      )}
      <EngagementBar />
    </article>
  );
}

function ArticleRow({ article }: { article: { id: string; title: string; readTime: string; author: string } }) {
  return (
    <article className="border-b border-feeds-divider pb-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link href="/feeds-details" className="font-outfit text-lg text-auth-text hover:underline">
            {article.title}
          </Link>
          <p className="mt-3 flex flex-wrap items-center gap-2 font-outfit text-sm">
            <span className="brand-gradient-text font-medium">{article.readTime}</span>
            <span className="h-1 w-1 rounded-full bg-feeds-meta-text" aria-hidden />
            <span className="text-feeds-meta-text">{article.author}</span>
          </p>
          <EngagementBar />
        </div>
        <Link href="/feeds-details" className="h-[66px] w-[158px] shrink-0 overflow-hidden rounded-[10px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/feeds-article-thumbnail.png" alt="" className="h-full w-full object-cover" />
        </Link>
      </div>
    </article>
  );
}

export function FeedsPage({
  initialTab,
  showArticleInFeed = true,
}: {
  initialTab: FeedTab;
  showArticleInFeed?: boolean;
}) {
  const router = useRouter();
  const { isAccelerate, loading: planLoading } = usePlan();
  const activeTab = initialTab;
  const articlesOnly = activeTab === 'Articles';
  const activeTabIndex = FEED_TABS.indexOf(activeTab);

  // Feeds (Community access) is Accelerate-only. Wait for the plan to actually
  // resolve before deciding — redirecting on the initial null/loading value
  // would bounce every user (including Accelerate ones) off this page.
  useEffect(() => {
    if (planLoading || isAccelerate) return;
    router.replace('/settings-subscription');
  }, [planLoading, isAccelerate, router]);

  const handleTabClick = (tab: FeedTab) => {
    router.push(FEED_TAB_HREFS[tab]);
  };

  const posts = [
    BASE_POSTS[0],
    showArticleInFeed ? null : AKASH_POST,
    showArticleInFeed ? EMBEDDED_ARTICLE : null,
    BASE_POSTS[1],
    BASE_POSTS[2],
  ];

  // Don't flash the Community feed content while the plan is still resolving,
  // or for the instant before the redirect effect above fires for a
  // non-Accelerate user.
  if (planLoading || !isAccelerate) {
    return (
      <div className="min-h-screen w-full bg-dash-header-bg">
        <DashboardTopBar />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex items-center justify-between gap-4">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Feeds</h1>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Feeds</span>
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[302px_1fr_302px] lg:items-start">
          <FeedsLeftSidebar />

          {/* Center column */}
          <div className="flex min-w-0 flex-col gap-5">
            <section className="rounded-[15px] bg-dash-payment-tab-bg p-4">
              <input
                type="text"
                placeholder="What's on your mind?"
                className="w-full bg-transparent font-outfit text-[16px] text-white outline-none placeholder:text-auth-placeholder"
              />
            </section>

            <div className="flex items-center justify-between gap-4">
              <div className="relative flex h-[42px] w-full max-w-[265px] items-center overflow-hidden rounded-[15px] bg-black shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3),inset_0_0_0_1px_rgba(51,51,51,0.45)]">
                <div
                  className="brand-gradient-bg absolute inset-y-1 z-0 rounded-[10px] transition-transform duration-200 ease-out"
                  style={{ width: `${100 / FEED_TABS.length}%`, transform: `translateX(${activeTabIndex * 100}%)` }}
                  aria-hidden
                />
                {FEED_TABS.map((tab) => {
                  const active = tab === activeTab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => handleTabClick(tab)}
                      className={`relative z-[1] flex h-full flex-1 items-center justify-center font-outfit text-sm transition-colors ${
                        active ? 'text-dash-tab-active-text' : 'text-dash-text-quiet hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => router.push(articlesOnly ? '/create-article' : '/create-post')}
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] bg-auth-btn px-4 font-outfit text-sm text-white"
              >
                Create
                <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" aria-hidden>
                  <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-6">
              {articlesOnly
                ? FEED_ARTICLES.map((article) => <ArticleRow key={article.id} article={article} />)
                : posts
                    .filter((post): post is NonNullable<typeof post> => post !== null)
                    .map((post) =>
                      'thumbnail' in post ? (
                        <ArticleRow key={post.id} article={post} />
                      ) : (
                        <PostCard key={post.id} post={post} />
                      ),
                    )}
            </div>
          </div>

          <FeedsRightSidebar />
        </div>
      </main>
    </div>
  );
}
