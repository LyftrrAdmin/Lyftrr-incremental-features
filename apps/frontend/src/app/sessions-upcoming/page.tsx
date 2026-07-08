'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { Avatar } from '@/components/ui/Avatar';

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: '/dashboardrise' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/dashboardsubscriptionuser#feeds' },
] as const;

const SESSION_TABS = ['Upcoming', 'Completed', 'Cancelled'] as const;
type SessionTab = (typeof SESSION_TABS)[number];

const NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[3px] after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_CONNECT_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[4px] after:top-[53px] after:h-[7px] after:w-[70px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:left-0 after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_BAR_CLASS =
  'absolute left-[471px] top-[26px] box-border hidden h-[28px] w-[575px] items-center gap-[80px] opacity-100 md:flex';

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

const SESSION_COMPLETED_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-[600] leading-[60px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_PAGE_SUBTITLE_CLASS =
  'absolute left-[41px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-[400] leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_PAGE_BREADCRUMB_CLASS =
  'absolute left-[1131px] top-[137px] z-10 box-border flex h-[20px] w-[269px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-[400] leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_TAB_TOGGLE_SHELL_CLASS =
  'absolute left-[42px] top-[229px] z-10 box-border h-[42px] w-[308px] overflow-hidden rounded-[15px] border border-[#000000] bg-[#000000] opacity-100 [box-shadow:inset_0_0_0_1px_#9999994D,inset_0_0_0_1px_#33333373]';

const SESSION_COMPLETED_TAB_ACTIVE_PILL_CLASS =
  'pointer-events-none absolute top-[8px] z-[2] box-border h-[28px] w-[90px] rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 transition-[left] duration-300 ease-in-out';

const SESSION_COMPLETED_TAB_LABEL_BASE_CLASS =
  'absolute top-[7px] z-[2] box-border flex h-[28px] items-center justify-center text-center text-[14px] leading-[28px] tracking-[0] opacity-100 transition-colors duration-300 ease-in-out [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_TAB_UPCOMING_LABEL_CLASS = `${SESSION_COMPLETED_TAB_LABEL_BASE_CLASS} left-[16px] w-[76.80000305175781px]`;

const SESSION_COMPLETED_TAB_COMPLETED_LABEL_CLASS = `${SESSION_COMPLETED_TAB_LABEL_BASE_CLASS} left-[115px] w-[76.80000305175781px]`;

const SESSION_COMPLETED_TAB_CANCELLED_LABEL_CLASS = `${SESSION_COMPLETED_TAB_LABEL_BASE_CLASS} left-[214px] w-[76.80000305175781px]`;

const SESSION_COMPLETED_TAB_PILL_LEFT: Record<SessionTab, string> = {
  Upcoming: 'left-[9px]',
  Completed: 'left-[109px]',
  Cancelled: 'left-[208px]',
};

const SESSION_COMPLETED_SEARCH_BAR_CLASS =
  'absolute left-[42px] top-[303px] z-10 box-border h-[69px] w-[1358px] rounded-[12px] border border-solid border-[#1B202C] bg-[#0C1420] opacity-100 [backdrop-filter:blur(4px)]';

const SESSION_COMPLETED_SEARCH_ICON_WRAPPER_CLASS =
  'pointer-events-none absolute left-[35px] top-[22px] box-border h-[24.48978649902344px] w-[24.489994659423828px] opacity-100';

const SESSION_COMPLETED_SEARCH_ICON_CLASS =
  'absolute left-[1.22px] top-[1.22px] box-border h-[22.04839324951172px] w-[22.049997329711914px] text-[#6D6D6D] opacity-100';

const SESSION_COMPLETED_SEARCH_INPUT_CLASS =
  'absolute left-[73px] top-[22px] box-border h-[24px] w-[325px] border-0 bg-transparent p-0 text-[16px] font-normal leading-[150%] tracking-[0] text-[#6D6D6D] placeholder:text-[#6D6D6D] opacity-100 outline-none [font-family:var(--font-outfit)] focus:ring-0';

const SESSION_COMPLETED_PAGINATION_ARROW_BUTTON_CLASS =
  'relative box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(#1C2D39,#1C2D39)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box] transition-opacity hover:opacity-90 disabled:opacity-40';

const SESSION_COMPLETED_PAGINATION_ARROW_ICON_CLASS =
  'pointer-events-none absolute left-1/2 top-1/2 box-border h-[10.074px] w-[10.074px] -translate-x-1/2 -translate-y-1/2 opacity-100';

const SESSION_COMPLETED_PAGINATION_ARROW_ICON_LEFT_CLASS = `${SESSION_COMPLETED_PAGINATION_ARROW_ICON_CLASS} rotate-180`;

const SESSION_COMPLETED_PAGINATION_ARROW_ICON_RIGHT_CLASS = SESSION_COMPLETED_PAGINATION_ARROW_ICON_CLASS;

const SESSION_COMPLETED_PAGINATION_PAGE_CURRENT_CLASS =
  'box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const SESSION_COMPLETED_PAGINATION_PAGE_CURRENT_TEXT_CLASS =
  'box-border flex h-[10px] min-w-[4px] items-center justify-center text-[8.19px] font-semibold leading-[100%] tracking-normal text-white opacity-100 [font-family:var(--font-dash-display)]';

const SESSION_COMPLETED_PAGINATION_PAGE_DEFAULT_CLASS =
  'box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(#1C2D39,#1C2D39)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box] transition-opacity hover:opacity-90';

const SESSION_COMPLETED_PAGINATION_NAV_CLASS =
  'absolute left-[621px] top-[1542px] z-10 box-border flex h-[34px] w-[198.00001525878906px] items-center gap-[7px] opacity-100';

const SESSION_COMPLETED_SESSION_CARD_CLASS =
  'relative box-border h-[332px] w-[430px] shrink-0 overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_COMPLETED_SESSION_CARD_TITLE_CLASS =
  'absolute left-[22px] top-[21px] z-10 box-border flex h-[33px] w-[237px] items-center text-[20px] font-medium leading-[25px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_DATE_CLASS =
  'absolute left-[327px] top-[27px] z-10 box-border flex h-[22px] w-[86px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_CALENDAR_ICON_CLASS =
  'absolute left-[303px] top-[30px] z-10 box-border h-4 w-4 shrink-0 object-contain opacity-100';

const SESSION_COMPLETED_SESSION_CARD_DURATION_CLASS =
  'absolute left-[22px] top-[59px] z-10 box-border flex h-[21px] w-[78px] items-center gap-1.5 opacity-100';

const SESSION_COMPLETED_SESSION_CARD_DURATION_ICON_CLASS =
  'box-border h-[13px] w-[13px] shrink-0 object-contain opacity-100';

const SESSION_COMPLETED_SESSION_CARD_DURATION_TEXT_CLASS =
  'text-[13px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_CLASS =
  'absolute left-[113px] top-[59px] z-10 box-border flex h-[21px] w-[112px] items-center gap-1.5 opacity-100';

const SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_ICON_CLASS =
  'box-border h-4 w-4 shrink-0 object-contain opacity-100';

const SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_TEXT_CLASS =
  'text-[13px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_DIVIDER_CLASS =
  'absolute left-[17px] top-[98px] z-10 box-border h-0 w-[396px] border-t-[0.5px] border-solid border-[#494949] opacity-100';

const SESSION_COMPLETED_SESSION_CARD_BOTTOM_DIVIDER_CLASS =
  'absolute left-[17px] top-[223px] z-10 box-border h-0 w-[396px] border-t-[0.5px] border-solid border-[#494949] opacity-100';

const SESSION_COMPLETED_SESSION_CARD_MENTOR_LABEL_CLASS =
  'absolute left-[17px] top-[111px] z-10 box-border flex h-[22px] w-[171px] items-center text-[16px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_MENTOR_AVATAR_CLASS =
  'absolute left-[17px] top-[147px] z-10 box-border h-[53px] w-[53px] shrink-0 rounded-full object-cover opacity-100';

const SESSION_COMPLETED_SESSION_CARD_MENTOR_NAME_CLASS =
  'absolute left-[85px] top-[151px] z-10 box-border flex h-[24px] w-[85px] items-center text-[14px] font-medium leading-[25px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_MENTOR_ROLE_CLASS =
  'absolute left-[85px] top-[175px] z-10 box-border flex h-[22px] w-[93px] items-center text-[14px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_SESSIONS_COUNT_CLASS =
  'absolute left-[329px] top-[152px] z-10 box-border flex h-[21px] w-[93px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_RATING_CLASS =
  'absolute left-[280px] top-[152px] z-10 box-border flex h-[21px] w-[27px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_COMPLETED_SESSION_CARD_RATING_DIVIDER_CLASS =
  'absolute left-[306px] top-[162px] z-10 box-border h-0 w-[20.000000000000018px] shrink-0 origin-[10px_0px] -rotate-90 border-t-[0.5px] border-solid border-[#494949] opacity-100';

const SESSION_COMPLETED_SESSION_CARD_RATING_STAR_CLASS =
  'absolute left-[261px] top-[155.5px] z-10 box-border h-[14px] w-[14px] shrink-0 object-contain opacity-100';

const SESSION_UPCOMING_SESSION_CARD_CANCEL_CLASS =
  'absolute left-[17px] top-[249px] z-10 box-border relative inline-flex h-[44px] w-[44px] shrink-0 rounded-[10px] bg-[#C1170B1A] opacity-100 transition-opacity hover:opacity-90';

const SESSION_UPCOMING_SESSION_CARD_CANCEL_ICON_CLASS =
  'absolute left-[10px] top-[10px] box-border h-[24px] w-[24px] shrink-0 object-contain opacity-100';

const SESSION_UPCOMING_SESSION_CARD_JOIN_CLASS =
  'group absolute left-[69px] top-[249px] z-10 box-border inline-flex h-[44px] w-[159.99996948242188px] flex-nowrap items-center justify-center gap-5 rounded-[10px] border border-solid border-transparent py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-[background,gap,width] duration-200 [background:linear-gradient(#35393F,#35393F)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box] hover:z-20 hover:h-[44px] hover:w-[189.6923065185547px] hover:gap-2 hover:rounded-[10px] hover:bg-[#FFFFFF] hover:py-[12px] hover:pl-[19.69px] hover:pr-[19.68px] hover:[background:#FFFFFF]';

const SESSION_UPCOMING_SESSION_CARD_JOIN_TEXT_CLASS =
  'box-border flex h-[24px] w-[86px] shrink-0 items-center justify-center whitespace-nowrap text-center text-[16px] font-[400] leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 transition-colors duration-200 [font-family:var(--font-outfit)] group-hover:text-[#1D1D1D]';

const SESSION_UPCOMING_SESSION_CARD_JOIN_CAMERA_ICON_CLASS =
  'box-border h-[18px] w-[18px] shrink-0 bg-[#BCBCBC] opacity-100 transition-colors duration-200 [mask-image:url(/images/video-camera-icon.png)] [mask-size:18px_18px] [mask-repeat:no-repeat] [mask-position:center] [-webkit-mask-image:url(/images/video-camera-icon.png)] [-webkit-mask-size:18px_18px] [-webkit-mask-repeat:no-repeat] [-webkit-mask-position:center] group-hover:bg-[#1D1D1D]';

const SESSION_UPCOMING_SESSION_CARD_VIEW_DETAILS_CLASS =
  'absolute left-[237px] top-[249px] z-10 box-border inline-flex h-[44px] w-[159.99996948242188px] flex-nowrap items-center justify-center gap-5 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const SESSION_UPCOMING_SESSION_CARD_VIEW_DETAILS_TEXT_CLASS =
  'box-border flex h-[24px] w-[88px] shrink-0 items-center justify-center whitespace-nowrap text-center text-[16px] font-[400] leading-[24px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const UPCOMING_SESSIONS = [
  { id: '1', date: '30/12/2026' },
  { id: '2', date: '28/12/2026' },
  { id: '3', date: '25/12/2026' },
  { id: '4', date: '22/12/2026' },
  { id: '5', date: '20/12/2026' },
  { id: '6', date: '18/12/2026' },
  { id: '7', date: '15/12/2026' },
  { id: '8', date: '12/12/2026' },
  { id: '9', date: '10/12/2026' },
] as const;

const SESSIONS_PER_PAGE = 9;
const TOTAL_PAGES = 3;

const SESSIONS_UPCOMING_PAGE_CLASS =
  'relative mx-auto min-h-[1750px] w-full max-w-[1502px] overflow-x-clip bg-[#060E16] pb-16';

const CANCEL_SESSION_MODAL_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-50 box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const CANCEL_SESSION_MODAL_PANEL_CLASS =
  'absolute left-[415px] top-[227px] z-[1] box-border h-[466px] w-[611px] overflow-y-auto rounded-[28px] border border-solid border-[#5B5B5B] bg-[#12171E] p-6 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CANCEL_SESSION_MODAL_TITLE_CLASS =
  'absolute left-[36px] top-[33px] z-[2] box-border flex h-[34px] w-[252px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_OFFERING_CARD_CLASS =
  'absolute left-[36px] top-[93px] z-[2] box-border h-[127px] w-[539px] overflow-hidden rounded-[20px] bg-[#181D25] opacity-100';

const CANCEL_SESSION_MODAL_OFFERING_CARD_INNER_CLASS =
  'relative box-border h-full w-full';

const CANCEL_SESSION_MODAL_OFFERING_TITLE_CLASS =
  'absolute left-[22.98px] top-[18px] z-[1] box-border flex h-[25px] w-[280.99029541015625px] items-center text-[20px] font-medium leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_SKILL_BUILDING_TAG_CLASS =
  'absolute left-[22.98px] top-[53px] z-[1] box-border flex h-[25px] w-[109.68022918701172px] items-center justify-center rounded-[6px] bg-[#1B3843] text-[12px] font-normal leading-[20px] text-[#2BCCC9] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_OFFERING_PRICE_CLASS =
  'absolute left-[436.63px] top-[85px] z-[1] box-border flex h-[21px] w-[79.3875961303711px] items-center text-[20px] font-normal leading-[20px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_ACTIONS_CLASS =
  'absolute left-[36px] top-[236px] z-[2] flex w-[539px] gap-[10px]';

const CANCEL_SESSION_MODAL_ACTION_CARD_CLASS =
  'box-border flex h-[170px] w-[257.5px] flex-col gap-[10px] rounded-[10px] bg-[#1D232B] pb-[18px] pl-4 pr-4 pt-[18px] opacity-100';

const CANCEL_SESSION_MODAL_ACTION_CARD_HIGHLIGHT_CLASS =
  'box-border flex h-[170px] w-[257.5px] shrink-0 flex-col gap-[10px] rounded-[10px] border border-solid border-transparent pb-[18px] pl-4 pr-4 pt-[18px] opacity-100 [background:linear-gradient(#1D232B,#1D232B)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const CANCEL_SESSION_MODAL_CANCEL_ICON_WRAPPER_CLASS =
  'relative box-border h-[40px] w-[40px] shrink-0 rounded-full bg-[#1D3237] opacity-100';

const CANCEL_SESSION_MODAL_CANCEL_ICON_CLASS =
  'absolute left-[11px] top-[11px] box-border h-[17.639999389648438px] w-[17.639999389648438px] object-contain opacity-100';

const CANCEL_SESSION_MODAL_CALENDAR_ICON_CLASS =
  'absolute left-[11.5px] top-[11px] box-border h-[17.63727569580078px] w-[17.63727569580078px] object-contain opacity-100';

const CANCEL_SESSION_MODAL_ACTION_ICON_WRAPPER_CLASS =
  'relative box-border h-[40px] w-[40px] shrink-0 rounded-full bg-[#1D3237] opacity-100';

const CANCEL_SESSION_MODAL_ACTION_TITLE_CLASS =
  'text-[16px] font-medium leading-[22px] text-[#DDDDDD] [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_CANCEL_ACTION_TITLE_CLASS =
  'box-border flex h-[18px] w-[92px] items-center text-[14px] font-normal leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_CANCEL_ACTION_DESCRIPTION_CLASS =
  'box-border -ml-12 mt-[28px] flex h-[30px] w-[225.5px] items-center justify-start text-left text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_RESCHEDULE_ACTION_DESCRIPTION_CLASS =
  'box-border -ml-12 mt-2 flex h-[40px] w-[225.5px] items-center text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_RESCHEDULE_ACTION_TITLE_CLASS =
  'text-[16px] font-medium leading-[22px] text-[#DDDDDD] [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_RESCHEDULE_TEXT_COLUMN_CLASS = 'box-border mt-2';

const CANCEL_SESSION_MODAL_CANCEL_BUTTON_CLASS =
  'mt-1 inline-flex h-[44px] w-[225.5px] items-center justify-center gap-2 rounded-[10px] border-[0.5px] border-solid border-transparent py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const CANCEL_SESSION_MODAL_CANCEL_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[105px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_SESSION_MODAL_RESCHEDULE_BUTTON_CLASS =
  'inline-flex h-[44px] w-[225.5px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const CANCEL_SESSION_MODAL_RESCHEDULE_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[136px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_TIME_SLOTS = ['10:00 AM', '2:00 PM', '4:00 PM', '6:00 PM'] as const;
type RescheduleDatetimeTimeSlot = (typeof RESCHEDULE_DATETIME_TIME_SLOTS)[number];

const RESCHEDULE_DATETIME_MODAL_PANEL_CLASS =
  'absolute left-[415px] top-[272px] z-[1] box-border flex h-[376px] w-[611px] flex-col rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] px-9 py-8 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const RESCHEDULE_DATETIME_MODAL_TITLE_CLASS =
  'absolute left-[36px] top-[40px] z-[2] box-border flex h-[20px] w-[261px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_DATE_LABEL_CLASS =
  'relative top-[-0.5px] box-border flex h-[13px] w-[30px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_TIME_LABEL_CLASS =
  'box-border flex h-[13px] w-[30px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_DATE_SECTION_CLASS = 'mt-14';

const RESCHEDULE_DATETIME_MODAL_DATE_FIELD_CLASS =
  'mt-2 box-border flex h-[50px] w-[539px] items-center justify-between rounded-[12px] bg-[#354749] px-4 opacity-100';

const RESCHEDULE_DATETIME_MODAL_DATE_VALUE_CLASS =
  'text-[16px] font-normal leading-[20px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_DATE_CHEVRON_CLASS = 'h-[16px] w-[16px] shrink-0 text-[#8E8E8E]';

const RESCHEDULE_DATETIME_MODAL_TIME_SECTION_CLASS = 'mt-6';

const RESCHEDULE_DATETIME_MODAL_TIME_SLOTS_ROW_CLASS = 'mt-2 flex flex-wrap items-center gap-3';

const RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_CLASS =
  'box-border flex h-[32px] w-[94px] items-center justify-center rounded-[7.68px] bg-[#1D232B] transition-colors opacity-100';

const RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_SELECTED_CLASS =
  'border-[0.5px] border-solid border-[#0B9BC1] bg-[#0B3D4A40]';

const RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_UNSELECTED_CLASS = 'border-0 hover:opacity-90';

const RESCHEDULE_DATETIME_MODAL_TIME_SLOT_TEXT_CLASS =
  'box-border flex h-[26px] w-[71px] items-center justify-center text-center text-[14px] font-normal leading-[25.6px] tracking-[0] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_CANCEL_BUTTON_CLASS =
  'absolute left-[36px] top-[288px] z-[2] inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] border border-solid border-transparent py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#35393F,#35393F)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const RESCHEDULE_DATETIME_MODAL_CANCEL_BUTTON_TEXT_CLASS =
  'text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_DATETIME_MODAL_CONFIRM_BUTTON_CLASS =
  'absolute left-[318.19px] top-[288px] z-[2] inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const RESCHEDULE_DATETIME_MODAL_CONFIRM_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[80px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const RESCHEDULE_SUCCESS_PANEL_CLASS =
  'absolute left-[501px] top-[408px] z-[1] box-border h-[271px] w-[438px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const RESCHEDULE_SUCCESS_CONTENT_CLASS =
  'flex h-full flex-col items-center justify-center px-8 pt-20 text-center';

const RESCHEDULE_SUCCESS_TITLE_CLASS =
  'box-border flex h-[24px] w-[301px] items-center justify-center text-center font-outfit text-[18px] font-semibold leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100';

const RESCHEDULE_SUCCESS_MESSAGE_CLASS =
  'mt-3 box-border w-[362px] text-center font-outfit text-[14px] font-light leading-[24px] tracking-[0] text-[#8A8A8A] opacity-100';

const CANCEL_BOOKING_MODAL_PANEL_CLASS =
  'absolute left-[415px] top-[258px] z-[1] box-border flex h-[403px] w-[611px] flex-col rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] px-9 py-8 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CANCEL_BOOKING_MODAL_TITLE_CLASS =
  'absolute left-[36px] top-[40px] z-[2] box-border flex h-[20px] w-[351px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_BOOKING_MODAL_SUBTITLE_CLASS =
  'absolute left-[36px] top-[68px] z-[2] box-border flex h-[40px] w-[507px] items-center text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_BOOKING_MODAL_REASON_LABEL_CLASS =
  'absolute left-[36px] top-[133px] z-[2] box-border flex h-[13px] w-[103px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_BOOKING_MODAL_REASON_TEXTAREA_CLASS =
  'absolute left-[36px] top-[162.5px] z-[2] box-border h-[120px] w-[539px] resize-none rounded-[12px] bg-[#354749] px-4 py-3 text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none transition-colors placeholder:text-[16px] placeholder:font-normal placeholder:leading-[100%] placeholder:tracking-[0] placeholder:text-[#93A9A2] placeholder:opacity-100 focus:outline-none [font-family:var(--font-outfit)]';

const CANCEL_BOOKING_MODAL_DONT_CANCEL_BUTTON_CLASS =
  'absolute left-[36px] top-[319px] z-[2] inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const CANCEL_BOOKING_MODAL_DONT_CANCEL_BUTTON_TEXT_CLASS =
  'text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const CANCEL_BOOKING_MODAL_CONFIRM_BUTTON_CLASS =
  'absolute left-[314.19px] top-[319px] z-[2] inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] border border-solid border-transparent py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#35393F,#35393F)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const CANCEL_BOOKING_MODAL_CONFIRM_BUTTON_TEXT_CLASS =
  'text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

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
      pathname.startsWith('/book-session') ||
      pathname.startsWith('/booking-confirmed') ||
      pathname.startsWith('/session-completed') ||
      pathname.startsWith('/sessions-upcoming')
    );
  }
  return pathname.startsWith(href);
}

function LyftrrLogo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
  );
}

function SessionCardCalendarIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/solar-calendar-linear-icon.png"
      alt=""
      className={SESSION_COMPLETED_SESSION_CARD_CALENDAR_ICON_CLASS}
      aria-hidden
    />
  );
}

function UpcomingSessionCard({ date, onCancelClick }: { date: string; onCancelClick: () => void }) {
  return (
    <article className={SESSION_COMPLETED_SESSION_CARD_CLASS}>
      <h3 className={SESSION_COMPLETED_SESSION_CARD_TITLE_CLASS}>Career Strategy Session</h3>

      <SessionCardCalendarIcon />
      <span className={SESSION_COMPLETED_SESSION_CARD_DATE_CLASS}>{date}</span>

      <div className={SESSION_COMPLETED_SESSION_CARD_DURATION_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/clock-icon.png" alt="" className={SESSION_COMPLETED_SESSION_CARD_DURATION_ICON_CLASS} aria-hidden />
        <span className={SESSION_COMPLETED_SESSION_CARD_DURATION_TEXT_CLASS}>60 mins</span>
      </div>

      <div className={SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/video-camera-icon.png" alt="" className={SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_ICON_CLASS} aria-hidden />
        <span className={SESSION_COMPLETED_SESSION_CARD_VIDEO_MEET_TEXT_CLASS}>Video Meet</span>
      </div>

      <div className={SESSION_COMPLETED_SESSION_CARD_DIVIDER_CLASS} aria-hidden />

      <p className={SESSION_COMPLETED_SESSION_CARD_MENTOR_LABEL_CLASS}>Mentor</p>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/arun-kumar-avatar.png"
        alt="Arun Kumar"
        className={SESSION_COMPLETED_SESSION_CARD_MENTOR_AVATAR_CLASS}
      />

      <p className={SESSION_COMPLETED_SESSION_CARD_MENTOR_NAME_CLASS}>Arun Kumar</p>
      <p className={SESSION_COMPLETED_SESSION_CARD_MENTOR_ROLE_CLASS}>Sr. PM, Google</p>
      <span className={SESSION_COMPLETED_SESSION_CARD_SESSIONS_COUNT_CLASS}>130 sessions</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/rating-star-icon.png" alt="" className={SESSION_COMPLETED_SESSION_CARD_RATING_STAR_CLASS} aria-hidden />
      <span className={SESSION_COMPLETED_SESSION_CARD_RATING_CLASS}>4.8</span>
      <div className={SESSION_COMPLETED_SESSION_CARD_RATING_DIVIDER_CLASS} aria-hidden />

      <div className={SESSION_COMPLETED_SESSION_CARD_BOTTOM_DIVIDER_CLASS} aria-hidden />

      <button type="button" aria-label="Cancel session" onClick={onCancelClick} className={SESSION_UPCOMING_SESSION_CARD_CANCEL_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/cancel-session-icon.png" alt="" className={SESSION_UPCOMING_SESSION_CARD_CANCEL_ICON_CLASS} aria-hidden />
      </button>

      <button type="button" className={SESSION_UPCOMING_SESSION_CARD_JOIN_CLASS}>
        <span className={SESSION_UPCOMING_SESSION_CARD_JOIN_CAMERA_ICON_CLASS} aria-hidden />
        <span className={SESSION_UPCOMING_SESSION_CARD_JOIN_TEXT_CLASS}>Join Session</span>
      </button>

      <button type="button" className={SESSION_UPCOMING_SESSION_CARD_VIEW_DETAILS_CLASS}>
        <span className={SESSION_UPCOMING_SESSION_CARD_VIEW_DETAILS_TEXT_CLASS}>View Details</span>
      </button>
    </article>
  );
}

function CancelSessionModal({
  open,
  onClose,
  onReschedule,
  onCancelSession,
}: {
  open: boolean;
  onClose: () => void;
  onReschedule: () => void;
  onCancelSession: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className={CANCEL_SESSION_MODAL_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-session-modal-title"
      onClick={onClose}
    >
      <div className={CANCEL_SESSION_MODAL_PANEL_CLASS} onClick={(event) => event.stopPropagation()}>
        <h2 id="cancel-session-modal-title" className={CANCEL_SESSION_MODAL_TITLE_CLASS}>
          Cancel Session
        </h2>

        <div className={CANCEL_SESSION_MODAL_OFFERING_CARD_CLASS}>
          <div className={CANCEL_SESSION_MODAL_OFFERING_CARD_INNER_CLASS}>
            <h3 className={CANCEL_SESSION_MODAL_OFFERING_TITLE_CLASS}>SQLs for PMs Bootcamp</h3>
            <div className="absolute right-[22px] top-[18px] z-[1] flex h-[28px] shrink-0 items-center justify-center gap-1 rounded-[6px] bg-[#1D232B] px-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
                <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-normal leading-[20px] text-transparent [font-family:var(--font-outfit)]">
                  4.8
                </span>
              </div>

            <span className={CANCEL_SESSION_MODAL_SKILL_BUILDING_TAG_CLASS}>Skill Building</span>

            <div className="absolute left-[22.98px] top-[88px] z-[1] flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="flex items-center gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
                <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">60 mins</span>
              </div>
              <div className="flex items-center gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">Video Meet</span>
              </div>
            </div>
            <p className={CANCEL_SESSION_MODAL_OFFERING_PRICE_CLASS}>Rs. 1500</p>
          </div>
        </div>

        <div className={CANCEL_SESSION_MODAL_ACTIONS_CLASS}>
          <div className={CANCEL_SESSION_MODAL_ACTION_CARD_CLASS}>
            <div className="flex items-start gap-3">
              <div className={CANCEL_SESSION_MODAL_CANCEL_ICON_WRAPPER_CLASS}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/cancel-session-modal-icon.png" alt="" className={CANCEL_SESSION_MODAL_CANCEL_ICON_CLASS} aria-hidden />
              </div>
              <div>
                <p className={CANCEL_SESSION_MODAL_CANCEL_ACTION_TITLE_CLASS}>Cancel Session</p>
                <p className={CANCEL_SESSION_MODAL_CANCEL_ACTION_DESCRIPTION_CLASS}>
                  Cancel this Session. This action cannot be Undone
                </p>
              </div>
            </div>
            <button type="button" onClick={onCancelSession} className={CANCEL_SESSION_MODAL_CANCEL_BUTTON_CLASS}>
              <span className={CANCEL_SESSION_MODAL_CANCEL_BUTTON_TEXT_CLASS}>Cancel Session</span>
            </button>
          </div>

          <div className={CANCEL_SESSION_MODAL_ACTION_CARD_HIGHLIGHT_CLASS}>
            <div className="flex items-start gap-3">
              <div className={CANCEL_SESSION_MODAL_ACTION_ICON_WRAPPER_CLASS}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/calendar-invite-icon.png" alt="" className={CANCEL_SESSION_MODAL_CALENDAR_ICON_CLASS} aria-hidden />
              </div>
              <div className={CANCEL_SESSION_MODAL_RESCHEDULE_TEXT_COLUMN_CLASS}>
                <p className={CANCEL_SESSION_MODAL_RESCHEDULE_ACTION_TITLE_CLASS}>Reschedule Session</p>
                <p className={CANCEL_SESSION_MODAL_RESCHEDULE_ACTION_DESCRIPTION_CLASS}>
                  Pick New date &amp; time that works better for you
                </p>
              </div>
            </div>
            <button type="button" onClick={onReschedule} className={CANCEL_SESSION_MODAL_RESCHEDULE_BUTTON_CLASS}>
              <span className={CANCEL_SESSION_MODAL_RESCHEDULE_BUTTON_TEXT_CLASS}>Reschedule Session</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CancelBookingConfirmationModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  return (
    <div
      className={CANCEL_SESSION_MODAL_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-modal-title"
      onClick={onClose}
    >
      <div className={CANCEL_BOOKING_MODAL_PANEL_CLASS} onClick={(event) => event.stopPropagation()}>
        <h2 id="cancel-booking-modal-title" className={CANCEL_BOOKING_MODAL_TITLE_CLASS}>
          Are you sure you want to cancel?
        </h2>
        <p className={CANCEL_BOOKING_MODAL_SUBTITLE_CLASS}>
          Since you are cancelling within 24 hours of the session, there will be no refund
        </p>

        <label htmlFor="cancel-booking-reason" className={CANCEL_BOOKING_MODAL_REASON_LABEL_CLASS}>
          Reason (optional)
        </label>
        <textarea
          id="cancel-booking-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Please enter your reason"
          className={CANCEL_BOOKING_MODAL_REASON_TEXTAREA_CLASS}
        />

        <button type="button" onClick={onClose} className={CANCEL_BOOKING_MODAL_DONT_CANCEL_BUTTON_CLASS}>
          <span className={CANCEL_BOOKING_MODAL_DONT_CANCEL_BUTTON_TEXT_CLASS}>Don&apos;t Cancel</span>
        </button>
        <button type="button" onClick={onConfirm} className={CANCEL_BOOKING_MODAL_CONFIRM_BUTTON_CLASS}>
          <span className={CANCEL_BOOKING_MODAL_CONFIRM_BUTTON_TEXT_CLASS}>Cancel Booking</span>
        </button>
      </div>
    </div>
  );
}

function RescheduleDateTimeModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [selectedTime, setSelectedTime] = useState<RescheduleDatetimeTimeSlot>('2:00 PM');
  const [showSuccess, setShowSuccess] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    setShowSuccess(false);
    onClose();
  };

  const handleReschedule = () => {
    setShowSuccess(true);
  };

  return (
    <div
      className={CANCEL_SESSION_MODAL_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby={showSuccess ? 'reschedule-success-title' : 'reschedule-datetime-modal-title'}
      onClick={handleClose}
    >
      <div
        className={showSuccess ? RESCHEDULE_SUCCESS_PANEL_CLASS : RESCHEDULE_DATETIME_MODAL_PANEL_CLASS}
        onClick={(event) => event.stopPropagation()}
      >
        {showSuccess ? (
          <div className={RESCHEDULE_SUCCESS_CONTENT_CLASS}>
            <h2 id="reschedule-success-title" className={RESCHEDULE_SUCCESS_TITLE_CLASS}>
              Session Rescheduled
            </h2>
            <p className={RESCHEDULE_SUCCESS_MESSAGE_CLASS}>
              Session with Arun Kumar has been rescheduled. The updated date is July 20, {selectedTime}
            </p>
          </div>
        ) : (
          <>
        <h2 id="reschedule-datetime-modal-title" className={RESCHEDULE_DATETIME_MODAL_TITLE_CLASS}>
          Reschedule Date &amp; Time
        </h2>

        <div className={RESCHEDULE_DATETIME_MODAL_DATE_SECTION_CLASS}>
          <p className={RESCHEDULE_DATETIME_MODAL_DATE_LABEL_CLASS}>Date</p>
          <button type="button" className={RESCHEDULE_DATETIME_MODAL_DATE_FIELD_CLASS}>
            <span className={RESCHEDULE_DATETIME_MODAL_DATE_VALUE_CLASS}>12/02/26</span>
            <svg
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden
              className={RESCHEDULE_DATETIME_MODAL_DATE_CHEVRON_CLASS}
            >
              <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className={RESCHEDULE_DATETIME_MODAL_TIME_SECTION_CLASS}>
          <p className={RESCHEDULE_DATETIME_MODAL_TIME_LABEL_CLASS}>Time</p>
          <div className={RESCHEDULE_DATETIME_MODAL_TIME_SLOTS_ROW_CLASS}>
            {RESCHEDULE_DATETIME_TIME_SLOTS.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedTime(slot)}
                className={[
                  RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_CLASS,
                  selectedTime === slot
                    ? RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_SELECTED_CLASS
                    : RESCHEDULE_DATETIME_MODAL_TIME_SLOT_BUTTON_UNSELECTED_CLASS,
                ].join(' ')}
              >
                <span className={RESCHEDULE_DATETIME_MODAL_TIME_SLOT_TEXT_CLASS}>{slot}</span>
              </button>
            ))}
          </div>
        </div>

        <button type="button" onClick={handleClose} className={RESCHEDULE_DATETIME_MODAL_CANCEL_BUTTON_CLASS}>
          <span className={RESCHEDULE_DATETIME_MODAL_CANCEL_BUTTON_TEXT_CLASS}>Cancel</span>
        </button>
        <button type="button" onClick={handleReschedule} className={RESCHEDULE_DATETIME_MODAL_CONFIRM_BUTTON_CLASS}>
          <span className={RESCHEDULE_DATETIME_MODAL_CONFIRM_BUTTON_TEXT_CLASS}>Reschedule</span>
        </button>
          </>
        )}
      </div>
    </div>
  );
}

function PaginationArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 3.11 5.04"
      fill="none"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
      className={
        direction === 'left'
          ? SESSION_COMPLETED_PAGINATION_ARROW_ICON_LEFT_CLASS
          : SESSION_COMPLETED_PAGINATION_ARROW_ICON_RIGHT_CLASS
      }
    >
      <path
        d="M0.5 0.5L2.61 2.518L0.5 4.537"
        stroke="#FFFFFF"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Pagination({
  currentPage,
  onPageChange,
}: {
  currentPage: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <nav className={SESSION_COMPLETED_PAGINATION_NAV_CLASS} aria-label="Pagination">
      <button
        type="button"
        onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        disabled={currentPage === 1}
        className={SESSION_COMPLETED_PAGINATION_ARROW_BUTTON_CLASS}
        aria-label="Previous page"
      >
        <PaginationArrowIcon direction="left" />
      </button>
      {Array.from({ length: TOTAL_PAGES }, (_, index) => {
        const page = index + 1;
        return (
          <button
            key={page}
            type="button"
            onClick={() => onPageChange(page)}
            aria-current={currentPage === page ? 'page' : undefined}
            className={
              currentPage === page
                ? SESSION_COMPLETED_PAGINATION_PAGE_CURRENT_CLASS
                : `${SESSION_COMPLETED_PAGINATION_PAGE_DEFAULT_CLASS} text-[14px] font-medium text-[#9CA3AF] [font-family:var(--font-outfit)]`
            }
          >
            {currentPage === page ? (
              <span className={SESSION_COMPLETED_PAGINATION_PAGE_CURRENT_TEXT_CLASS}>{page}</span>
            ) : (
              page
            )}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1))}
        disabled={currentPage === TOTAL_PAGES}
        className={SESSION_COMPLETED_PAGINATION_ARROW_BUTTON_CLASS}
        aria-label="Next page"
      >
        <PaginationArrowIcon direction="right" />
      </button>
    </nav>
  );
}

export default function SessionsUpcomingPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Alan Smith';

  const [activeTab, setActiveTab] = useState<SessionTab>('Upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [cancelBookingModalOpen, setCancelBookingModalOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('overlay') === 'reschedule') {
      setRescheduleModalOpen(true);
    }
  }, []);

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return UPCOMING_SESSIONS;
    return UPCOMING_SESSIONS.filter(
      (session) =>
        'career strategy session'.includes(query) ||
        'arun kumar'.includes(query) ||
        session.date.includes(query),
    );
  }, [searchQuery]);

  const paginatedSessions = useMemo(() => {
    const start = (currentPage - 1) * SESSIONS_PER_PAGE;
    return filteredSessions.slice(start, start + SESSIONS_PER_PAGE);
  }, [filteredSessions, currentPage]);

  return (
    <div className={SESSIONS_UPCOMING_PAGE_CLASS}>
      <header className="sticky top-0 z-40 relative -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
        <div className="relative flex h-full w-full items-center justify-between px-6 lg:px-10">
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
            <button type="button" aria-label="Notifications" className={HEADER_NOTIFICATION_BUTTON_CLASS}>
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
                <path d="M1 1L4 3L7 1" stroke="#FFFFFF" strokeWidth={1.33} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      <h1 className={SESSION_COMPLETED_PAGE_TITLE_CLASS}>My Sessions</h1>
      <p className={SESSION_COMPLETED_PAGE_SUBTITLE_CLASS}>View all your booked sessions right here</p>
      <nav aria-label="Breadcrumb" className={SESSION_COMPLETED_PAGE_BREADCRUMB_CLASS}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span aria-hidden="true">{' >> '}</span>
        <Link href="/settings" className="hover:opacity-80">
          Settings
        </Link>
        <span aria-hidden="true">{' >> '}</span>
        <span>My Sessions</span>
      </nav>

      <div className={SESSION_COMPLETED_TAB_TOGGLE_SHELL_CLASS} role="tablist" aria-label="Session status">
        <div
          className={`${SESSION_COMPLETED_TAB_ACTIVE_PILL_CLASS} ${SESSION_COMPLETED_TAB_PILL_LEFT[activeTab]}`}
          aria-hidden
        />
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'Upcoming'}
          onClick={() => setActiveTab('Upcoming')}
          className={[
            SESSION_COMPLETED_TAB_UPCOMING_LABEL_CLASS,
            activeTab === 'Upcoming' ? 'font-medium text-[#1D1D1D]' : 'font-normal text-[#A6A6A6] hover:text-[#9CA3AF]',
          ].join(' ')}
        >
          Upcoming
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'Completed'}
          onClick={() => router.push('/session-completed')}
          className={[
            SESSION_COMPLETED_TAB_COMPLETED_LABEL_CLASS,
            activeTab === 'Completed' ? 'font-normal text-[#1D1D1D]' : 'font-normal text-[#A6A6A6] hover:text-[#9CA3AF]',
          ].join(' ')}
        >
          Completed
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'Cancelled'}
          onClick={() => setActiveTab('Cancelled')}
          className={[
            SESSION_COMPLETED_TAB_CANCELLED_LABEL_CLASS,
            activeTab === 'Cancelled' ? 'font-medium text-[#1D1D1D]' : 'font-normal text-[#A6A6A6] hover:text-[#9CA3AF]',
          ].join(' ')}
        >
          Cancelled
        </button>
      </div>

      <div className={SESSION_COMPLETED_SEARCH_BAR_CLASS}>
        <span className={SESSION_COMPLETED_SEARCH_ICON_WRAPPER_CLASS} aria-hidden>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            className={SESSION_COMPLETED_SEARCH_ICON_CLASS}
          >
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="M20 20l-3-3" />
          </svg>
        </span>
        <label className="sr-only" htmlFor="session-search">
          Search sessions
        </label>
        <input
          id="session-search"
          type="search"
          value={searchQuery}
          onChange={(event) => {
            setSearchQuery(event.target.value);
            setCurrentPage(1);
          }}
          placeholder="Search here..."
          className={SESSION_COMPLETED_SEARCH_INPUT_CLASS}
        />
      </div>

      <main className="absolute left-[42px] top-[396px] z-10 w-[1358px]">
        {activeTab === 'Upcoming' ? (
          <>
            <div className="grid grid-cols-[repeat(3,430px)] gap-x-[34px] gap-y-6">
              {paginatedSessions.map((session) => (
                <UpcomingSessionCard
                  key={session.id}
                  date={session.date}
                  onCancelClick={() => setCancelModalOpen(true)}
                />
              ))}
            </div>

            {filteredSessions.length === 0 && (
              <p className="py-16 text-center text-[15px] text-[#8E8E8E] [font-family:var(--font-outfit)]">
                No sessions match your search.
              </p>
            )}
          </>
        ) : (
          <div className={`${SESSION_COMPLETED_SESSION_CARD_CLASS} items-center justify-center`}>
            <p className="text-[15px] text-[#8E8E8E] [font-family:var(--font-outfit)]">
              {activeTab} sessions will appear here.
            </p>
          </div>
        )}
      </main>

      {activeTab === 'Upcoming' && filteredSessions.length > 0 ? (
        <Pagination currentPage={currentPage} onPageChange={setCurrentPage} />
      ) : null}

      <CancelSessionModal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onReschedule={() => {
          setCancelModalOpen(false);
          setRescheduleModalOpen(true);
        }}
        onCancelSession={() => {
          setCancelModalOpen(false);
          setCancelBookingModalOpen(true);
        }}
      />

      <CancelBookingConfirmationModal
        open={cancelBookingModalOpen}
        onClose={() => setCancelBookingModalOpen(false)}
        onConfirm={() => setCancelBookingModalOpen(false)}
      />

      <RescheduleDateTimeModal
        open={rescheduleModalOpen}
        onClose={() => setRescheduleModalOpen(false)}
        onConfirm={() => setRescheduleModalOpen(false)}
      />
    </div>
  );
}
