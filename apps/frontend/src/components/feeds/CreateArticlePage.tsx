'use client';

import { DashboardTopBar } from '@/components/ui/DashboardTopBar';

const PAGE_TITLE_CLASS =
  'absolute left-[40px] top-[119px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const PREVIEW_BUTTON_CLASS =
  'absolute left-[1147px] top-[116px] z-10 box-border flex h-[44px] w-[121px] items-center justify-center gap-2 rounded-[10px] border-[0.5px] border-solid border-transparent px-[19.69px] py-3 opacity-100 transition-colors hover:text-white [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const PREVIEW_LABEL_CLASS =
  'box-border flex h-[24px] w-[57px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const PUBLISH_BUTTON_CLASS =
  'absolute left-[1282px] top-[116px] z-10 box-border flex h-[44px] w-[118px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] px-[19.69px] py-3 pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const PUBLISH_LABEL_CLASS =
  'box-border flex h-[24px] w-[50px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';
const EDITOR_SHELL_CLASS =
  'absolute left-[40px] top-[179px] z-10 box-border h-[930px] w-[1362px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#474747] bg-[#060E1680] opacity-100';

const TOOLBAR_CLASS =
  'box-border flex h-[56px] w-full items-center gap-3 overflow-x-auto border-b-[0.5px] border-solid border-[#454545] px-5 opacity-100';

const TOOLBAR_SELECT_CLASS =
  'box-border h-[32px] rounded-[8px] border-[0.5px] border-solid border-[#454545] bg-[#0C1219] px-3 text-[13px] font-normal text-[#DDDDDD] outline-none opacity-100 [font-family:var(--font-outfit)]';

const TOOL_ICON_BUTTON_CLASS =
  'box-border flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] text-[#A9A9A9] transition-colors hover:bg-[#1A222C] hover:text-white opacity-100';

const COLOR_SWATCH_CLASS =
  'box-border h-4 w-4 shrink-0 rounded-[3px] bg-[#0B9BC1] opacity-100';

const TITLE_INPUT_CLASS =
  'box-border flex h-[74px] w-[646px] items-center bg-transparent text-[50px] font-normal leading-[60px] tracking-[0px] text-[#8F8F8F] outline-none opacity-100 placeholder:text-[#8F8F8F] [font-family:var(--font-outfit)]';

const SUBTITLE_INPUT_CLASS =
  'box-border flex h-[42px] w-[646px] items-center bg-transparent text-[20px] font-normal leading-[60px] tracking-[0px] text-[#8F8F8F] outline-none opacity-100 placeholder:text-[#8F8F8F] [font-family:var(--font-outfit)]';

const DIVIDER_CLASS =
  'mx-10 mt-8 box-border h-0 border-t-[0.5px] border-solid border-[#454545] opacity-100';

const BODY_TEXTAREA_CLASS =
  'mt-8 box-border min-h-[360px] w-full resize-none overflow-hidden bg-transparent px-10 pb-10 text-[16px] font-normal leading-[28px] tracking-[0] text-[#DDDDDD] outline-none placeholder:text-[#5B5B5B] opacity-100 [font-family:var(--font-outfit)]';

function BoldIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M4 2.5h5.2a3 3 0 0 1 2.1 5.1A3.2 3.2 0 0 1 9.4 13.5H4V2.5Zm2.2 4.3h2.6a1.1 1.1 0 0 0 0-2.2H6.2v2.2Zm0 4.6h3a1.3 1.3 0 1 0 0-2.6h-3v2.6Z" />
    </svg>
  );
}

function ItalicIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M7 2.5h5v1.8H9.8L7.4 11.7H9V13.5H4v-1.8h2.2L8.6 4.3H7V2.5Z" />
    </svg>
  );
}

function UnderlineIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M4 2.5h2.1v6.2a1.9 1.9 0 1 0 3.8 0V2.5H12v6.2a4 4 0 0 1-8 0V2.5ZM3.5 13h9v1.5h-9V13Z" />
    </svg>
  );
}

function StrikeIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M3 7.2h10v1.6H3V7.2Zm5.1-4.7c1.9 0 3.2.9 3.2 2.4H9.2c0-.4-.4-.7-1.1-.7-.8 0-1.2.3-1.2.8 0 .4.3.6 1.4.9l.7.2c1.8.5 2.8 1.3 2.8 2.9 0 1.8-1.5 3-3.7 3-2.2 0-3.7-1.1-3.8-2.8h2.1c.1.6.6 1 1.6 1 1 0 1.5-.4 1.5-.9 0-.5-.3-.8-1.5-1.1l-.8-.2C4.9 7.5 3.9 6.6 3.9 5.1c0-1.6 1.4-2.6 3.4-2.6Z" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <circle cx="3" cy="4" r="1" />
      <circle cx="3" cy="8" r="1" />
      <circle cx="3" cy="12" r="1" />
      <path d="M6 3.3h7v1.4H6V3.3Zm0 4h7v1.4H6V7.3Zm0 4h7v1.4H6v-1.4Z" />
    </svg>
  );
}

function NumberListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2.2 2.5h1.6v3.2H2.6V4.3H2.2V2.5Zm0 5.2h2.2v1.1H3.2v.5h1.2v1.1H3.2v.6h1.3V12H2.2V7.7ZM6 3.3h8v1.4H6V3.3Zm0 4h8v1.4H6V7.3Zm0 4h8v1.4H6v-1.4Z" />
    </svg>
  );
}

function AlignLeftIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.4H2V3Zm0 3h8v1.4H2V6Zm0 3h12v1.4H2V9Zm0 3h8v1.4H2V12Z" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4" aria-hidden>
      <path
        d="M6.5 9.5a3 3 0 0 0 4.2-.1l1.6-1.6a3 3 0 0 0-4.2-4.2L7.3 4.4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M9.5 6.5a3 3 0 0 0-4.2.1L3.7 8.2a3 3 0 0 0 4.2 4.2l.8-.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="5.5" cy="6" r="1.1" fill="currentColor" />
      <path d="M1.8 11.5 5.5 8l2.8 2.5L11 8.2l3.2 3.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CreateArticlePage() {
  return (
    <div className="relative min-h-[max(100vh,1129px)] w-full overflow-x-clip bg-dash-header-bg">
      <DashboardTopBar />

      <h1 className={PAGE_TITLE_CLASS}>Create Article</h1>
      <button type="button" className={PREVIEW_BUTTON_CLASS}>
        <span className={PREVIEW_LABEL_CLASS}>Preview</span>
      </button>
      <button type="button" className={PUBLISH_BUTTON_CLASS}>
        <span className={PUBLISH_LABEL_CLASS}>Publish</span>
      </button>

      <section className={EDITOR_SHELL_CLASS} aria-label="Article editor">
        <div className={TOOLBAR_CLASS}>
          <select className={TOOLBAR_SELECT_CLASS} defaultValue="paragraph" aria-label="Text style">
            <option value="paragraph">Paragraph</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
          </select>
          <select className={TOOLBAR_SELECT_CLASS} defaultValue="arial" aria-label="Font">
            <option value="arial">Arial</option>
            <option value="outfit">Outfit</option>
          </select>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Bold">
            <BoldIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Italic">
            <ItalicIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Underline">
            <UnderlineIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Strikethrough">
            <StrikeIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Text color">
            <span className={COLOR_SWATCH_CLASS} />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Bulleted list">
            <ListIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Numbered list">
            <NumberListIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Align left">
            <AlignLeftIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Insert link">
            <LinkIcon />
          </button>
          <button type="button" className={TOOL_ICON_BUTTON_CLASS} aria-label="Insert image">
            <ImageIcon />
          </button>
          <select className={TOOLBAR_SELECT_CLASS} defaultValue="button" aria-label="Insert button">
            <option value="button">Button</option>
          </select>
          <select className={TOOLBAR_SELECT_CLASS} defaultValue="more" aria-label="More options">
            <option value="more">More</option>
          </select>
        </div>

        <input
          type="text"
          className={TITLE_INPUT_CLASS}
          placeholder="Title of your article..."
          aria-label="Article title"
        />
        <input
          type="text"
          className={SUBTITLE_INPUT_CLASS}
          placeholder="Add a subtitle (optional)"
          aria-label="Article subtitle"
        />
        <div className={DIVIDER_CLASS} aria-hidden />
        <textarea
          className={BODY_TEXTAREA_CLASS}
          placeholder="Start writing your article...."
          aria-label="Article body"
        />
      </section>
    </div>
  );
}
