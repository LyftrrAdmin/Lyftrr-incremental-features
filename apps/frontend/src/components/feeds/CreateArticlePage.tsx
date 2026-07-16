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
  'relative box-border flex h-[67px] w-[1361px] items-center gap-3 overflow-hidden rounded-tl-[25px] rounded-tr-[25px] border-b border-solid border-[#474747] bg-[#181D24] px-4 py-[18px] opacity-100';

const PARAGRAPH_SELECT_WRAP_CLASS =
  'relative box-border h-[32px] w-[117px] shrink-0 opacity-100';

const PARAGRAPH_SELECT_CLASS =
  'box-border h-full w-full appearance-none rounded-[10px] border-0 bg-[#2B3440] pl-[8px] pr-[28px] pt-[1px] text-left text-[14px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 outline-none [font-family:var(--font-outfit)]';

const PARAGRAPH_ARROW_CLASS =
  'pointer-events-none absolute left-[91px] top-[8.5px] h-4 w-4 text-white opacity-100';

const FONT_SELECT_WRAP_CLASS =
  'absolute left-[161px] top-[18px] box-border h-[32px] w-[89px] opacity-100';

const FONT_SELECT_CLASS =
  'box-border h-full w-full appearance-none rounded-[10px] border-0 bg-[#2B3440] pl-[8px] pr-[24px] text-left text-[14px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 outline-none [font-family:var(--font-outfit)]';

const FONT_ARROW_CLASS =
  'pointer-events-none absolute left-[59px] top-[8.5px] h-4 w-4 text-white opacity-100';

const MORE_SELECT_WRAP_CLASS =
  'absolute left-[1267px] top-[18px] box-border h-[32px] w-[77px] opacity-100';

const MORE_SELECT_CLASS =
  'box-border h-full w-full appearance-none rounded-[10px] border-0 bg-[#2B3440] pl-[8px] pr-[24px] text-left text-[14px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 outline-none [font-family:var(--font-outfit)]';

const MORE_ARROW_CLASS =
  'pointer-events-none absolute left-[53px] top-[8.5px] h-4 w-4 text-white opacity-100';

const BUTTON_SELECT_WRAP_CLASS =
  'absolute left-[1153px] top-[18px] box-border h-[32px] w-[98px] opacity-100';

const BUTTON_SELECT_CLASS =
  'box-border h-full w-full cursor-pointer appearance-none rounded-[10px] border-0 bg-[#2B3440] text-transparent opacity-100 outline-none';

const BUTTON_LABEL_CLASS =
  'pointer-events-none absolute left-[13px] top-[4px] box-border flex h-[24px] w-[41px] items-center justify-center text-center text-[14px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const BUTTON_ARROW_CLASS =
  'pointer-events-none absolute left-[67px] top-[8.5px] h-4 w-4 text-white opacity-100';

const TEXT_STYLE_GROUP_CLASS =
  'absolute left-[266px] top-[19px] box-border flex h-[25px] w-[196px] items-center gap-[14px] opacity-100';

const TEXT_STYLE_BUTTON_CLASS =
  'box-border flex h-[24.6px] w-[24.6px] shrink-0 scale-110 items-center justify-center text-[14px] font-normal leading-none tracking-[0px] text-[#C8C8C8] transition-colors hover:text-white opacity-100 [font-family:var(--font-outfit)]';

const TEXT_STYLE_COLOR_BUTTON_CLASS =
  'box-border flex h-[25px] shrink-0 items-center gap-1 opacity-100';

const TEXT_STYLE_COLOR_SWATCH_CLASS =
  'box-border h-[14px] w-[14px] shrink-0 rounded-[3px] bg-[#16E0E8] opacity-100';

const TEXT_STYLE_COLOR_ARROW_CLASS =
  'box-border h-3 w-3 shrink-0 text-[#C8C8C8] opacity-100';

const TEXT_STYLE_DIVIDER_CLASS =
  'box-border h-[24.6px] w-[10.54px] shrink-0 border-r-[0.88px] border-solid border-[#E1E1E2] pr-[10.54px] opacity-100';

const PARAGRAPH_TOOLS_GROUP_CLASS =
  'absolute left-[500px] top-[21.5px] box-border flex h-[24.3px] w-[494.75px] items-center gap-[27.78px] opacity-100';

const PARAGRAPH_TOOL_BUTTON_CLASS =
  'box-border flex h-[24px] shrink-0 items-center justify-center text-[#C8C8C8] transition-colors hover:text-white opacity-100';

const PARAGRAPH_TOOL_DROPDOWN_CLASS =
  'box-border flex h-[24px] shrink-0 items-center gap-[3px] text-[#C8C8C8] transition-colors hover:text-white opacity-100';

const TOOLBAR_DIVIDER_CLASS =
  'absolute left-[1028px] top-[21px] box-border h-[25.26px] w-[10.83px] border-r-[0.88px] border-solid border-[#E1E1E2] pr-[10.83px] opacity-100';

const TOOLBAR_DIVIDER_LEFT_CLASS =
  'absolute left-[207px] top-[21px] box-border h-[24.6px] w-[10.54px] border-r-[0.88px] border-solid border-[#E1E1E2] pr-[10.54px] opacity-100';

const ATTACHMENT_GROUP_CLASS =
  'absolute left-[1075px] top-[21px] box-border flex h-[25.26px] w-[61.35px] items-center gap-[10.83px] opacity-100';

const ATTACHMENT_BUTTON_CLASS =
  'relative box-border flex h-[25px] w-[25px] shrink-0 items-center justify-center text-[#C8C8C8] transition-colors hover:text-white opacity-100';

const LINK_ICON_CLASS =
  'absolute left-[2.07px] top-[6.35px] h-[12.63px] w-[21.05px] text-[#9B9B9B] opacity-100';

const TITLE_INPUT_CLASS =
  'ml-[41px] mt-[26px] box-border flex h-[74px] w-[646px] items-center bg-transparent text-[50px] font-normal leading-[60px] tracking-[0px] text-[#8F8F8F] outline-none opacity-100 placeholder:text-[#8F8F8F] [font-family:var(--font-outfit)]';

const SUBTITLE_INPUT_CLASS =
  'ml-[41px] box-border flex h-[42px] w-[646px] items-center bg-transparent text-[20px] font-normal leading-[60px] tracking-[0px] text-[#8F8F8F] outline-none opacity-100 placeholder:text-[#8F8F8F] [font-family:var(--font-outfit)]';

const DIVIDER_CLASS =
  'mx-10 mt-8 box-border h-0 border-t-[0.5px] border-solid border-[#454545] opacity-100';

const BODY_TEXTAREA_CLASS =
  'mt-8 box-border min-h-[360px] w-full resize-none overflow-hidden bg-transparent px-10 pb-10 text-[16px] font-normal leading-[28px] tracking-[0] text-[#DDDDDD] outline-none placeholder:text-[#8F8F8F] opacity-100 [font-family:var(--font-outfit)]';

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M4 6.5 8 10.5 12 6.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MiniChevronDownIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden>
      <path
        d="M3 4.5 6 7.5 9 4.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
      <path d="M3 3.2v9.6M3 3.2 1.7 4.5M3 3.2 4.3 4.5M3 12.8 1.7 11.5M3 12.8 4.3 11.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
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
      <path d="M4.2 3.2h5.2c1.7 0 2.8 1 2.8 2.6 0 1.2-.6 2.1-1.6 2.5L13 12.8H11l-2.2-4H6.2v4H4.2V3.2Zm2 1.5v3h2.2c.9 0 1.4-.5 1.4-1.5s-.5-1.5-1.4-1.5H6.2Z" fill="currentColor" />
      <path d="M2.2 13.2 13.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 22 13" className={LINK_ICON_CLASS} fill="none" aria-hidden>
      <path
        d="M8.2 8.2a3.6 3.6 0 0 0 5.1-.1l2-2a3.6 3.6 0 1 0-5.1-5.1L9.2 2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M13.8 4.8a3.6 3.6 0 0 0-5.1.1l-2 2a3.6 3.6 0 1 0 5.1 5.1L12.8 11"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" aria-hidden>
      <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="9.2" r="1.5" fill="currentColor" />
      <path
        d="M3.8 16.8 8.2 12.6l3.2 2.8 3.4-3.6 5.2 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
          <div className={PARAGRAPH_SELECT_WRAP_CLASS}>
            <select className={PARAGRAPH_SELECT_CLASS} defaultValue="paragraph" aria-label="Text style">
              <option value="paragraph">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
            </select>
            <span className={PARAGRAPH_ARROW_CLASS} aria-hidden>
              <ChevronDownIcon />
            </span>
          </div>
          <span className={TOOLBAR_DIVIDER_LEFT_CLASS} aria-hidden />
          <div className={FONT_SELECT_WRAP_CLASS}>
            <select className={FONT_SELECT_CLASS} defaultValue="arial" aria-label="Font">
              <option value="arial">Arial</option>
              <option value="outfit">Outfit</option>
            </select>
            <span className={FONT_ARROW_CLASS} aria-hidden>
              <ChevronDownIcon />
            </span>
          </div>
          <div className={TEXT_STYLE_GROUP_CLASS} aria-label="Text style">
            <button type="button" className={`${TEXT_STYLE_BUTTON_CLASS} font-bold`} aria-label="Bold">
              B
            </button>
            <button type="button" className={`${TEXT_STYLE_BUTTON_CLASS} italic`} aria-label="Italic">
              I
            </button>
            <button type="button" className={`${TEXT_STYLE_BUTTON_CLASS} underline`} aria-label="Underline">
              U
            </button>
            <button type="button" className={`${TEXT_STYLE_BUTTON_CLASS} line-through`} aria-label="Strikethrough">
              S
            </button>
            <button type="button" className={TEXT_STYLE_COLOR_BUTTON_CLASS} aria-label="Text color">
              <span className={TEXT_STYLE_COLOR_SWATCH_CLASS} />
              <span className={TEXT_STYLE_COLOR_ARROW_CLASS} aria-hidden>
                <MiniChevronDownIcon />
              </span>
            </button>
            <span className={TEXT_STYLE_DIVIDER_CLASS} aria-hidden />
          </div>
          <div className={PARAGRAPH_TOOLS_GROUP_CLASS} aria-label="Paragraph tools">
            <button type="button" className={PARAGRAPH_TOOL_DROPDOWN_CLASS} aria-label="Bulleted list">
              <ListIcon />
              <TinyCaretIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_DROPDOWN_CLASS} aria-label="Numbered list">
              <NumberListIcon />
              <TinyCaretIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_DROPDOWN_CLASS} aria-label="Checklist">
              <ChecklistIcon />
              <TinyCaretIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Align left">
              <AlignLeftIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Align center">
              <AlignCenterIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Align right">
              <AlignRightIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Justify">
              <AlignJustifyIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Line spacing">
              <LineSpacingIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Decrease indent">
              <DecreaseIndentIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Increase indent">
              <IncreaseIndentIcon />
            </button>
            <button type="button" className={PARAGRAPH_TOOL_BUTTON_CLASS} aria-label="Clear formatting">
              <ClearFormatIcon />
            </button>
          </div>
          <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />
          <div className={ATTACHMENT_GROUP_CLASS} aria-label="Attachments">
            <button type="button" className={ATTACHMENT_BUTTON_CLASS} aria-label="Insert link">
              <LinkIcon />
            </button>
            <button type="button" className={ATTACHMENT_BUTTON_CLASS} aria-label="Insert image">
              <ImageIcon />
            </button>
          </div>
          <div className={BUTTON_SELECT_WRAP_CLASS}>
            <select className={BUTTON_SELECT_CLASS} defaultValue="button" aria-label="Insert button">
              <option value="button">Button</option>
            </select>
            <span className={BUTTON_LABEL_CLASS} aria-hidden>
              Button
            </span>
            <span className={BUTTON_ARROW_CLASS} aria-hidden>
              <ChevronDownIcon />
            </span>
          </div>
          <div className={MORE_SELECT_WRAP_CLASS}>
            <select className={MORE_SELECT_CLASS} defaultValue="more" aria-label="More options">
              <option value="more">More</option>
            </select>
            <span className={MORE_ARROW_CLASS} aria-hidden>
              <ChevronDownIcon />
            </span>
          </div>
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
