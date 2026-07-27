'use client';

import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const SELECT_CLASS =
  'h-8 appearance-none rounded-[10px] border-0 bg-feeds-editor-select-bg pl-2 pr-6 font-outfit text-sm text-white outline-none';

const TOOL_BUTTON_CLASS = 'flex h-6 shrink-0 items-center justify-center text-feeds-editor-icon transition-colors hover:text-white';

const TOOL_DROPDOWN_CLASS = 'flex h-6 shrink-0 items-center gap-1 text-feeds-editor-icon transition-colors hover:text-white';

const TOOLBAR_DIVIDER_CLASS = 'h-6 w-px shrink-0 bg-feeds-editor-divider';

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path d="M4 6.5 8 10.5 12 6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MiniChevronDownIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden>
      <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TinyCaretIcon() {
  return (
    <svg viewBox="0 0 8 8" className="h-2 w-2" fill="currentColor" aria-hidden>
      <path d="M1.2 2.6 4 5.4 6.8 2.6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <circle cx="3" cy="4" r="1.1" />
      <circle cx="3" cy="8" r="1.1" />
      <circle cx="3" cy="12" r="1.1" />
      <path d="M6 3.3h8v1.3H6V3.3Zm0 4h8v1.3H6V7.3Zm0 4h8v1.3H6v-1.3Z" />
    </svg>
  );
}

function NumberListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2.4 2.8h1.2v2.6H2.4V2.8Zm0 4.6h1.8v1H3.1v.4h1.1v1H3.1v.5h1.2V11H2.4V7.4ZM6.2 3.3h8v1.3h-8V3.3Zm0 4h8v1.3h-8V7.3Zm0 4h8v1.3h-8v-1.3Z" />
    </svg>
  );
}

function ChecklistIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path d="M2.2 4.2 3.5 5.5 5.8 2.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.2 10.2 3.5 11.5 5.8 8.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.5 4h6.5M7.5 10h6.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function AlignLeftIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm0 3h8v1.3H2V6Zm0 3h12v1.3H2V9Zm0 3h8v1.3H2v-1.3Z" />
    </svg>
  );
}

function AlignCenterIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm3 3h6v1.3H5V6Zm-3 3h12v1.3H2V9Zm3 3h6v1.3H5v-1.3Z" />
    </svg>
  );
}

function AlignRightIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm4 3h8v1.3H6V6Zm-4 3h12v1.3H2V9Zm4 3h8v1.3H6v-1.3Z" />
    </svg>
  );
}

function AlignJustifyIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm0 3h12v1.3H2V6Zm0 3h12v1.3H2V9Zm0 3h12v1.3H2v-1.3Z" />
    </svg>
  );
}

function LineSpacingIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M3 3.2v9.6M3 3.2 1.7 4.5M3 3.2 4.3 4.5M3 12.8 1.7 11.5M3 12.8 4.3 11.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7 4h7M7 8h7M7 12h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function DecreaseIndentIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M6.2 8 2.8 5.6v4.8L6.2 8Z" />
      <path d="M7.5 4h6.5v1.3H7.5V4Zm0 3.5h6.5v1.3H7.5V7.5Zm0 3.5h6.5V12.3H7.5V11Z" />
    </svg>
  );
}

function IncreaseIndentIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2.8 8 6.2 5.6v4.8L2.8 8Z" />
      <path d="M7.5 4h6.5v1.3H7.5V4Zm0 3.5h6.5v1.3H7.5V7.5Zm0 3.5h6.5V12.3H7.5V11Z" />
    </svg>
  );
}

function ClearFormatIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M4.2 3.2h5.2c1.7 0 2.8 1 2.8 2.6 0 1.2-.6 2.1-1.6 2.5L13 12.8H11l-2.2-4H6.2v4H4.2V3.2Zm2 1.5v3h2.2c.9 0 1.4-.5 1.4-1.5s-.5-1.5-1.4-1.5H6.2Z"
        fill="currentColor"
      />
      <path d="M2.2 13.2 13.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 22 13" className="h-[13px] w-[22px]" fill="none" aria-hidden>
      <path d="M8.2 8.2a3.6 3.6 0 0 0 5.1-.1l2-2a3.6 3.6 0 1 0-5.1-5.1L9.2 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M13.8 4.8a3.6 3.6 0 0 0-5.1.1l-2 2a3.6 3.6 0 1 0 5.1 5.1L12.8 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" aria-hidden>
      <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="9.2" r="1.5" fill="currentColor" />
      <path d="M3.8 16.8 8.2 12.6l3.2 2.8 3.4-3.6 5.2 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CreateArticlePage() {
  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Create Article</h1>
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="dash-edit-btn-gradient-border flex h-[44px] items-center justify-center rounded-[10px] px-5 font-outfit text-[16px] text-dash-view-profile-text transition-colors hover:text-white"
            >
              Preview
            </button>
            <button
              type="button"
              className="flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-5 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              Publish
            </button>
          </div>
        </header>

        <section
          aria-label="Article editor"
          className="overflow-hidden rounded-[24px] border-[0.5px] border-feeds-editor-shell-border bg-dash-panel-bg"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-feeds-editor-shell-border bg-dash-calendar-bg px-4 py-3">
            <div className="relative">
              <select className={`${SELECT_CLASS} w-[110px]`} defaultValue="paragraph" aria-label="Text style">
                <option value="paragraph">Paragraph</option>
                <option value="h1">Heading 1</option>
                <option value="h2">Heading 2</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            <div className="relative">
              <select className={`${SELECT_CLASS} w-[85px]`} defaultValue="arial" aria-label="Font">
                <option value="arial">Arial</option>
                <option value="outfit">Outfit</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>

            <div className="flex items-center gap-3.5" aria-label="Text style">
              <button type="button" className={`${TOOL_BUTTON_CLASS} scale-110 font-bold`} aria-label="Bold">
                B
              </button>
              <button type="button" className={`${TOOL_BUTTON_CLASS} scale-110 italic`} aria-label="Italic">
                I
              </button>
              <button type="button" className={`${TOOL_BUTTON_CLASS} scale-110 underline`} aria-label="Underline">
                U
              </button>
              <button type="button" className={`${TOOL_BUTTON_CLASS} scale-110 line-through`} aria-label="Strikethrough">
                S
              </button>
              <button type="button" className="flex h-6 shrink-0 items-center gap-1 text-feeds-editor-icon" aria-label="Text color">
                <span className="h-3.5 w-3.5 shrink-0 rounded-[3px] bg-feeds-editor-swatch" />
                <MiniChevronDownIcon />
              </button>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            <div className="flex flex-wrap items-center gap-5" aria-label="Paragraph tools">
              <button type="button" className={TOOL_DROPDOWN_CLASS} aria-label="Bulleted list">
                <ListIcon />
                <TinyCaretIcon />
              </button>
              <button type="button" className={TOOL_DROPDOWN_CLASS} aria-label="Numbered list">
                <NumberListIcon />
                <TinyCaretIcon />
              </button>
              <button type="button" className={TOOL_DROPDOWN_CLASS} aria-label="Checklist">
                <ChecklistIcon />
                <TinyCaretIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Align left">
                <AlignLeftIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Align center">
                <AlignCenterIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Align right">
                <AlignRightIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Justify">
                <AlignJustifyIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Line spacing">
                <LineSpacingIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Decrease indent">
                <DecreaseIndentIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Increase indent">
                <IncreaseIndentIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Clear formatting">
                <ClearFormatIcon />
              </button>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            <div className="flex items-center gap-3" aria-label="Attachments">
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Insert link">
                <LinkIcon />
              </button>
              <button type="button" className={TOOL_BUTTON_CLASS} aria-label="Insert image">
                <ImageIcon />
              </button>
            </div>

            <div className="relative ml-auto">
              <select className={`${SELECT_CLASS} w-[90px]`} defaultValue="button" aria-label="Insert button">
                <option value="button">Button</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>

            <div className="relative">
              <select className={`${SELECT_CLASS} w-[70px]`} defaultValue="more" aria-label="More options">
                <option value="more">More</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>
          </div>

          <div className="px-6 py-8 sm:px-10">
            <input
              type="text"
              className="w-full bg-transparent font-outfit text-3xl text-feeds-editor-placeholder outline-none placeholder:text-feeds-editor-placeholder sm:text-[42px]"
              placeholder="Title of your article..."
              aria-label="Article title"
            />
            <input
              type="text"
              className="mt-2 w-full bg-transparent font-outfit text-lg text-feeds-editor-placeholder outline-none placeholder:text-feeds-editor-placeholder"
              placeholder="Add a subtitle (optional)"
              aria-label="Article subtitle"
            />
            <div className="mt-8 border-t border-feeds-divider" />
            <textarea
              className="mt-8 min-h-[360px] w-full resize-none bg-transparent font-outfit text-[16px] leading-relaxed text-auth-text outline-none placeholder:text-feeds-editor-placeholder"
              placeholder="Start writing your article...."
              aria-label="Article body"
            />
          </div>
        </section>
      </main>
    </div>
  );
}
