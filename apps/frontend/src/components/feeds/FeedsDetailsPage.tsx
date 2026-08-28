'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { Avatar } from '@/components/ui/Avatar';
import { EngagementBar, FeedsLeftSidebar, FeedsRightSidebar, HeartIcon } from '@/components/feeds/FeedsSidebars';

const COMMENTS = [
  {
    id: '1',
    name: 'Akash Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/akash-rai-avatar.png',
  },
  {
    id: '2',
    name: 'Madhav Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/akash-rai-avatar.png',
  },
] as const;

function CommentRow({ comment }: { comment: (typeof COMMENTS)[number] }) {
  return (
    <div className="flex gap-3 border-b border-feeds-divider py-4 last:border-b-0">
      <Avatar name={comment.name} src={comment.avatar} size="md" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-outfit text-sm font-medium text-auth-text">
          {comment.name}
          <span className="font-outfit text-xs font-normal text-dash-text-role">{comment.time}</span>
        </p>
        <p className="mt-1 font-outfit text-sm font-light text-dash-text-role">{comment.body}</p>
        <div className="mt-2 flex items-center gap-4">
          <button type="button" className="flex items-center gap-1">
            <HeartIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-outfit text-xs text-dash-view-profile-text">100</span>
          </button>
          <button type="button" className="font-outfit text-xs text-dash-text-role transition-colors hover:text-white">
            Reply
          </button>
        </div>
      </div>
    </div>
  );
}

export function FeedsDetailsPage() {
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
            <Link href="/feeds-all" className="transition-colors hover:text-white">
              Feeds
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <Link href="/feeds-articles" className="transition-colors hover:text-white">
              Articles
            </Link>
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[302px_1fr_302px] lg:items-start">
          <FeedsLeftSidebar />

          {/* Center column */}
          <article className="flex min-w-0 flex-col gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/feeds-article-thumbnail.png"
              alt="5 PM Interview mistakes (and how to avoid them)"
              className="h-[316px] w-full rounded-[10px] object-cover"
            />

            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="font-outfit text-2xl text-auth-text">5 PM Interview mistakes (and how to avoid them)</h2>
              <span className="brand-gradient-text shrink-0 font-outfit text-[16px] font-medium">10 min read</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-feeds-divider pb-6">
              <div className="flex items-center gap-3">
                <Avatar name="Priya Kapoor" src="/images/myra-smith-avatar.png" size="md" />
                <div>
                  <p className="font-outfit text-[16px] font-medium text-auth-text">Priya Kapoor</p>
                  <p className="flex items-center gap-2 font-outfit text-sm text-dash-text-role">
                    Product Designer, Swiggy
                    <span className="h-1 w-1 rounded-full bg-feeds-meta-text" aria-hidden />
                    2 hr
                  </p>
                </div>
              </div>
              <button type="button" className="flex items-center gap-2 font-outfit text-[16px] text-feeds-meta-text">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/feeds-bookmark-icon.svg" alt="" className="h-5 w-5" aria-hidden />
                Bookmark
              </button>
            </div>

            <div className="font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
              <p>
                Landing a Product Manager role isn&apos;t just about knowing frameworks and buzzwords. Most
                candidates fail interviews not because they lack knowledge, but because they communicate it
                poorly.
              </p>
              <p className="mt-6">
                After reviewing hundreds of PM interview experiences and mentoring aspiring product managers,
                I&apos;ve noticed the same mistakes appear repeatedly.
              </p>
              <p className="mt-6">Here are the five most common PM interview mistakes—and how you can avoid them.</p>
            </div>

            <div>
              <h3 className="font-outfit text-xl font-medium text-auth-text">1. Jumping Straight To The Solution</h3>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                One of the biggest mistakes candidates make is rushing into feature ideas before fully
                understanding the problem.
              </p>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">When asked:</p>
              <p className="mt-2 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                &quot;How would you improve Spotify?&quot;
              </p>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                Many candidates immediately start suggesting new features.
                <br />
                Strong PMs do something different.
              </p>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">They first ask:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                <li>Who is the user?</li>
                <li>What problem are we solving?</li>
                <li>What business goal are we optimizing for?</li>
                <li>How will success be measured?</li>
              </ul>
              <h3 className="mt-8 font-outfit text-xl font-medium text-auth-text">How To Avoid It</h3>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                Slow down. Spend the first few minutes clarifying assumptions and defining the problem space
                before proposing solutions.
              </p>
              <p className="mt-4 font-outfit text-[16px] leading-relaxed text-feeds-meta-text">
                Interviewers are evaluating your thinking process, not your creativity alone.
              </p>
            </div>

            <div className="border-b border-feeds-divider pb-6">
              <EngagementBar />
            </div>

            <div className="flex items-center gap-3">
              <Avatar name="You" src="/images/myra-smith-avatar.png" size="md" />
              <input
                type="text"
                placeholder="Add your thoughts..."
                className="h-[53px] flex-1 rounded-[15px] border-[1.28px] border-feeds-comment-border bg-dash-panel-bg px-4 font-outfit text-sm text-white outline-none placeholder:text-feeds-comment-placeholder"
              />
            </div>

            <div className="border-b border-feeds-divider pb-2">
              <h3 className="mb-2 font-outfit text-xl font-medium text-white">All Comments</h3>
              {COMMENTS.map((comment) => (
                <CommentRow key={comment.id} comment={comment} />
              ))}
            </div>

            <button
              type="button"
              className="brand-gradient-text self-center font-outfit text-sm"
            >
              Load All Comments
            </button>
          </article>

          <FeedsRightSidebar />
        </div>
      </main>
    </div>
  );
}
