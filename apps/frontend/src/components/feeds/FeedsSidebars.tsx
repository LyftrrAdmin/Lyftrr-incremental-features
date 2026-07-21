'use client';

import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';

export const ANALYTICS = [
  { label: 'Impressions', value: '1.2k' },
  { label: 'Posts', value: '24' },
  { label: 'Articles', value: '18' },
  { label: 'Comments', value: '100' },
  { label: 'Likes', value: '180' },
  { label: 'Saves', value: '14' },
] as const;

export const SAVED_ARTICLES = [
  '5 PM Interview mistakes (and how to avoid them)',
  'How I moved from Engineering to Product...',
  'Roadmap to become a Senior PM in 2026',
] as const;

export const TRENDING_ARTICLES = [
  '5 PM Interview mistakes that cost you the offer',
  'Roadmap to become a Senior PM in 2026',
] as const;

export const RISERS = [
  { name: 'Madhari Roy', match: '94% Match', avatar: '/images/myra-smith-avatar.png' },
  { name: 'Mia Sharma', match: '94% Match', avatar: '/images/akash-rai-avatar.png' },
  { name: 'Rohit Kapoor', match: '94% Match', avatar: '/images/arun-kumar-avatar.png' },
] as const;

export const LIFTERS = [
  { name: 'Madhari Roy', match: '94% Match', avatar: '/images/myra-smith-avatar.png' },
  { name: 'Mukesh Sharma', match: '94% Match', avatar: '/images/akash-rai-avatar.png' },
  { name: 'Rohit Kapoor', match: '94% Match', avatar: '/images/arun-kumar-avatar.png' },
] as const;

const FEEDS_ICON_MASK_STYLE = {
  WebkitMaskSize: 'contain',
  maskSize: 'contain',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskPosition: 'center',
  maskPosition: 'center',
} as const;

export function HeartIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <path d="M8 13.5s-5-3.2-5-6.8a3 3 0 0 1 5.2-2.1A3 3 0 0 1 13 6.7c0 3.6-5 6.8-5 6.8Z" fill="#FF4D6D" />
    </svg>
  );
}

export function FeedsCommentIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-feeds-meta-text ${className}`}
      style={{
        ...FEEDS_ICON_MASK_STYLE,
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
        ...FEEDS_ICON_MASK_STYLE,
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

export function AnalyticsMetricsGrid() {
  return (
    <div className="grid grid-cols-3 grid-rows-2 overflow-hidden rounded-[12px]">
      {ANALYTICS.map((item, index) => {
        const row = Math.floor(index / 3);
        const col = index % 3;
        const isCheckerDark = (row + col) % 2 === 0;
        return (
          <div
            key={item.label}
            className={`flex flex-col items-center justify-center gap-1 py-4 ${
              isCheckerDark ? 'bg-feeds-grid-dark' : 'bg-feeds-grid-light'
            } ${col < 2 ? 'border-r border-dash-notif-divider' : ''} ${row < 1 ? 'border-b border-dash-notif-divider' : ''}`}
          >
            <p className="brand-gradient-text font-outfit text-lg font-semibold leading-none">{item.value}</p>
            <p className="font-outfit text-[11px] text-dash-text-quiet">{item.label}</p>
          </div>
        );
      })}
    </div>
  );
}

export function InsightCard({ title, likes = '100', readTime = '5 min read' }: { title: string; likes?: string; readTime?: string }) {
  return (
    <article className="dash-mission-gradient-bg relative flex shrink-0 flex-col gap-2 rounded-[16px] border-[0.5px] border-dash-calendar-muted p-3 shadow-[0px_0px_8px_0px_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-2">
        <p className="font-outfit text-xs font-medium text-auth-text">{title}</p>
        <span className="flex shrink-0 items-center gap-1 font-outfit text-xs text-feeds-like-count">
          <svg viewBox="0 0 16 16" fill="none" className="h-[13px] w-[13px]" aria-hidden>
            <path d="M8 13.5s-5-3.2-5-6.8a3 3 0 0 1 5.2-2.1A3 3 0 0 1 13 6.7c0 3.6-5 6.8-5 6.8Z" fill="#FF0404" />
          </svg>
          {likes}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <span className="brand-gradient-text font-outfit text-[10px] font-medium">{readTime}</span>
        <button
          type="button"
          className="flex h-[22px] items-center justify-center rounded-[7px] bg-auth-btn px-2.5 font-outfit text-xs text-white"
        >
          Read Insight
        </button>
      </div>
    </article>
  );
}

export function PersonSuggestionRow({
  name,
  match,
  avatar,
  actionLabel,
}: {
  name: string;
  match: string;
  avatar: string;
  actionLabel: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-feeds-divider py-3 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} src={avatar} size="sm" />
        <div className="min-w-0">
          <p className="truncate font-outfit text-sm font-medium text-auth-text">{name}</p>
          <p className="brand-gradient-text font-outfit text-xs">{match}</p>
        </div>
      </div>
      <button type="button" className="shrink-0 rounded-[7px] bg-auth-btn px-3 py-1.5 font-outfit text-xs text-white">
        {actionLabel}
      </button>
    </div>
  );
}

function SidebarSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 font-outfit text-[16px] font-medium text-auth-text">{title}</h3>
      {children}
    </div>
  );
}

export function FeedsLeftSidebar() {
  return (
    <div className="flex flex-col gap-6 lg:sticky lg:top-[97px]">
      <section className="rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
        <h2 className="mb-4 font-outfit text-lg font-semibold text-white">My Analytics</h2>
        <AnalyticsMetricsGrid />
      </section>

      <section className="rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
        <h2 className="mb-4 font-outfit text-[16px] font-medium text-auth-text">Saved Articles</h2>
        <div className="flex flex-col gap-3">
          {SAVED_ARTICLES.map((title) => (
            <InsightCard key={title} title={title} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function FeedsRightSidebar() {
  return (
    <div className="flex flex-col gap-6 lg:sticky lg:top-[97px]">
      <section className="overflow-hidden rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
        <div className="flex items-center gap-2 border-b-[0.5px] border-dash-panel-border bg-feeds-header-band-bg p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/feeds-trending-flame-icon.png" alt="" className="h-[17px] w-[17px]" />
          <h2 className="font-outfit text-[16px] font-medium text-auth-text">Trending this week</h2>
        </div>

        <div className="flex flex-col gap-5 p-5">
          <SidebarSection title="Articles">
            <div className="flex flex-col gap-3">
              {TRENDING_ARTICLES.map((title) => (
                <InsightCard key={title} title={title} />
              ))}
            </div>
          </SidebarSection>

          <SidebarSection title="Risers">
            <div>
              {RISERS.map((person) => (
                <PersonSuggestionRow key={person.name} {...person} actionLabel="+Connect" />
              ))}
            </div>
          </SidebarSection>

          <SidebarSection title="Lifters">
            <div>
              {LIFTERS.map((person) => (
                <PersonSuggestionRow key={person.name} {...person} actionLabel="View Profile" />
              ))}
            </div>
          </SidebarSection>
        </div>
      </section>
    </div>
  );
}
