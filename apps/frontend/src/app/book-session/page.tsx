'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { Avatar } from '@/components/ui/Avatar';

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: '/dashboardrise' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/dashboardsubscriptionuser#feeds' },
] as const;

const NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[3px] after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_CONNECT_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[4px] after:top-[53px] after:h-[7px] after:w-[70px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:left-0 after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_BAR_CLASS =
  'absolute left-[471px] top-[26px] box-border hidden h-[28px] w-[575px] items-center gap-[80px] opacity-100 md:flex';

const NAV_RISE_ACTIVE_UNDERLINE_CLASS =
  'pointer-events-none absolute left-[500.37px] top-[79px] z-10 h-[7px] w-[61.63426971435547px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]';

const HEADER_LYFTRR_LOGO_CLASS =
  'box-border h-[26.547916412353516px] w-[26.5500545501709px] shrink-0 object-contain opacity-100';

const HEADER_LYFTRR_LINK_CLASS = 'relative block h-[26.547916412353516px] w-[150px] shrink-0';

const HEADER_LYFTRR_TEXT_CLASS =
  'absolute left-[37.58px] top-[4.73px] box-border flex h-[20.199966430664062px] w-[112.4154052734375px] shrink-0 items-center opacity-100 font-display text-[20px] font-extrabold leading-[20.199966430664062px] tracking-[0.08em] text-[#FFFFFF]';

const HEADER_ACCOUNT_NAME_CLASS =
  'flex h-[20px] w-[68px] shrink-0 items-center truncate text-[14px] font-medium leading-[20px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const HEADER_ACCOUNT_AVATAR_CLASS =
  '!box-border !h-[29px] !w-[29px] shrink-0 !rounded-full !object-cover opacity-100';

const HEADER_ACCOUNT_CHEVRON_CLASS = 'relative h-[16px] w-[16px] shrink-0 opacity-100';

const HEADER_ACCOUNT_CHEVRON_ICON_CLASS = 'absolute left-[4px] top-[6px] h-[4px] w-[8px] opacity-100';

const HEADER_ACTIONS_CLASS = 'absolute left-[1245px] top-[20px] flex items-center';

const HEADER_NOTIFICATION_BUTTON_CLASS =
  'box-border flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-elevated text-text-primary opacity-100 transition-colors hover:bg-surface';

const HEADER_NOTIFICATION_BELL_CLASS = 'h-[15px] w-[15px] opacity-100';

const HEADER_ACCOUNT_BUTTON_CLASS =
  'absolute left-[1297px] top-[20px] box-border flex h-[36px] w-[143px] shrink-0 items-center gap-1.5 rounded-[9999px] py-[10px] pl-[10px] pr-[24px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] transition-opacity hover:opacity-90';

const BOOK_SESSION_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_PAGE_BREADCRUMB_CLASS =
  'absolute left-[897px] top-[137px] z-10 box-border flex h-[20px] w-[503px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_SELECT_OFFERING_CARD_CLASS =
  'absolute left-[42px] top-[216px] z-10 box-border h-[806px] w-[584px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const BOOK_SESSION_SELECT_OFFERING_INNER_CLASS =
  'box-border h-full w-full overflow-x-hidden overflow-y-auto pb-6 pl-[34px] pr-6 pt-[140px]';

const BOOK_SESSION_SELECT_OFFERING_TITLE_CLASS =
  'absolute left-[77.41px] top-[249px] z-[11] box-border flex h-[34px] w-[442.8763732910156px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_SELECT_OFFERING_SUBTITLE_CLASS =
  'absolute left-[76.4px] top-[285px] z-[11] box-border flex h-[34px] w-[447.9205322265625px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_OFFERING_CARD_BASE_CLASS =
  'box-border h-[127px] w-[516px] shrink-0 cursor-pointer text-left opacity-100 transition-[box-shadow]';

const BOOK_SESSION_OFFERING_CARD_SELECTED_CLASS =
  'rounded-[20px] p-[1px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] shadow-[0px_0px_15px_0px_#CECECE40]';

const BOOK_SESSION_OFFERING_CARD_UNSELECTED_CLASS =
  'rounded-[20px] bg-[#181D25] opacity-100';

const BOOK_SESSION_OFFERING_CARD_INNER_CLASS =
  'relative box-border flex h-full w-full flex-col bg-[#181D25] pb-3 pl-[22px] pr-4 pt-[18px]';

const BOOK_SESSION_OFFERING_CARD_INNER_SELECTED_CLASS = 'rounded-[19px]';

const BOOK_SESSION_OFFERING_CARD_INNER_UNSELECTED_CLASS = 'rounded-[20px]';

const BOOK_SESSION_OFFERING_TITLE_CLASS =
  'box-border flex h-[25px] w-[269px] shrink-0 items-center text-[20px] font-medium leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_OFFERING_RATING_CLASS =
  'absolute left-[422px] top-[18px] box-border flex h-[28px] w-[71px] items-center justify-center gap-1 rounded-[6px] bg-[#1D232B] opacity-100';

const BOOK_SESSION_SKILL_BUILDING_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[105px] shrink-0 rounded-[6px] bg-[#1B3843] opacity-100';

const BOOK_SESSION_SKILL_BUILDING_TAG_TEXT_CLASS =
  'absolute left-[7px] top-[2px] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#2BCCC9] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_STRATEGY_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[75px] shrink-0 rounded-[6px] bg-[#261D48] opacity-100';

const BOOK_SESSION_STRATEGY_TAG_TEXT_CLASS =
  'absolute left-[5px] top-[2px] box-border flex h-[21px] w-[65.71428680419922px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#E5BEFB] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_REVIEW_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[75px] shrink-0 rounded-[6px] bg-[#3D2F1C] opacity-100';

const BOOK_SESSION_REVIEW_TAG_TEXT_CLASS =
  'absolute left-[5px] top-[2px] box-border flex h-[21px] w-[65.71428680419922px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#FFD063] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_INTERVIEW_PREP_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[105px] shrink-0 rounded-[6px] bg-[#153149] opacity-100';

const BOOK_SESSION_INTERVIEW_PREP_TAG_TEXT_CLASS =
  'absolute left-[7px] top-[2px] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#5BACDE] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_OFFERING_CLOCK_ICON_CLASS =
  'box-border h-[13px] w-[13px] shrink-0 object-contain opacity-100';

const BOOK_SESSION_OFFERING_PRICE_CLASS =
  'absolute left-[418px] top-[85px] z-[1] box-border flex h-[21px] w-[76px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_PICK_DATE_TIME_CARD_CLASS =
  'absolute left-[680px] top-[216px] z-10 box-border h-[1004px] w-[720px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const BOOK_SESSION_PICK_DATE_TIME_TITLE_CLASS =
  'box-border flex h-[34px] w-full items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_PICK_DATE_TIME_SUBTITLE_CLASS =
  'mt-1 box-border flex h-[34px] w-full items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_CALENDAR_CARD_CLASS =
  'absolute left-[720px] top-[350px] z-[11] box-border h-[345px] w-[646px] rounded-[20px] border-[0.67px] border-solid border-[#FFFFFF1A] bg-[#181D25] p-[0.67px] opacity-100 shadow-[0px_8px_10px_-6px_#0000001A,0px_20px_25px_-5px_#0000001A]';

const BOOK_SESSION_CALENDAR_SPACER_CLASS = 'mt-6 box-border h-[345px] w-full max-w-[646px] shrink-0';

const BOOK_SESSION_CALENDAR_INNER_CLASS =
  'box-border flex h-full w-full flex-col overflow-hidden rounded-[19.33px] bg-[#181D25] p-5';

const BOOK_SESSION_TIME_SLOTS_TITLE_CLASS =
  'mt-6 box-border flex h-[34px] w-full max-w-[442.8763732910156px] items-center text-[20px] leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_TIME_SLOTS_TITLE_REGULAR_CLASS = 'font-normal';

const BOOK_SESSION_TIME_SLOTS_TITLE_DATE_CLASS = 'font-medium';

const BOOK_SESSION_TIME_SLOTS_CARD_CLASS =
  'mt-3 box-border min-h-[127px] w-full max-w-[645px] rounded-[20px] bg-[#181D25] px-6 py-5 opacity-100';

const BOOK_SESSION_TIME_SLOTS_INNER_CLASS = 'flex flex-wrap items-center gap-3';

const BOOK_SESSION_TIME_SLOT_BUTTON_CLASS =
  'box-border flex h-[32px] w-[94px] items-center justify-center rounded-[7.68px] bg-[#1D232B] transition-colors opacity-100';

const BOOK_SESSION_TIME_SLOT_BUTTON_SELECTED_CLASS =
  'border-[0.5px] border-solid border-[#0B9BC1] bg-[#0B3D4A40]';

const BOOK_SESSION_TIME_SLOT_BUTTON_UNSELECTED_CLASS = 'border-0 hover:opacity-90';

const BOOK_SESSION_TIME_SLOT_TEXT_CLASS =
  'box-border flex h-[26px] w-[71px] items-center justify-center text-center text-[14px] font-normal leading-[25.6px] tracking-normal opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const BOOK_SESSION_PICK_DATE_TIME_INNER_CLASS =
  'box-border flex h-full w-full flex-col overflow-x-hidden overflow-y-auto p-8';

const BOOK_SESSION_PROCEED_TO_PAYMENT_CLASS =
  'group inline-flex h-[44px] w-[210px] items-center justify-center gap-[8px] rounded-[10px] bg-[#064655] pt-[12px] pr-[19.68px] pb-[12px] pl-[19.69px] opacity-100 transition-colors duration-200 hover:bg-[#FFFFFF] box-border';

const BOOK_SESSION_PROCEED_TO_PAYMENT_TEXT_CLASS =
  'box-border flex h-[24px] w-[144px] shrink-0 items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-[#FFFFFF] opacity-100 transition-colors duration-200 [font-family:var(--font-outfit)]';

const BOOK_SESSION_PROCEED_TO_PAYMENT_TEXT_HOVER_CLASS =
  'group-hover:text-[#1D1D1D]';

const BOOK_SESSION_PICK_DATE_TIME_PRICE_LABEL_CLASS =
  'box-border flex h-[19px] w-full items-center text-[14px] font-normal leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_PICK_DATE_TIME_DIVIDER_CLASS =
  'mt-6 box-border h-0 w-full border-t-[0.5px] border-solid border-[#494949] opacity-100';

const BOOK_SESSION_EXPECTATIONS_SECTION_CLASS = 'relative mt-6 box-border w-full';

const BOOK_SESSION_EXPECTATIONS_LABEL_CLASS =
  'box-border flex h-[13px] min-w-[124px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const BOOK_SESSION_EXPECTATIONS_TEXTAREA_CLASS =
  'mt-[21px] box-border h-[137px] w-full max-w-[651px] resize-none rounded-[12px] bg-[#354749] px-4 py-3 text-[16px] font-normal leading-[100%] tracking-normal text-[#93A9A2] opacity-100 outline-none transition-colors placeholder:text-[#93A9A2] placeholder:opacity-60 focus:outline-none [font-family:var(--font-outfit)]';

const BOOK_SESSION_PICK_DATE_TIME_PRICE_AMOUNT_CLASS =
  'mt-1 box-border flex h-[29px] items-center text-[24px] font-normal leading-[20px] tracking-normal text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const OFFERINGS = [
  { title: 'SQLs for PMs Bootcamp', tag: 'Skill Building', price: 1500 },
  { title: 'Career Strategy Session', tag: 'Strategy', price: 1500 },
  { title: 'Resume + Portfolio Review', tag: 'Review', price: 1500 },
  { title: 'Mock PM Interview', tag: 'Interview Prep', price: 1500 },
] as const;

const TIME_SLOTS = ['10:00 AM', '2:00 PM', '4:00 PM', '6:00 PM'] as const;

const CALENDAR_MONTH_LABEL = 'Feb 2026';
const CALENDAR_YEAR = 2026;
const CALENDAR_MONTH = 1; // February (0-indexed)
const CALENDAR_DAYS_IN_MONTH = 28;

const WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

type CalendarCell = {
  day: number;
  month: 'prev' | 'current' | 'next';
};

function buildCalendarCells(year: number, month: number, daysInMonth: number): CalendarCell[] {
  const firstWeekdayMondayStart = (new Date(year, month, 1).getDay() + 6) % 7;
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: CalendarCell[] = [];

  for (let index = firstWeekdayMondayStart; index > 0; index -= 1) {
    cells.push({ day: prevMonthDays - index + 1, month: 'prev' });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ day, month: 'current' });
  }

  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ day: nextDay, month: 'next' });
    nextDay += 1;
  }

  return cells;
}

function isWeekend(year: number, month: number, day: number) {
  const weekday = new Date(year, month, day).getDay();
  return weekday === 0 || weekday === 6;
}

function formatSelectedDateLabel(day: number) {
  return `February ${day}th`;
}

const BOOK_SESSION_CALENDAR_NAV_BUTTON_CLASS =
  'relative box-border h-[20px] w-[20px] shrink-0 opacity-100 transition-opacity hover:opacity-80';

const BOOK_SESSION_CALENDAR_NAV_CHEVRON_CLASS =
  'absolute left-[7.5px] top-[5px] box-border h-[10px] w-[5px]';

function CalendarNavChevron({ direction }: { direction: 'left' | 'right' | 'double-right' }) {
  if (direction === 'double-right') {
    return (
      <span className={`${BOOK_SESSION_CALENDAR_NAV_CHEVRON_CLASS} flex w-[12px] gap-[2px]`} aria-hidden>
        <svg width="5" height="10" viewBox="0 0 5 10" fill="none" className="shrink-0">
          <path
            d="M1 1L4 5L1 9"
            stroke="#99A1AF"
            strokeWidth="1.67"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg width="5" height="10" viewBox="0 0 5 10" fill="none" className="shrink-0">
          <path
            d="M1 1L4 5L1 9"
            stroke="#99A1AF"
            strokeWidth="1.67"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <svg
      width="5"
      height="10"
      viewBox="0 0 5 10"
      fill="none"
      className={BOOK_SESSION_CALENDAR_NAV_CHEVRON_CLASS}
      aria-hidden
    >
      <path
        d={direction === 'left' ? 'M4 1L1 5L4 9' : 'M1 1L4 5L1 9'}
        stroke="#99A1AF"
        strokeWidth="1.67"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const BOOK_SESSION_CALENDAR_MONTH_HEADING_CLASS =
  'text-center text-[18px] font-semibold leading-[20px] text-white [font-family:var(--font-outfit)]';

const BOOK_SESSION_CALENDAR_WEEKDAY_CLASS =
  'flex h-8 items-center justify-center text-[11px] font-medium uppercase tracking-wide text-[#8E8E8E] [font-family:var(--font-outfit)]';

const BOOK_SESSION_CALENDAR_DAY_BASE_CLASS =
  'flex h-9 w-9 items-center justify-center rounded-full text-[14px] font-medium transition-colors [font-family:var(--font-outfit)]';

const BOOK_SESSION_CALENDAR_DAY_MUTED_CLASS = 'cursor-default text-[#4F4F4F]';

const BOOK_SESSION_CALENDAR_DAY_WEEKDAY_CLASS = 'text-white hover:bg-[#1A232C]';

const BOOK_SESSION_CALENDAR_DAY_WEEKEND_CLASS = 'text-[#2BCCC9] hover:bg-[#1A232C]';

const BOOK_SESSION_CALENDAR_DAY_SELECTED_CLASS =
  'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] text-white';

function navIsActive(pathname: string, href: string) {
  if (href.startsWith('/dashboardsubscriptionuser#') || href.startsWith('/dashboardfreeuser#')) return false;
  if (href === '/dashboardsubscriptionuser') {
    return pathname === '/dashboardsubscriptionuser' || pathname === '/dashboardfreeuser';
  }
  if (href === '/dashboardrise') return pathname.startsWith('/dashboardrise') || pathname.startsWith('/roi');
  if (href === '/connect-lifter') {
    return (
      pathname.startsWith('/connect') ||
      pathname.startsWith('/lifter') ||
      pathname.startsWith('/lifter-details') ||
      pathname.startsWith('/book-session')
    );
  }
  return pathname.startsWith(href);
}

function LyftrrLogo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/lyftrr-logo.png"
      alt=""
      className={HEADER_LYFTRR_LOGO_CLASS}
      aria-hidden
    />
  );
}

function OfferingCard({
  offering,
  selected,
  onSelect,
}: {
  offering: (typeof OFFERINGS)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={[
        BOOK_SESSION_OFFERING_CARD_BASE_CLASS,
        selected ? BOOK_SESSION_OFFERING_CARD_SELECTED_CLASS : BOOK_SESSION_OFFERING_CARD_UNSELECTED_CLASS,
      ].join(' ')}
    >
      <div
        className={[
          BOOK_SESSION_OFFERING_CARD_INNER_CLASS,
          selected ? BOOK_SESSION_OFFERING_CARD_INNER_SELECTED_CLASS : BOOK_SESSION_OFFERING_CARD_INNER_UNSELECTED_CLASS,
        ].join(' ')}
      >
        <h3 className={BOOK_SESSION_OFFERING_TITLE_CLASS}>{offering.title}</h3>
        <div className={BOOK_SESSION_OFFERING_RATING_CLASS}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] shrink-0 object-contain" aria-hidden />
          <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-normal leading-[20px] text-transparent [font-family:var(--font-outfit)]">
            4.8
          </span>
        </div>

      {offering.tag === 'Skill Building' ? (
        <span className={BOOK_SESSION_SKILL_BUILDING_TAG_BG_CLASS}>
          <span className={BOOK_SESSION_SKILL_BUILDING_TAG_TEXT_CLASS}>Skill Building</span>
        </span>
      ) : offering.tag === 'Strategy' ? (
        <span className={BOOK_SESSION_STRATEGY_TAG_BG_CLASS}>
          <span className={BOOK_SESSION_STRATEGY_TAG_TEXT_CLASS}>Strategy</span>
        </span>
      ) : offering.tag === 'Review' ? (
        <span className={BOOK_SESSION_REVIEW_TAG_BG_CLASS}>
          <span className={BOOK_SESSION_REVIEW_TAG_TEXT_CLASS}>Review</span>
        </span>
      ) : (
        <span className={BOOK_SESSION_INTERVIEW_PREP_TAG_BG_CLASS}>
          <span className={BOOK_SESSION_INTERVIEW_PREP_TAG_TEXT_CLASS}>Interview Prep</span>
        </span>
      )}

      <div className="relative mt-[15px] flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/clock-icon.png" alt="" className={BOOK_SESSION_OFFERING_CLOCK_ICON_CLASS} aria-hidden />
            <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">
              60 mins
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/video-camera-icon.png" alt="" className="h-[16px] w-[16px] shrink-0 object-contain" aria-hidden />
            <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">
              Video Meet
            </span>
          </div>
        </div>
        <p className={BOOK_SESSION_OFFERING_PRICE_CLASS}>Rs. {offering.price}</p>
      </div>
    </button>
  );
}

function CalendarGrid({
  selectedDay,
  onSelectDay,
}: {
  selectedDay: number;
  onSelectDay: (day: number) => void;
}) {
  const cells = useMemo(
    () => buildCalendarCells(CALENDAR_YEAR, CALENDAR_MONTH, CALENDAR_DAYS_IN_MONTH),
    [],
  );

  return (
    <div className={BOOK_SESSION_CALENDAR_INNER_CLASS}>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" className={BOOK_SESSION_CALENDAR_NAV_BUTTON_CLASS} aria-label="Previous month">
            <CalendarNavChevron direction="left" />
          </button>
          <button type="button" className={BOOK_SESSION_CALENDAR_NAV_BUTTON_CLASS} aria-label="Previous">
            <CalendarNavChevron direction="right" />
          </button>
        </div>
        <p className={BOOK_SESSION_CALENDAR_MONTH_HEADING_CLASS}>{CALENDAR_MONTH_LABEL}</p>
        <div className="flex items-center gap-1">
          <button type="button" className={BOOK_SESSION_CALENDAR_NAV_BUTTON_CLASS} aria-label="Next month">
            <CalendarNavChevron direction="right" />
          </button>
          <button type="button" className={BOOK_SESSION_CALENDAR_NAV_BUTTON_CLASS} aria-label="Next year">
            <CalendarNavChevron direction="double-right" />
          </button>
        </div>
      </div>

      <div className="mb-2 grid grid-cols-7 place-items-center gap-y-1">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className={BOOK_SESSION_CALENDAR_WEEKDAY_CLASS}>
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 place-items-center gap-y-1">
        {cells.map((cell, index) => {
          if (cell.month !== 'current') {
            return (
              <div
                key={`${cell.month}-${cell.day}-${index}`}
                className={`${BOOK_SESSION_CALENDAR_DAY_BASE_CLASS} ${BOOK_SESSION_CALENDAR_DAY_MUTED_CLASS}`}
                aria-hidden
              >
                {cell.day}
              </div>
            );
          }

          const selected = selectedDay === cell.day;
          const weekend = isWeekend(CALENDAR_YEAR, CALENDAR_MONTH, cell.day);

          return (
            <button
              key={`${cell.month}-${cell.day}`}
              type="button"
              onClick={() => onSelectDay(cell.day)}
              className={[
                BOOK_SESSION_CALENDAR_DAY_BASE_CLASS,
                selected
                  ? BOOK_SESSION_CALENDAR_DAY_SELECTED_CLASS
                  : weekend
                    ? BOOK_SESSION_CALENDAR_DAY_WEEKEND_CLASS
                    : BOOK_SESSION_CALENDAR_DAY_WEEKDAY_CLASS,
              ].join(' ')}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function BookSessionPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'k. manjunath';

  const [selectedOfferingIndex, setSelectedOfferingIndex] = useState(0);
  const [selectedDay, setSelectedDay] = useState(12);
  const [selectedTime, setSelectedTime] = useState<(typeof TIME_SLOTS)[number]>('2:00 PM');
  const [expectations, setExpectations] = useState(
    'Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession.',
  );

  const selectedOffering = OFFERINGS[selectedOfferingIndex];
  const selectedDateLabel = formatSelectedDateLabel(selectedDay);

  return (
    <div className="relative mx-auto min-h-[1240px] w-full max-w-[1502px] overflow-x-clip pb-16">
      <header className="sticky top-0 z-40 -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
        <div className="relative flex h-full w-full items-center justify-between px-6 lg:px-10">
          {navIsActive(pathname, '/dashboardrise') && (
            <span className={NAV_RISE_ACTIVE_UNDERLINE_CLASS} aria-hidden />
          )}
          <Link href="/dashboardsubscriptionuser" className={HEADER_LYFTRR_LINK_CLASS}>
            <LyftrrLogo />
            <span className={HEADER_LYFTRR_TEXT_CLASS}>LYFTRR</span>
          </Link>

          <nav className={NAV_BAR_CLASS} aria-label="Main">
            {NAV_LINKS.map((link) => {
              const active = navIsActive(pathname, link.href);
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  className={[
                    'relative flex h-[28px] items-center text-sm font-medium transition-colors',
                    active
                      ? [
                          'font-semibold bg-gradient-to-r from-[#0B9BC1] to-[#16F3A2] bg-clip-text text-transparent',
                          link.label === 'Dashboard'
                            ? NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS
                            : link.label === 'Connect'
                              ? NAV_CONNECT_ACTIVE_UNDERLINE_CLASS
                              : link.label === 'Rise'
                                ? ''
                                : NAV_ACTIVE_UNDERLINE_CLASS,
                        ].join(' ')
                      : 'text-text-secondary hover:text-text-primary',
                  ].join(' ')}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className={HEADER_ACTIONS_CLASS}>
            <button
              type="button"
              aria-label="Notifications"
              className={HEADER_NOTIFICATION_BUTTON_CLASS}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={HEADER_NOTIFICATION_BELL_CLASS}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .53-.21 1.04-.59 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
            </button>
          </div>

          <button type="button" aria-label="Account menu" className={HEADER_ACCOUNT_BUTTON_CLASS}>
            <Avatar name={displayName} src={user?.imageUrl} size="sm" className={HEADER_ACCOUNT_AVATAR_CLASS} />
            <span className={HEADER_ACCOUNT_NAME_CLASS}>{displayName}</span>
            <span className={HEADER_ACCOUNT_CHEVRON_CLASS} aria-hidden>
              <svg viewBox="0 0 8 4" fill="none" className={HEADER_ACCOUNT_CHEVRON_ICON_CLASS}>
                <path
                  d="M1 1L4 3L7 1"
                  stroke="#FFFFFF"
                  strokeWidth={1.33}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        </div>
      </header>

      <h1 className={BOOK_SESSION_PAGE_TITLE_CLASS}>Book a Session</h1>
      <nav aria-label="Breadcrumb" className={`${BOOK_SESSION_PAGE_BREADCRUMB_CLASS} flex-wrap`}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/connect-lifter" className="hover:opacity-80">
          Connect
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/lifter-details" className="hover:opacity-80">
          Lifters Detail
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <span>Book Session</span>
      </nav>

      <h2 className={BOOK_SESSION_SELECT_OFFERING_TITLE_CLASS}>Select Offering</h2>
      <p className={BOOK_SESSION_SELECT_OFFERING_SUBTITLE_CLASS}>
        Select the session that best suits your needs
      </p>

      <section className={BOOK_SESSION_SELECT_OFFERING_CARD_CLASS}>
        <div className={BOOK_SESSION_SELECT_OFFERING_INNER_CLASS}>
        <div className="flex flex-col gap-[30px]">
          {OFFERINGS.map((offering, index) => (
            <OfferingCard
              key={offering.title}
              offering={offering}
              selected={selectedOfferingIndex === index}
              onSelect={() => setSelectedOfferingIndex(index)}
            />
          ))}
        </div>
        </div>
      </section>

      <section className={BOOK_SESSION_PICK_DATE_TIME_CARD_CLASS}>
        <div className={BOOK_SESSION_PICK_DATE_TIME_INNER_CLASS}>
          <h2 className={BOOK_SESSION_PICK_DATE_TIME_TITLE_CLASS}>Pick Date &amp; Time</h2>
          <p className={BOOK_SESSION_PICK_DATE_TIME_SUBTITLE_CLASS}>
            Select the date and time that best suits you
          </p>

          <div className={BOOK_SESSION_CALENDAR_SPACER_CLASS} aria-hidden />

          <p className={BOOK_SESSION_TIME_SLOTS_TITLE_CLASS}>
            <span className={BOOK_SESSION_TIME_SLOTS_TITLE_REGULAR_CLASS}>Time Slots available for </span>
            <span className={BOOK_SESSION_TIME_SLOTS_TITLE_DATE_CLASS}>{selectedDateLabel}</span>
          </p>

          <div className={BOOK_SESSION_TIME_SLOTS_CARD_CLASS}>
            <div className={BOOK_SESSION_TIME_SLOTS_INNER_CLASS}>
              {TIME_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedTime(slot)}
                  className={[
                    BOOK_SESSION_TIME_SLOT_BUTTON_CLASS,
                    selectedTime === slot
                      ? BOOK_SESSION_TIME_SLOT_BUTTON_SELECTED_CLASS
                      : BOOK_SESSION_TIME_SLOT_BUTTON_UNSELECTED_CLASS,
                  ].join(' ')}
                >
                  <span className={BOOK_SESSION_TIME_SLOT_TEXT_CLASS}>{slot}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={BOOK_SESSION_EXPECTATIONS_SECTION_CLASS}>
            <label htmlFor="book-session-expectations" className={BOOK_SESSION_EXPECTATIONS_LABEL_CLASS}>
              Expectations (optional)
            </label>
            <textarea
              id="book-session-expectations"
              value={expectations}
              onChange={(event) => setExpectations(event.target.value)}
              className={BOOK_SESSION_EXPECTATIONS_TEXTAREA_CLASS}
              placeholder="Share what you hope to get out of this session..."
            />
          </div>

          <div className={BOOK_SESSION_PICK_DATE_TIME_DIVIDER_CLASS} aria-hidden />

          <div className="mt-6 flex items-end justify-between gap-4">
            <div>
              <p className={BOOK_SESSION_PICK_DATE_TIME_PRICE_LABEL_CLASS}>Price</p>
              <p className={BOOK_SESSION_PICK_DATE_TIME_PRICE_AMOUNT_CLASS}>Rs. {selectedOffering.price}</p>
            </div>
            <Link href="/book-session-payment" className={BOOK_SESSION_PROCEED_TO_PAYMENT_CLASS}>
              <span className={`${BOOK_SESSION_PROCEED_TO_PAYMENT_TEXT_CLASS} ${BOOK_SESSION_PROCEED_TO_PAYMENT_TEXT_HOVER_CLASS}`}>
                Proceed to Payment
              </span>
            </Link>
          </div>
        </div>
      </section>

      <div className={BOOK_SESSION_CALENDAR_CARD_CLASS}>
        <CalendarGrid selectedDay={selectedDay} onSelectDay={setSelectedDay} />
      </div>
    </div>
  );
}
