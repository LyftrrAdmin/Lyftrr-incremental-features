'use client';

import { useRouter } from 'next/navigation';
import { FeedsPage } from '@/components/feeds/FeedsPage';

const OVERLAY_CLASS =
  'absolute inset-0 z-[100] bg-black/60';

const MODAL_CLASS =
  'absolute left-[317px] top-[544px] z-[101] box-border h-[388px] w-[806px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const TITLE_CLASS =
  'absolute left-[353px] top-[577px] z-[102] box-border flex h-[34px] w-[252px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CLOSE_BUTTON_CLASS =
  'absolute left-[1059px] top-[582px] z-[102] box-border flex h-[27px] w-[27px] items-center justify-center rounded-full bg-[#2A2A2A] text-[#A9A9A9] opacity-100 transition-colors hover:text-white';

const EDITOR_CLASS =
  'absolute left-[352px] top-[640px] z-[102] box-border h-[226px] w-[732px] overflow-hidden rounded-[15px] border-2 border-solid border-[#656363] bg-[#354749] opacity-100';

const EDITOR_DIVIDER_CLASS =
  'absolute left-[3px] top-[176px] z-[1] box-border h-0 w-[725px] border-t-[0.3px] border-solid border-[#656363] opacity-100';

const TEXTAREA_CLASS =
  'box-border h-[174px] w-full resize-none bg-transparent px-[18px] pt-[21px] text-[14px] font-normal leading-[100%] tracking-[0px] text-white outline-none placeholder:text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const TOOLBAR_CLASS =
  'absolute bottom-[4px] left-0 right-0 z-[2] box-border flex h-[36px] items-center justify-between px-4 opacity-100';

const TOOLS_LEFT_CLASS = 'box-border flex items-center gap-5 opacity-100';

const TOOLS_RIGHT_CLASS = 'box-border flex items-center gap-4 opacity-100';

const TOOL_BUTTON_CLASS =
  'box-border flex items-center gap-[6px] text-[14px] font-normal leading-[18px] tracking-[0px] text-[#A9A9A9] transition-colors hover:text-white opacity-100 [font-family:var(--font-outfit)]';

const DRAFT_CLASS =
  'box-border flex h-[24px] w-[85px] shrink-0 items-center justify-center text-center text-[14px] font-normal leading-[24px] tracking-[0px] text-[#A9A9A9] opacity-100 [font-family:var(--font-outfit)]';

const POST_BUTTON_CLASS =
  'box-border flex h-[32px] w-[112px] items-center justify-center gap-2 rounded-[10px] bg-[#FFFFFF] px-[19.69px] py-3 pr-[19.68px] text-[14px] font-medium leading-[20px] tracking-[0px] text-[#12171E] transition-opacity hover:opacity-90 opacity-100 [font-family:var(--font-outfit)]';

function PhotoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="#A9A9A9" strokeWidth="1.2" />
      <circle cx="5.5" cy="6" r="1.2" fill="#A9A9A9" />
      <path d="M1.8 11.5 5.5 8l2.8 2.5L11 8.2l3.2 3.3" stroke="#A9A9A9" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="1.5" y="3.5" width="9" height="9" rx="1.5" stroke="#A9A9A9" strokeWidth="1.2" />
      <path d="M10.5 6.5 14.5 4.5v7L10.5 9.5" stroke="#A9A9A9" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function PollIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <path d="M3.5 12.5V8M8 12.5V4M12.5 12.5V7" stroke="#A9A9A9" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ScheduleIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
      <rect x="2" y="3" width="12" height="11" rx="1.5" stroke="#A9A9A9" strokeWidth="1.2" />
      <path d="M2 6.5h12M5 1.5v3M11 1.5v3" stroke="#A9A9A9" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="10.5" cy="10" r="2.2" stroke="#A9A9A9" strokeWidth="1" />
      <path d="M10.5 9v1.2l.8.5" stroke="#A9A9A9" strokeWidth="1" strokeLinecap="round" />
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
    <div className="relative min-h-[max(100vh,1600px)] w-full overflow-x-hidden bg-dash-header-bg">
      <div className="pointer-events-none select-none opacity-40" aria-hidden>
        <FeedsPage initialTab="For You" showArticleInFeed />
      </div>

      <div className={OVERLAY_CLASS} role="presentation" onClick={handleClose} />
      <h2 id="create-post-title" className={TITLE_CLASS}>
        Create post
      </h2>
      <button type="button" className={CLOSE_BUTTON_CLASS} aria-label="Close" onClick={handleClose}>
        <CloseIcon />
      </button>
      <div
        className={MODAL_CLASS}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-post-title"
        onClick={(event) => event.stopPropagation()}
      />
      <div
        className={EDITOR_CLASS}
        onClick={(event) => event.stopPropagation()}
      >
        <textarea
          className={TEXTAREA_CLASS}
          placeholder="What's on your mind?"
          aria-label="What's on your mind?"
        />
        <div className={EDITOR_DIVIDER_CLASS} aria-hidden />
        <div className={TOOLBAR_CLASS}>
          <div className={TOOLS_LEFT_CLASS}>
            {TOOLS.map(({ label, Icon }) => (
              <button key={label} type="button" className={TOOL_BUTTON_CLASS}>
                <Icon />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className={TOOLS_RIGHT_CLASS}>
            <button type="button" className={DRAFT_CLASS}>
              Save as Draft
            </button>
            <button type="button" className={POST_BUTTON_CLASS}>
              Post
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
