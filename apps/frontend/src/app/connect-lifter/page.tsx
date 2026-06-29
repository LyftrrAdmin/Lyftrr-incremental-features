'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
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

const CONNECT_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PAGE_SUBTITLE_CLASS =
  'absolute left-[41px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PAGE_BREADCRUMB_CLASS =
  'absolute left-[1220px] top-[137px] z-10 box-border flex h-[20px] w-[216px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_TAB_TOGGLE_CLASS =
  'absolute left-[42px] top-[229px] z-10 box-border h-[42px] w-[275px] rounded-[15px] border border-[#000000] bg-[#000000] opacity-100 [box-shadow:inset_0_0_0_1px_#9999994D,inset_0_0_0_1px_#33333373]';

const CONNECT_TAB_ACTIVE_PILL_CLASS =
  'pointer-events-none absolute top-[8px] box-border h-[28px] w-[124px] rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 transition-[left] duration-300 ease-in-out';

const CONNECT_TAB_LABEL_BASE_CLASS =
  'absolute top-[7px] box-border flex h-[28px] items-center justify-center text-center text-[14px] leading-[28px] tracking-normal opacity-100 transition-colors duration-300 ease-in-out [font-family:var(--font-outfit)]';

const CONNECT_TAB_LIFTERS_LABEL_CLASS = `${CONNECT_TAB_LABEL_BASE_CLASS} left-[52px] w-[41px] font-medium`;

const CONNECT_TAB_RISERS_LABEL_CLASS = `${CONNECT_TAB_LABEL_BASE_CLASS} left-[184px] w-[37px] font-normal`;

const CONNECT_SEARCH_BAR_CLASS =
  'absolute left-[42px] top-[303px] z-10 box-border h-[69px] w-[1396px] rounded-[12px] border border-[#1B202C] bg-[#0C1420] opacity-100 [backdrop-filter:blur(4px)]';

const CONNECT_SEARCH_ICON_CLASS =
  'pointer-events-none absolute left-[35px] top-[22px] h-[25.5px] w-[25.5px] text-[#6D6D6D]';

const CONNECT_SEARCH_INPUT_CLASS =
  'absolute left-[73px] right-[42px] top-[22px] box-border h-[24px] border-0 bg-transparent p-0 text-[16px] font-normal leading-[1.5] tracking-normal text-[#6D6D6D] placeholder:text-[#6D6D6D] outline-none opacity-100 [font-family:var(--font-outfit)] focus:ring-0';

const CONNECT_FILTERS_SIDEBAR_CLASS =
  'absolute left-[42px] top-[406px] z-10 box-border h-[1251px] w-[302px] overflow-y-auto rounded-[20px] border-0 bg-[#0C1420] p-6 opacity-100';

const CONNECT_FILTERS_TITLE_CLASS =
  'absolute left-[28px] top-[22px] box-border flex h-[36px] w-[53px] items-center text-[20px] font-bold leading-[36px] tracking-normal text-white opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_SORT_BY_RATING_CLASS =
  'absolute left-[28px] top-[82px] box-border flex h-[28px] w-[104px] items-center text-[16px] font-semibold leading-[28px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_FILTERS_LOW_TO_HIGH_CLASS =
  'absolute left-0 top-[121px] box-border h-[24px] w-[302px] cursor-pointer';

const CONNECT_FILTERS_HIGH_TO_LOW_CLASS =
  'absolute left-0 top-[155px] box-border h-[24px] w-[302px] cursor-pointer';

const CONNECT_FILTERS_CHECKBOX_CLASS =
  'absolute box-border flex h-[18px] w-[18px] items-center justify-center rounded-[4px] border';

const CONNECT_FILTERS_OPTION_LABEL_CLASS =
  'box-border flex h-[24px] w-[84px] items-center text-[16px] font-light leading-[24px] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_FILTERS_LOW_TO_HIGH_CHECKBOX_CLASS = `${CONNECT_FILTERS_CHECKBOX_CLASS} left-[258px] top-[3px]`;

const CONNECT_FILTERS_HIGH_TO_LOW_CHECKBOX_CLASS = `${CONNECT_FILTERS_CHECKBOX_CLASS} left-[258px] top-[3px]`;

const CONNECT_FILTERS_LOW_TO_HIGH_LABEL_CLASS = `${CONNECT_FILTERS_OPTION_LABEL_CLASS} absolute left-[28px] top-0`;

const CONNECT_FILTERS_HIGH_TO_LOW_LABEL_CLASS = `${CONNECT_FILTERS_OPTION_LABEL_CLASS} absolute left-[28px] top-0`;

const CONNECT_FILTERS_DIVIDER_CLASS =
  'absolute left-0 top-[208px] box-border h-0 w-[302px] border-0 border-t-[0.5px] border-solid border-[#302F2F] opacity-100';

const CONNECT_FILTERS_DIVIDER_SECOND_CLASS =
  'pointer-events-none absolute left-0 top-[375px] z-[1] box-border h-0 w-[302px] border-0 border-t-[0.5px] border-solid border-[#302F2F] opacity-100';

const CONNECT_FILTERS_DIVIDER_THIRD_CLASS =
  'pointer-events-none absolute left-0 top-[898px] z-[1] box-border h-0 w-[302px] border-0 border-t-[0.5px] border-solid border-[#302F2F] opacity-100';

const CONNECT_FILTERS_DIVIDER_FOURTH_CLASS =
  'pointer-events-none absolute left-0 top-[637px] z-[1] box-border h-0 w-[302px] border-0 border-t-[0.5px] border-solid border-[#302F2F] opacity-100';

const CONNECT_FILTERS_SESSION_PRICE_RANGE_CLASS =
  'absolute left-[28px] top-[231px] box-border flex h-[28px] w-[141px] items-center text-[16px] font-semibold leading-[28px] tracking-normal text-white opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_EXPERIENCE_CLASS =
  'absolute left-[28px] top-[403px] box-border flex h-[28px] w-[81px] items-center text-[16px] font-semibold leading-[28px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_FILTERS_AVAILABILITY_CLASS =
  'absolute left-[28px] top-[921px] box-border flex h-[28px] w-[127px] items-center text-[16px] font-semibold leading-[28px] tracking-normal text-white opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_INDUSTRY_CLASS =
  'absolute left-[28px] top-[666px] box-border flex h-[28px] w-[127px] items-center text-[16px] font-semibold leading-[28px] tracking-normal text-white opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_EXPERIENCE_ROW_CLASS =
  'absolute left-0 box-border h-[24px] w-[302px] cursor-pointer';

const CONNECT_FILTERS_EXPERIENCE_ZERO_TO_THREE_CLASS = `${CONNECT_FILTERS_EXPERIENCE_ROW_CLASS} top-[448px]`;

const CONNECT_FILTERS_EXPERIENCE_THREE_TO_EIGHT_CLASS = `${CONNECT_FILTERS_EXPERIENCE_ROW_CLASS} top-[482px]`;

const CONNECT_FILTERS_EXPERIENCE_EIGHT_TO_TEN_CLASS = `${CONNECT_FILTERS_EXPERIENCE_ROW_CLASS} top-[516px]`;

const CONNECT_FILTERS_EXPERIENCE_TEN_TO_FIFTEEN_CLASS = `${CONNECT_FILTERS_EXPERIENCE_ROW_CLASS} top-[550px]`;

const CONNECT_FILTERS_EXPERIENCE_FIFTEEN_PLUS_CLASS = `${CONNECT_FILTERS_EXPERIENCE_ROW_CLASS} top-[584px]`;

const CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS =
  'absolute left-[28px] top-0 box-border flex h-[24px] items-center text-[16px] font-light leading-[24px] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_FILTERS_EXPERIENCE_FIFTEEN_PLUS_LABEL_CLASS = `${CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS} w-[65px]`;

const CONNECT_FILTERS_EXPERIENCE_CHECKBOX_CLASS = `${CONNECT_FILTERS_CHECKBOX_CLASS} left-[258px] top-[3px]`;

const CONNECT_FILTERS_APPLY_BUTTON_CLASS =
  'absolute left-[27px] top-[1166px] box-border inline-flex h-[44px] w-[248px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const CONNECT_FILTERS_APPLY_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[89px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-white [font-family:var(--font-outfit)]';

const CONNECT_FILTERS_AVAILABILITY_ROW_CLASS =
  'absolute left-0 box-border h-[24px] w-[302px] cursor-pointer';

const CONNECT_FILTERS_AVAILABILITY_INSTANT_CLASS = `${CONNECT_FILTERS_AVAILABILITY_ROW_CLASS} top-[964px]`;

const CONNECT_FILTERS_AVAILABILITY_ONE_WEEK_CLASS = `${CONNECT_FILTERS_AVAILABILITY_ROW_CLASS} top-[998px]`;

const CONNECT_FILTERS_AVAILABILITY_ONE_MONTH_CLASS = `${CONNECT_FILTERS_AVAILABILITY_ROW_CLASS} top-[1032px]`;

const CONNECT_FILTERS_AVAILABILITY_TWO_MONTHS_CLASS = `${CONNECT_FILTERS_AVAILABILITY_ROW_CLASS} top-[1066px]`;

const CONNECT_FILTERS_AVAILABILITY_OPTION_LABEL_CLASS =
  'absolute left-[28px] top-0 box-border flex h-[24px] w-[168px] items-center text-[16px] font-normal leading-[24px] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_AVAILABILITY_CHECKBOX_CLASS = `${CONNECT_FILTERS_CHECKBOX_CLASS} left-[258px] top-[3px]`;

const CONNECT_FILTERS_INDUSTRY_ROW_CLASS =
  'absolute left-0 box-border h-[24px] w-[302px] cursor-pointer';

const CONNECT_FILTERS_INDUSTRY_TECHNOLOGY_CLASS = `${CONNECT_FILTERS_INDUSTRY_ROW_CLASS} top-[709px]`;

const CONNECT_FILTERS_INDUSTRY_HOSPITALITY_CLASS = `${CONNECT_FILTERS_INDUSTRY_ROW_CLASS} top-[743px]`;

const CONNECT_FILTERS_INDUSTRY_HEALTHCARE_CLASS = `${CONNECT_FILTERS_INDUSTRY_ROW_CLASS} top-[777px]`;

const CONNECT_FILTERS_INDUSTRY_FINANCE_CLASS = `${CONNECT_FILTERS_INDUSTRY_ROW_CLASS} top-[811px]`;

const CONNECT_FILTERS_INDUSTRY_ENTERTAINMENT_CLASS = `${CONNECT_FILTERS_INDUSTRY_ROW_CLASS} top-[845px]`;

const CONNECT_FILTERS_INDUSTRY_OPTION_LABEL_CLASS =
  'absolute left-[28px] top-0 box-border flex h-[24px] w-[174px] items-center text-[16px] font-normal leading-[24px] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_FILTERS_INDUSTRY_CHECKBOX_CLASS = `${CONNECT_FILTERS_CHECKBOX_CLASS} left-[258px] top-[3px]`;

const CONNECT_PRICE_SLIDER_TRACK_WIDTH_PX = 230.635;
const CONNECT_PRICE_SLIDER_TRACK_LEFT_PX = 8.87;
const CONNECT_PRICE_SLIDER_TRACK_TOP_PX = 31.75;
const CONNECT_PRICE_SLIDER_THUMB_WIDTH_PX = 16;
const CONNECT_PRICE_SLIDER_THUMB_HEIGHT_PX = 16.324;
const CONNECT_PRICE_SLIDER_THUMB_MIN_TOP_PX = 25.75;
const CONNECT_PRICE_SLIDER_THUMB_MAX_TOP_PX = 26.99;
const CONNECT_PRICE_SLIDER_THUMB_LEFT_MIN_PX = 5.11;
const CONNECT_PRICE_SLIDER_THUMB_LEFT_MAX_PX = 229.98;
const CONNECT_PRICE_SLIDER_THUMB_TRAVEL_PX =
  CONNECT_PRICE_SLIDER_THUMB_LEFT_MAX_PX - CONNECT_PRICE_SLIDER_THUMB_LEFT_MIN_PX;

const CONNECT_PRICE_SLIDER_TOOLTIP_MIN_WIDTH_PX = 43.903;
const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_WIDTH_PX = 52.583;
const CONNECT_PRICE_SLIDER_TOOLTIP_HEIGHT_PX = 23.284;
const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_HEIGHT_PX = 23.276;
const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_DEFAULT_LEFT_PX = 195.42;
const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_LEFT_PX = 200;
const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_OFFSET_PX =
  CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_LEFT_PX - CONNECT_PRICE_SLIDER_TOOLTIP_MAX_DEFAULT_LEFT_PX;

const CONNECT_PRICE_SLIDER_THUMB_CLASS =
  'pointer-events-none absolute z-10 box-border h-[16.324px] w-[16px] rounded-full bg-[#16F3A2] opacity-100 shadow-[0px_4px_4px_0px_rgba(0,0,0,0.06)]';

const CONNECT_PRICE_SLIDER_TOOLTIP_IMAGE_CLASS =
  'pointer-events-none absolute inset-0 box-border h-full w-full rounded-[1px] object-cover opacity-100';

const CONNECT_PRICE_SLIDER_TOOLTIP_MIN_TEXT_CLASS =
  'absolute left-[6px] top-[2px] box-border flex h-[15px] w-[31px] items-center justify-center text-center text-[12px] font-semibold leading-[100%] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_CLASS =
  'absolute top-[2px] box-border flex h-[15px] w-[44px] items-center justify-center text-center text-[12px] font-semibold leading-[100%] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PRICE_SLIDER_TOOLTIP_MIN_WRAPPER_CLASS =
  'pointer-events-none absolute top-0 z-10 box-border h-[23.284px] w-[43.903px]';

const CONNECT_PRICE_SLIDER_TOOLTIP_MAX_WRAPPER_CLASS =
  'pointer-events-none absolute top-0 z-10 box-border h-[23.276px] w-[52.583px]';

const CONNECT_PRICE_SLIDER_MIN_LABEL_CLASS =
  'box-border flex h-[19px] w-[33px] items-center text-[16px] font-medium leading-[100%] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_PRICE_SLIDER_MAX_LABEL_CLASS =
  'box-border flex h-[19px] w-[63px] items-center justify-end text-right text-[16px] font-medium leading-[100%] tracking-normal text-[#8A8A8A] opacity-100 [font-family:var(--font-urbanist)]';

const CONNECT_PRICE_SLIDER_RANGE_THUMB_CLASS =
  'pointer-events-none absolute inset-0 z-20 h-full w-full appearance-none bg-transparent [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-[16.324px] [&::-moz-range-thumb]:w-[16px] [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-[16.324px] [&::-webkit-slider-thumb]:w-[16px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-transparent';

const CONNECT_RECOMMENDED_LIFTERS_TITLE_CLASS =
  'absolute left-[390.01px] top-[406px] z-10 box-border flex h-[34px] w-[442.876px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_RECOMMENDED_LIFTERS_SUBTITLE_CLASS =
  'absolute left-[389px] top-[442px] z-10 box-border flex h-[34px] w-[447.921px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PAGE_BLUR_ORB_TOP_RIGHT_CLASS =
  'pointer-events-none absolute left-[1104px] top-[63px] z-0 h-[363px] w-[363px] rounded-full bg-[rgb(6_49_66/0.65)] [backdrop-filter:blur(400px)]';

const CONNECT_PAGE_BLUR_ORB_GRID_LEFT_CLASS =
  'pointer-events-none absolute -left-[65px] top-[400px] z-0 h-[511px] w-[511px] rounded-full bg-[rgb(51_67_74/0.65)] [backdrop-filter:blur(400px)]';

const CONNECT_PAGE_BLUR_ORB_BOTTOM_RIGHT_CLASS =
  'pointer-events-none absolute left-[903px] top-[1582px] z-0 h-[765px] w-[765px] rounded-full bg-[rgba(51,67,74,1)] [backdrop-filter:blur(400px)]';

const CONNECT_LIFTER_CARD_CLASS =
  'relative box-border flex h-[401px] w-[321px] flex-col rounded-[30px] border-[0.5px] border-solid border-[#1E2227] bg-[#11161D] p-3 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CONNECT_LIFTER_VIEW_PROFILE_CLASS =
  'absolute left-[17px] top-[330px] box-border inline-flex h-[44px] w-[137px] items-center justify-center gap-2 rounded-[10px] border-[0.5px] border-transparent py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const CONNECT_LIFTER_VIEW_PROFILE_TEXT_CLASS =
  'box-border flex h-[24px] w-[85px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-[#BCBCBC] [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_BOOK_SESSION_CLASS =
  'absolute left-[166px] top-[330px] box-border inline-flex h-[44px] w-[137px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const CONNECT_LIFTER_BOOK_SESSION_TEXT_CLASS =
  'box-border flex h-[24px] w-[92px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-white [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_SESSIONS_TEXT_CLASS =
  'absolute left-[86px] top-[281px] box-border flex h-[21px] w-[93px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_RATING_TEXT_CLASS =
  'absolute left-[37px] top-[281px] box-border flex h-[21px] w-[27px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_RATING_STAR_CLASS =
  'absolute left-[18px] top-[284.5px] box-border h-[14px] w-[14px] object-contain opacity-100';

const CONNECT_LIFTER_CARD_DIVIDER_CLASS =
  'absolute left-[17px] top-[264px] box-border h-0 w-[286px] border-0 border-t-[0.5px] border-solid border-[#494949] opacity-100';

const CONNECT_LIFTER_SKILL_TAG_TEXT_CLASS =
  'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const CONNECT_LIFTER_SKILL_PRODUCT_STRATEGY_CLASS =
  'absolute left-[18px] top-[219px] box-border flex h-[25px] w-[105px] items-center justify-center rounded-[6px] bg-[#1D232B] text-[12px] font-normal leading-[20px] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_SKILL_LEADERSHIP_CLASS =
  'absolute left-[132px] top-[219px] box-border flex h-[25px] w-[78px] items-center justify-center rounded-[6px] bg-[#1D232B] text-[12px] font-normal leading-[20px] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_SKILL_TAG_CLASS =
  'box-border flex items-center justify-center rounded-[6px] bg-[#1D232B] px-2 py-0.5 text-[12px] font-normal leading-[20px] [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_SKILL_TAG_CLASS_BY_NAME: Record<string, string> = {
  'Product Strategy': CONNECT_LIFTER_SKILL_PRODUCT_STRATEGY_CLASS,
  Leadership: CONNECT_LIFTER_SKILL_LEADERSHIP_CLASS,
};

const CONNECT_LIFTER_AVATAR_CLASS =
  'absolute left-[23px] top-[27px] box-border h-[99px] w-[99px] shrink-0 rounded-full object-cover opacity-100';

const CONNECT_LIFTER_NAME_CLASS =
  'absolute left-[143px] top-[39px] box-border flex h-[22px] w-[111px] items-center truncate text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_ROLE_CLASS =
  'absolute left-[143px] top-[66px] box-border flex h-[22px] w-[93px] items-center truncate text-[14px] font-normal leading-[20px] tracking-normal text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_BIO_CLASS =
  'absolute left-[18px] top-[139px] box-border flex h-[70px] w-[286px] items-start text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_MATCH_BADGE_CLASS =
  'absolute left-[143px] top-[96px] box-border h-[25px] w-[105px] rounded-[6px] border border-[#0D3D49] bg-[#0D3D49] opacity-100';

const CONNECT_LIFTER_MATCH_BADGE_ICON_CLASS =
  'absolute left-[8px] top-[3.5px] h-[18px] w-[18px] object-contain';

const CONNECT_LIFTER_MATCH_BADGE_TEXT_CLASS =
  'absolute left-[171px] top-[98px] box-border flex h-[21px] w-[69px] items-center justify-center text-center text-[14px] font-normal leading-[20px] tracking-normal text-[#C3C1C1] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_LIFTER_GRID_MAIN_CLASS = 'relative ml-[351px] min-w-0';

const CONNECT_LIFTER_GRID_CLASS =
  'grid grid-cols-1 gap-6 pt-[114px] md:grid-cols-2 xl:grid-cols-3';

const CONNECT_PAGINATION_ARROW_BUTTON_CLASS =
  'relative box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(#1C2D39,#1C2D39)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box] transition-opacity hover:opacity-90 disabled:opacity-40';

const CONNECT_PAGINATION_ARROW_ICON_CLASS =
  'pointer-events-none absolute left-1/2 top-1/2 box-border h-[10.074px] w-[10.074px] -translate-x-1/2 -translate-y-1/2 opacity-100';

const CONNECT_PAGINATION_ARROW_ICON_LEFT_CLASS = `${CONNECT_PAGINATION_ARROW_ICON_CLASS} rotate-180`;

const CONNECT_PAGINATION_ARROW_ICON_RIGHT_CLASS = CONNECT_PAGINATION_ARROW_ICON_CLASS;

const CONNECT_PAGINATION_PAGE_CURRENT_CLASS =
  'box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const CONNECT_PAGINATION_PAGE_CURRENT_TEXT_CLASS =
  'box-border flex h-[10px] min-w-[4px] items-center justify-center text-[8.19px] font-semibold leading-[100%] tracking-normal text-white opacity-100 [font-family:var(--font-dash-display)]';

const CONNECT_PAGINATION_PAGE_DEFAULT_CLASS =
  'box-border flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-[6.3px] rounded-[5.04px] border-[0.63px] border-transparent p-[6.3px] opacity-100 [background:linear-gradient(#1C2D39,#1C2D39)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box] transition-opacity hover:opacity-90';

const CONNECT_PAGINATION_NAV_CLASS =
  'relative mt-10 flex items-center justify-center gap-2 -translate-x-[210px] translate-y-[20px]';

const EXPERIENCE_OPTIONS = ['0-3 years', '3-8 years', '8-10 years', '10-15 years', '15+ Years'] as const;

const CONNECT_FILTERS_EXPERIENCE_ROW_CLASS_BY_OPTION: Record<
  (typeof EXPERIENCE_OPTIONS)[number],
  string
> = {
  '0-3 years': CONNECT_FILTERS_EXPERIENCE_ZERO_TO_THREE_CLASS,
  '3-8 years': CONNECT_FILTERS_EXPERIENCE_THREE_TO_EIGHT_CLASS,
  '8-10 years': CONNECT_FILTERS_EXPERIENCE_EIGHT_TO_TEN_CLASS,
  '10-15 years': CONNECT_FILTERS_EXPERIENCE_TEN_TO_FIFTEEN_CLASS,
  '15+ Years': CONNECT_FILTERS_EXPERIENCE_FIFTEEN_PLUS_CLASS,
};

const CONNECT_FILTERS_EXPERIENCE_LABEL_CLASS_BY_OPTION: Record<
  (typeof EXPERIENCE_OPTIONS)[number],
  string
> = {
  '0-3 years': CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS,
  '3-8 years': CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS,
  '8-10 years': CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS,
  '10-15 years': CONNECT_FILTERS_EXPERIENCE_OPTION_LABEL_BASE_CLASS,
  '15+ Years': CONNECT_FILTERS_EXPERIENCE_FIFTEEN_PLUS_LABEL_CLASS,
};

const INDUSTRY_OPTIONS = ['Technology', 'Hospitality', 'Healthcare', 'Finance', 'Entertainment'] as const;

const CONNECT_FILTERS_INDUSTRY_ROW_CLASS_BY_OPTION: Record<
  (typeof INDUSTRY_OPTIONS)[number],
  string
> = {
  Technology: CONNECT_FILTERS_INDUSTRY_TECHNOLOGY_CLASS,
  Hospitality: CONNECT_FILTERS_INDUSTRY_HOSPITALITY_CLASS,
  Healthcare: CONNECT_FILTERS_INDUSTRY_HEALTHCARE_CLASS,
  Finance: CONNECT_FILTERS_INDUSTRY_FINANCE_CLASS,
  Entertainment: CONNECT_FILTERS_INDUSTRY_ENTERTAINMENT_CLASS,
};

const AVAILABILITY_OPTIONS = ['Instant', '1 week', '1 month', '2 months'] as const;

const CONNECT_FILTERS_AVAILABILITY_ROW_CLASS_BY_OPTION: Record<
  (typeof AVAILABILITY_OPTIONS)[number],
  string
> = {
  Instant: CONNECT_FILTERS_AVAILABILITY_INSTANT_CLASS,
  '1 week': CONNECT_FILTERS_AVAILABILITY_ONE_WEEK_CLASS,
  '1 month': CONNECT_FILTERS_AVAILABILITY_ONE_MONTH_CLASS,
  '2 months': CONNECT_FILTERS_AVAILABILITY_TWO_MONTHS_CLASS,
};

const MOCK_LIFTERS = [
  {
    id: '1',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '2',
    name: 'Myra Smith',
    role: 'Sr. PM, Google',
    match: 92,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/myra-smith-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    role: 'Sr. PM, Google',
    match: 91,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/akash-rai-avatar.png',
  },
] as const;

const PAGE_SIZE = 9;

function navIsActive(pathname: string, href: string) {
  if (href.startsWith('/dashboardsubscriptionuser#') || href.startsWith('/dashboardfreeuser#')) return false;
  if (href === '/dashboardsubscriptionuser') {
    return pathname === '/dashboardsubscriptionuser' || pathname === '/dashboardfreeuser';
  }
  if (href === '/dashboardrise') return pathname.startsWith('/dashboardrise') || pathname.startsWith('/roi');
  if (href === '/connect-lifter') {
    return pathname.startsWith('/connect') || pathname.startsWith('/lifter') || pathname.startsWith('/lifter-details');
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

function FilterCheckbox({
  label,
  checked,
  onChange,
  className,
  labelClassName,
  checkboxClassName,
  checkboxOnRight = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  labelClassName?: string;
  checkboxClassName?: string;
  checkboxOnRight?: boolean;
}) {
  const checkboxBaseClass = checkboxClassName
    ? checkboxClassName
    : 'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border';

  const labelTextClass =
    labelClassName ??
    'shrink-0 text-[14px] font-normal leading-[20px] text-[#9CA3AF] [font-family:var(--font-outfit)]';

  const checkbox = (
    <span
      className={[
        checkboxBaseClass,
        checked ? 'border-[#0B9BC1] bg-[#0B9BC1]' : 'border-[#4A5568] bg-transparent',
      ].join(' ')}
    >
      {checked && (
        <svg viewBox="0 0 12 12" className="h-3 w-3 text-white" aria-hidden>
          <path
            d="M2 6l2.5 2.5L10 3"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );

  return (
    <label
      className={[
        'flex cursor-pointer items-center whitespace-nowrap',
        checkboxOnRight ? 'w-full justify-between' : 'gap-3',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {!checkboxOnRight && checkbox}
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span className={labelTextClass}>{label}</span>
      {checkboxOnRight && checkbox}
    </label>
  );
}

function formatSliderTooltipPrice(value: number, useFullFormat = false): string {
  if (useFullFormat) {
    return `₹${value.toLocaleString('en-IN')}`;
  }
  if (value >= 1000) {
    const thousands = value / 1000;
    return Number.isInteger(thousands) ? `₹${thousands}K` : `₹${thousands.toFixed(1)}K`;
  }
  return `₹${value}`;
}

function PriceSliderTooltip({
  variant,
  leftPx,
  label,
}: {
  variant: 'min' | 'max';
  leftPx: number;
  label: string;
}) {
  const isMax = variant === 'max';

  return (
    <div
      className={
        isMax ? CONNECT_PRICE_SLIDER_TOOLTIP_MAX_WRAPPER_CLASS : CONNECT_PRICE_SLIDER_TOOLTIP_MIN_WRAPPER_CLASS
      }
      style={{ left: `${leftPx}px` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={isMax ? '/images/price-slider-tooltip-max.png' : '/images/price-slider-tooltip.png'}
        alt=""
        className={CONNECT_PRICE_SLIDER_TOOLTIP_IMAGE_CLASS}
        aria-hidden
      />
      <span
        className={
          isMax ? CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_CLASS : CONNECT_PRICE_SLIDER_TOOLTIP_MIN_TEXT_CLASS
        }
        style={isMax ? { left: `${CONNECT_PRICE_SLIDER_TOOLTIP_MAX_TEXT_OFFSET_PX}px` } : undefined}
      >
        {label}
      </span>
    </div>
  );
}

function PriceRangeSlider({
  min,
  max,
  valueMin,
  valueMax,
  onChange,
}: {
  min: number;
  max: number;
  valueMin: number;
  valueMax: number;
  onChange: (min: number, max: number) => void;
}) {
  const minPct = ((valueMin - min) / (max - min)) * 100;
  const maxPct = ((valueMax - min) / (max - min)) * 100;
  const fillLeftPx =
    CONNECT_PRICE_SLIDER_TRACK_LEFT_PX + (minPct / 100) * CONNECT_PRICE_SLIDER_TRACK_WIDTH_PX;
  const fillWidthPx = ((maxPct - minPct) / 100) * CONNECT_PRICE_SLIDER_TRACK_WIDTH_PX;
  const minThumbLeftPx =
    CONNECT_PRICE_SLIDER_THUMB_LEFT_MIN_PX + (minPct / 100) * CONNECT_PRICE_SLIDER_THUMB_TRAVEL_PX;
  const maxThumbLeftPx =
    CONNECT_PRICE_SLIDER_THUMB_LEFT_MIN_PX + (maxPct / 100) * CONNECT_PRICE_SLIDER_THUMB_TRAVEL_PX;
  const minTooltipLeftPx =
    minThumbLeftPx - (CONNECT_PRICE_SLIDER_TOOLTIP_MIN_WIDTH_PX - CONNECT_PRICE_SLIDER_THUMB_WIDTH_PX) / 2;
  const maxTooltipLeftPx = Math.max(
    CONNECT_PRICE_SLIDER_TOOLTIP_MAX_DEFAULT_LEFT_PX,
    maxThumbLeftPx + CONNECT_PRICE_SLIDER_THUMB_WIDTH_PX - CONNECT_PRICE_SLIDER_TOOLTIP_MAX_WIDTH_PX,
  );

  return (
    <div className="relative box-border h-[52px] w-[248px]">
      <div
        className="absolute box-border h-0 border-0 border-t-4 border-solid border-[#1D232B]"
        style={{
          left: `${CONNECT_PRICE_SLIDER_TRACK_LEFT_PX}px`,
          top: `${CONNECT_PRICE_SLIDER_TRACK_TOP_PX}px`,
          width: `${CONNECT_PRICE_SLIDER_TRACK_WIDTH_PX}px`,
        }}
        aria-hidden
      />
      <div
        className="absolute box-border h-0 border-0 border-t-4 border-solid border-[#16F3A2]"
        style={{
          left: `${fillLeftPx}px`,
          top: `${CONNECT_PRICE_SLIDER_TRACK_TOP_PX}px`,
          width: `${fillWidthPx}px`,
        }}
        aria-hidden
      />
      <PriceSliderTooltip
        variant="min"
        leftPx={minTooltipLeftPx}
        label={formatSliderTooltipPrice(valueMin)}
      />
      <PriceSliderTooltip
        variant="max"
        leftPx={maxTooltipLeftPx}
        label={
          valueMax >= max
            ? `${formatSliderTooltipPrice(valueMax, true)}+`
            : formatSliderTooltipPrice(valueMax, true)
        }
      />
      <div
        className={CONNECT_PRICE_SLIDER_THUMB_CLASS}
        style={{ left: `${minThumbLeftPx}px`, top: `${CONNECT_PRICE_SLIDER_THUMB_MIN_TOP_PX}px` }}
        aria-hidden
      />
      <div
        className={CONNECT_PRICE_SLIDER_THUMB_CLASS}
        style={{ left: `${maxThumbLeftPx}px`, top: `${CONNECT_PRICE_SLIDER_THUMB_MAX_TOP_PX}px` }}
        aria-hidden
      />
      <div
        className="absolute h-[16.324px]"
        style={{
          left: `${CONNECT_PRICE_SLIDER_THUMB_LEFT_MIN_PX}px`,
          top: `${CONNECT_PRICE_SLIDER_THUMB_MIN_TOP_PX}px`,
          width: `${CONNECT_PRICE_SLIDER_THUMB_TRAVEL_PX + CONNECT_PRICE_SLIDER_THUMB_WIDTH_PX}px`,
        }}
      >
        <input
          type="range"
          min={min}
          max={max}
          value={valueMin}
          onChange={(e) => onChange(Math.min(Number(e.target.value), valueMax - 100), valueMax)}
          className={CONNECT_PRICE_SLIDER_RANGE_THUMB_CLASS}
        />
        <input
          type="range"
          min={min}
          max={max}
          value={valueMax}
          onChange={(e) => onChange(valueMin, Math.max(Number(e.target.value), valueMin + 100))}
          className={CONNECT_PRICE_SLIDER_RANGE_THUMB_CLASS}
        />
      </div>
      <div className="absolute left-[8.87px] top-[44px] flex w-[230.635px] justify-between">
        <span className={CONNECT_PRICE_SLIDER_MIN_LABEL_CLASS}>₹{valueMin.toLocaleString('en-IN')}</span>
        <span className={CONNECT_PRICE_SLIDER_MAX_LABEL_CLASS}>
          ₹{valueMax >= max ? `${valueMax.toLocaleString('en-IN')}+` : valueMax.toLocaleString('en-IN')}
        </span>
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
          ? CONNECT_PAGINATION_ARROW_ICON_LEFT_CLASS
          : CONNECT_PAGINATION_ARROW_ICON_RIGHT_CLASS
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

function MatchBadge({ match, cardLayout }: { match: number; cardLayout?: boolean; className?: string }) {
  if (cardLayout) {
    return (
      <>
        <span className={CONNECT_LIFTER_MATCH_BADGE_CLASS}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/match-target-icon.png"
            alt=""
            className={CONNECT_LIFTER_MATCH_BADGE_ICON_CLASS}
            aria-hidden
          />
        </span>
        <span className={CONNECT_LIFTER_MATCH_BADGE_TEXT_CLASS}>{match}% Match</span>
      </>
    );
  }

  return (
    <span className="inline-flex h-[25px] items-center gap-1.5 rounded-[6px] border border-[#0D3D49] bg-[#0D3D49] px-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/match-target-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
      <span className="text-[14px] font-normal leading-[20px] text-[#C3C1C1] [font-family:var(--font-outfit)]">
        {match}% Match
      </span>
    </span>
  );
}

function LifterGridCard({
  lifter,
}: {
  lifter: (typeof MOCK_LIFTERS)[number];
}) {
  return (
    <article className={CONNECT_LIFTER_CARD_CLASS}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={lifter.avatar}
        alt={lifter.name}
        className={CONNECT_LIFTER_AVATAR_CLASS}
      />

      <h3 className={CONNECT_LIFTER_NAME_CLASS}>{lifter.name}</h3>

      <p className={CONNECT_LIFTER_ROLE_CLASS}>{lifter.role}</p>

      <MatchBadge match={lifter.match} cardLayout />

      <p className={CONNECT_LIFTER_BIO_CLASS}>{lifter.bio}</p>

      {lifter.skills.map((skill) => (
        <span
          key={skill}
          className={CONNECT_LIFTER_SKILL_TAG_CLASS_BY_NAME[skill] ?? CONNECT_LIFTER_SKILL_TAG_CLASS}
        >
          <span className={CONNECT_LIFTER_SKILL_TAG_TEXT_CLASS}>{skill}</span>
        </span>
      ))}

      <div className={CONNECT_LIFTER_CARD_DIVIDER_CLASS} aria-hidden />

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/rating-star-icon.png"
        alt=""
        className={CONNECT_LIFTER_RATING_STAR_CLASS}
        aria-hidden
      />
      <span className={CONNECT_LIFTER_RATING_TEXT_CLASS}>{lifter.rating}</span>
      <span className={CONNECT_LIFTER_SESSIONS_TEXT_CLASS}>{lifter.sessions} sessions</span>

      <Link href="/lifter-details" className={CONNECT_LIFTER_VIEW_PROFILE_CLASS}>
        <span className={CONNECT_LIFTER_VIEW_PROFILE_TEXT_CLASS}>View Profile</span>
      </Link>
      <Link href="/settings" className={CONNECT_LIFTER_BOOK_SESSION_CLASS}>
        <span className={CONNECT_LIFTER_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
      </Link>
    </article>
  );
}

export default function ConnectLifterPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'k. manjunath';

  const [activeTab, setActiveTab] = useState<'lifters' | 'risers'>('lifters');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortLowToHigh, setSortLowToHigh] = useState(false);
  const [sortHighToLow, setSortHighToLow] = useState(true);
  const [priceMin, setPriceMin] = useState(100);
  const [priceMax, setPriceMax] = useState(30100);
  const [experience, setExperience] = useState<Record<string, boolean>>({});
  const [industry, setIndustry] = useState<Record<string, boolean>>({});
  const [availability, setAvailability] = useState<Record<string, boolean>>({});

  const gridLifters = useMemo(() => {
    const base = [...MOCK_LIFTERS, ...MOCK_LIFTERS, ...MOCK_LIFTERS];
    const filtered = searchQuery.trim()
      ? base.filter(
          (l) =>
            l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.skills.some((s) => s.toLowerCase().includes(searchQuery.toLowerCase())),
        )
      : base;

    const sorted = [...filtered];
    if (sortHighToLow) sorted.sort((a, b) => b.rating - a.rating);
    else if (sortLowToHigh) sorted.sort((a, b) => a.rating - b.rating);

    return sorted.slice(0, PAGE_SIZE);
  }, [searchQuery, sortHighToLow, sortLowToHigh]);

  const handleSortLowToHigh = (checked: boolean) => {
    setSortLowToHigh(checked);
    if (checked) setSortHighToLow(false);
  };

  const handleSortHighToLow = (checked: boolean) => {
    setSortHighToLow(checked);
    if (checked) setSortLowToHigh(false);
  };

  return (
    <div className="relative mx-auto w-full max-w-[1502px]">
      {/* <div className={CONNECT_PAGE_BLUR_ORB_TOP_RIGHT_CLASS} aria-hidden />
      <div className={CONNECT_PAGE_BLUR_ORB_BOTTOM_RIGHT_CLASS} aria-hidden /> */}

      <header className="sticky top-0 z-40 relative -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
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

      <h1 className={CONNECT_PAGE_TITLE_CLASS}>Connect</h1>
      <p className={CONNECT_PAGE_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career
      </p>
      <nav aria-label="Breadcrumb" className={CONNECT_PAGE_BREADCRUMB_CLASS}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <span>Connect</span>
      </nav>

      <div className={CONNECT_TAB_TOGGLE_CLASS} role="tablist" aria-label="Connect tabs">
        <div
          className={`${CONNECT_TAB_ACTIVE_PILL_CLASS} ${activeTab === 'lifters' ? 'left-[11px]' : 'left-[140px]'}`}
          aria-hidden
        />
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lifters'}
          onClick={() => setActiveTab('lifters')}
          className={[
            CONNECT_TAB_LIFTERS_LABEL_CLASS,
            activeTab === 'lifters' ? 'text-[#1D1D1D]' : 'text-[#A6A6A6] hover:text-[#9CA3AF]',
          ].join(' ')}
        >
          Lifters
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'risers'}
          onClick={() => setActiveTab('risers')}
          className={[
            CONNECT_TAB_RISERS_LABEL_CLASS,
            activeTab === 'risers' ? 'text-[#1D1D1D]' : 'text-[#A6A6A6]',
          ].join(' ')}
        >
          Risers
        </button>
      </div>

      <div className={CONNECT_SEARCH_BAR_CLASS}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          className={CONNECT_SEARCH_ICON_CLASS}
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" />
          <path strokeLinecap="round" d="M20 20l-3-3" />
        </svg>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search risers or lifters..."
          className={CONNECT_SEARCH_INPUT_CLASS}
        />
      </div>

      <aside className={CONNECT_FILTERS_SIDEBAR_CLASS}>
        <h2 className={CONNECT_FILTERS_TITLE_CLASS}>Filters</h2>
        <h3 className={CONNECT_FILTERS_SORT_BY_RATING_CLASS}>Sort By Rating</h3>
        <div className={CONNECT_FILTERS_DIVIDER_CLASS} aria-hidden />
        <h3 className={CONNECT_FILTERS_SESSION_PRICE_RANGE_CLASS}>Session Price Range</h3>
        <div className={CONNECT_FILTERS_DIVIDER_SECOND_CLASS} aria-hidden />
        <h3 className={CONNECT_FILTERS_EXPERIENCE_CLASS}>Experience</h3>

        {EXPERIENCE_OPTIONS.map((opt) => (
          <FilterCheckbox
            key={opt}
            label={opt}
            checked={!!experience[opt]}
            onChange={(checked) => setExperience((prev) => ({ ...prev, [opt]: checked }))}
            className={CONNECT_FILTERS_EXPERIENCE_ROW_CLASS_BY_OPTION[opt]}
            checkboxClassName={CONNECT_FILTERS_EXPERIENCE_CHECKBOX_CLASS}
            labelClassName={CONNECT_FILTERS_EXPERIENCE_LABEL_CLASS_BY_OPTION[opt]}
          />
        ))}

        <div className="space-y-6 pt-[58px]">
          <div>
            <FilterCheckbox
              label="Low to High"
              checked={sortLowToHigh}
              onChange={handleSortLowToHigh}
              className={CONNECT_FILTERS_LOW_TO_HIGH_CLASS}
              checkboxClassName={CONNECT_FILTERS_LOW_TO_HIGH_CHECKBOX_CLASS}
              labelClassName={CONNECT_FILTERS_LOW_TO_HIGH_LABEL_CLASS}
            />
            <FilterCheckbox
              label="High to Low"
              checked={sortHighToLow}
              onChange={handleSortHighToLow}
              className={CONNECT_FILTERS_HIGH_TO_LOW_CLASS}
              checkboxClassName={CONNECT_FILTERS_HIGH_TO_LOW_CHECKBOX_CLASS}
              labelClassName={CONNECT_FILTERS_HIGH_TO_LOW_LABEL_CLASS}
            />
          </div>

          <div className="pt-[185px]">
            <PriceRangeSlider
              min={100}
              max={30100}
              valueMin={priceMin}
              valueMax={priceMax}
              onChange={(min, max) => {
                setPriceMin(min);
                setPriceMax(max);
              }}
            />
          </div>
        </div>

        <div className={CONNECT_FILTERS_DIVIDER_FOURTH_CLASS} aria-hidden />
        <h3 className={CONNECT_FILTERS_INDUSTRY_CLASS}>Industry</h3>

        {INDUSTRY_OPTIONS.map((opt) => (
          <FilterCheckbox
            key={opt}
            label={opt}
            checked={!!industry[opt]}
            onChange={(checked) => setIndustry((prev) => ({ ...prev, [opt]: checked }))}
            className={CONNECT_FILTERS_INDUSTRY_ROW_CLASS_BY_OPTION[opt]}
            checkboxClassName={CONNECT_FILTERS_INDUSTRY_CHECKBOX_CLASS}
            labelClassName={CONNECT_FILTERS_INDUSTRY_OPTION_LABEL_CLASS}
          />
        ))}

        <div className={CONNECT_FILTERS_DIVIDER_THIRD_CLASS} aria-hidden />
        <h3 className={CONNECT_FILTERS_AVAILABILITY_CLASS}>Availability</h3>

        {AVAILABILITY_OPTIONS.map((opt) => (
          <FilterCheckbox
            key={opt}
            label={opt}
            checked={!!availability[opt]}
            onChange={(checked) => setAvailability((prev) => ({ ...prev, [opt]: checked }))}
            className={CONNECT_FILTERS_AVAILABILITY_ROW_CLASS_BY_OPTION[opt]}
            checkboxClassName={CONNECT_FILTERS_AVAILABILITY_CHECKBOX_CLASS}
            labelClassName={CONNECT_FILTERS_AVAILABILITY_OPTION_LABEL_CLASS}
          />
        ))}

        <button type="button" className={CONNECT_FILTERS_APPLY_BUTTON_CLASS}>
          <span className={CONNECT_FILTERS_APPLY_BUTTON_TEXT_CLASS}>Apply Filters</span>
        </button>
      </aside>

      {activeTab === 'lifters' && (
        <>
          <h2 className={CONNECT_RECOMMENDED_LIFTERS_TITLE_CLASS}>Recommended Lifters</h2>
          <p className={CONNECT_RECOMMENDED_LIFTERS_SUBTITLE_CLASS}>
            Mentors matched to your career stage, skills and goals
          </p>
        </>
      )}

      <div className="relative mx-auto max-w-[1502px] px-[38px] pb-16 pt-[333px]">
        {/* <div className={CONNECT_PAGE_BLUR_ORB_GRID_LEFT_CLASS} aria-hidden /> */}

        <main className={CONNECT_LIFTER_GRID_MAIN_CLASS}>
            {activeTab === 'lifters' ? (
              <>
                <div className={CONNECT_LIFTER_GRID_CLASS}>
                  {gridLifters.map((lifter, index) => (
                    <LifterGridCard key={`${lifter.id}-${index}`} lifter={lifter} />
                  ))}
                </div>

                <nav className={CONNECT_PAGINATION_NAV_CLASS} aria-label="Pagination">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className={CONNECT_PAGINATION_ARROW_BUTTON_CLASS}
                    aria-label="Previous page"
                  >
                    <PaginationArrowIcon direction="left" />
                  </button>
                  {[1, 2, 3].map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={
                        currentPage === page
                          ? CONNECT_PAGINATION_PAGE_CURRENT_CLASS
                          : `${CONNECT_PAGINATION_PAGE_DEFAULT_CLASS} text-[14px] font-medium text-[#9CA3AF] [font-family:var(--font-outfit)]`
                      }
                    >
                      {currentPage === page ? (
                        <span className={CONNECT_PAGINATION_PAGE_CURRENT_TEXT_CLASS}>{page}</span>
                      ) : (
                        page
                      )}
                    </button>
                  ))}
                  <span className="px-1 text-[#6B7280]">…</span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => p + 1)}
                    className={CONNECT_PAGINATION_ARROW_BUTTON_CLASS}
                    aria-label="Next page"
                  >
                    <PaginationArrowIcon direction="right" />
                  </button>
                </nav>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-[20px] border border-[#1E2227] bg-[#11161D] py-24">
                <p className="text-[18px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Risers coming soon
                </p>
                <p className="mt-2 text-[14px] text-[#8E8E8E] [font-family:var(--font-outfit)]">
                  Connect with professionals at a similar career stage.
                </p>
              </div>
            )}
        </main>
      </div>
    </div>
  );
}
