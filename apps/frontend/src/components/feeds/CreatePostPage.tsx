'use client';

import { useRouter } from 'next/navigation';
import { FeedsPage } from '@/components/feeds/FeedsPage';

function PhotoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="var(--color-feeds-tool-text)" strokeWidth="1.2" />
      <circle cx="5.5" cy="6" r="1.2" fill="var(--color-feeds-tool-text)" />
      <path
        d="M1.8 11.5 5.5 8l2.8 2.5L11 8.2l3.2 3.3"
        stroke="var(--color-feeds-tool-text)"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="1.5" y="3.5" width="9" height="9" rx="1.5" stroke="var(--color-feeds-tool-text)" strokeWidth="1.2" />
      <path d="M10.5 6.5 14.5 4.5v7L10.5 9.5" stroke="var(--color-feeds-tool-text)" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function PollIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <path d="M3.5 12.5V8M8 12.5V4M12.5 12.5V7" stroke="var(--color-feeds-tool-text)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ScheduleIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="2" y="3" width="12" height="11" rx="1.5" stroke="var(--color-feeds-tool-text)" strokeWidth="1.2" />
      <path d="M2 6.5h12M5 1.5v3M11 1.5v3" stroke="var(--color-feeds-tool-text)" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="10.5" cy="10" r="2.2" stroke="var(--color-feeds-tool-text)" strokeWidth="1" />
      <path d="M10.5 9v1.2l.8.5" stroke="var(--color-feeds-tool-text)" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-[14px] w-[14px]" aria-hidden>
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const TOOLS = [
  { label: 'Photo', Icon: PhotoIcon },
  { label: 'Video', Icon: VideoIcon },
  { label: 'Poll', Icon: PollIcon },
  { label: 'Schedule', Icon: ScheduleIcon },
] as const;

export function CreatePostPage() {
  const router = useRouter();

  const handleClose = () => {
    router.push('/feeds-all');
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-dash-header-bg">
      <div className="pointer-events-none select-none opacity-40" aria-hidden>
        <FeedsPage initialTab="For You" showArticleInFeed />
      </div>

      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
        role="presentation"
        onClick={handleClose}
      >
        <div
          className="relative w-full max-w-[806px] rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-post-title"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mb-5 flex items-center justify-between">
            <h2 id="create-post-title" className="font-outfit text-2xl font-semibold text-auth-text">
              Create post
            </h2>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="flex h-[27px] w-[27px] items-center justify-center rounded-full bg-feeds-comment-border text-feeds-tool-text transition-colors hover:text-white"
            >
              <CloseIcon />
            </button>
          </div>

          <div className="overflow-hidden rounded-[15px] border-2 border-feeds-editor-border bg-auth-input">
            <textarea
              className="h-[174px] w-full resize-none bg-transparent px-[18px] pt-[21px] font-outfit text-sm text-white outline-none placeholder:text-auth-placeholder"
              placeholder="What's on your mind?"
              aria-label="What's on your mind?"
            />
            <div className="border-t-[0.3px] border-feeds-editor-border" />
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
              <div className="flex flex-wrap items-center gap-5">
                {TOOLS.map(({ label, Icon }) => (
                  <button
                    key={label}
                    type="button"
                    className="flex items-center gap-1.5 font-outfit text-sm text-feeds-tool-text transition-colors hover:text-white"
                  >
                    <Icon />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-4">
                <button type="button" className="font-outfit text-sm text-feeds-tool-text">
                  Save as Draft
                </button>
                <button
                  type="button"
                  className="flex h-8 items-center justify-center rounded-[10px] bg-white px-5 font-outfit text-sm font-medium text-dash-panel-bg transition-opacity hover:opacity-90"
                >
                  Post
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
