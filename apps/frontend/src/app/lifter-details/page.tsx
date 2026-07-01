'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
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

const LIFTER_DETAILS_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_PAGE_SUBTITLE_CLASS =
  'absolute left-[41px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_PAGE_BREADCRUMB_CLASS =
  'absolute left-[1184px] top-[137px] z-10 box-border flex h-[20px] w-[216px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_HERO_CARD_CLASS =
  'absolute left-[41px] top-[228px] z-10 box-border h-[348px] w-[1359px] overflow-hidden rounded-[40px] bg-[linear-gradient(90deg,#011E28_0%,#00333D_100%)] opacity-100';

const LIFTER_DETAILS_HERO_AVATAR_CLASS =
  'absolute left-[115px] top-[272px] z-[11] box-border h-[258px] w-[365px] overflow-hidden rounded-[40px] bg-[#F5C518] opacity-100';

const LIFTER_DETAILS_HERO_AVATAR_IMAGE_CLASS =
  'h-full w-full object-cover object-top';

const LIFTER_DETAILS_HERO_INFO_PANEL_CLASS =
  'absolute left-[523px] top-[274px] z-[11] box-border h-[256px] w-[844px] rounded-[40px] bg-[#00000026] opacity-40 pointer-events-none';

const LIFTER_DETAILS_HERO_NAME_CLASS =
  'absolute left-[563px] top-[311px] z-[12] box-border flex h-[22px] w-[194px] items-center text-[30px] font-medium leading-[20px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_HERO_ROLE_CLASS =
  'absolute left-[563px] top-[344px] z-[12] box-border flex h-[22px] w-[214px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_HERO_COMPANY_LOGO_CLASS =
  'absolute left-[722px] top-[333px] z-[12] box-border h-[49px] w-[106px] object-contain opacity-100';

const LIFTER_DETAILS_HERO_MATCH_BADGE_CLASS =
  'absolute left-[563px] top-[380px] z-[12] box-border h-[30px] w-[126px] rounded-[7.2px] bg-[#0D3D49] opacity-100';

const LIFTER_DETAILS_HERO_MATCH_BADGE_ICON_CLASS =
  'absolute left-[572.6px] top-[383.6px] z-[12] box-border h-[21.6px] w-[21.6px] object-contain opacity-100';

const LIFTER_DETAILS_HERO_MATCH_BADGE_TEXT_CLASS =
  'absolute left-[596.6px] top-[382.4px] z-[12] box-border flex h-[25.2px] w-[82.8px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-[#C3C1C1] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_HERO_AVAILABILITY_CLASS =
  'absolute left-[563px] top-[419px] z-[12] box-border h-[91px] w-[402px] text-[16px] font-normal leading-[25px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_HERO_AVAILABILITY_SCHEDULE_CLASS = 'text-white';

const LIFTER_DETAILS_HERO_RATING_CLASS =
  'absolute left-[1184px] top-[318px] z-[12] box-border flex h-[21px] w-[27px] items-center text-[16px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_HERO_RATING_BG_CLASS =
  'absolute left-[1152px] top-[311px] z-[11] box-border h-[35px] w-[181px] rounded-[8.23px] bg-[#012228] opacity-100';

const LIFTER_DETAILS_HERO_RATING_STAR_CLASS =
  'absolute left-[1165px] top-[321.5px] z-[12] box-border h-[14px] w-[14px] object-contain opacity-100';

const LIFTER_DETAILS_HERO_RATING_DIVIDER_CLASS =
  'absolute left-[1220px] top-[319px] z-[13] box-border h-[20px] w-0 border-l-[0.5px] border-solid border-[#757373] opacity-100';

const LIFTER_DETAILS_HERO_SESSIONS_CLASS =
  'absolute left-[1233px] top-[318px] z-[12] box-border flex h-[21px] w-[93px] items-center text-[16px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_HERO_BOOK_SESSION_CLASS =
  'absolute left-[1152px] top-[445px] z-[12] box-border flex h-[44px] w-[181px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const LIFTER_DETAILS_HERO_BOOK_SESSION_TEXT_CLASS =
  'box-border flex h-[24px] w-[92px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCHED_SECTION_CLASS =
  'absolute left-[39px] top-[634px] z-[10] box-border h-[332px] w-[1365px] opacity-100';

const LIFTER_DETAILS_MATCHED_TITLE_CLASS =
  'absolute left-[3.01px] top-0 box-border flex h-[34px] w-[442.88px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCHED_SUBTITLE_CLASS =
  'absolute left-[2px] top-[36px] box-border flex h-[34px] w-[447.92px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_CARD_CLASS =
  'relative box-border h-[228px] w-[321px] shrink-0 rounded-[30px] border-[0.5px] border-solid border-[#1E2227] bg-[#11161D] p-5 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_MATCH_CARDS_ROW_CLASS =
  'absolute left-0 top-[104px] flex gap-[27px] opacity-100';

const LIFTER_DETAILS_MATCH_SQL_ICON_BG_CLASS =
  'absolute left-[30px] top-[31px] z-[1] box-border h-[65px] w-[65px] rounded-[20px] bg-[#433A57] opacity-100';

const LIFTER_DETAILS_MATCH_PM_ICON_BG_CLASS =
  'absolute left-[30px] top-[31px] z-[1] box-border h-[65px] w-[65px] rounded-[20px] bg-[#153C46] opacity-100';

const LIFTER_DETAILS_MATCH_CAREER_PATH_ICON_BG_CLASS =
  'absolute left-[30px] top-[31px] z-[1] box-border h-[65px] w-[65px] rounded-[20px] bg-[#311F20] opacity-100';

const LIFTER_DETAILS_MATCH_HIGH_IMPACT_ICON_BG_CLASS =
  'absolute left-[30px] top-[31px] z-[1] box-border h-[65px] w-[65px] rounded-[20px] bg-[#43442E] opacity-100';

const LIFTER_DETAILS_MATCH_SQL_ICON_CLASS =
  'absolute left-[49px] top-[50px] z-[2] box-border h-[27px] w-[27px] object-contain opacity-100';

const LIFTER_DETAILS_MATCH_CARD_ICON_CLASS = LIFTER_DETAILS_MATCH_SQL_ICON_CLASS;

const LIFTER_DETAILS_MATCH_SQL_TITLE_CLASS =
  'absolute left-[30px] top-[113px] z-[2] box-border flex h-[22px] w-[195px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_PM_TITLE_CLASS =
  'absolute left-[30px] top-[113px] z-[2] box-border flex h-[22px] w-[273px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_PM_DESCRIPTION_CLASS =
  'absolute left-[30px] top-[145px] z-[2] box-border h-[49px] w-[268px] text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_CAREER_PATH_TITLE_CLASS =
  'absolute left-[30px] top-[113px] z-[2] box-border flex h-[22px] w-[195px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_CAREER_PATH_DESCRIPTION_CLASS =
  'absolute left-[30px] top-[145px] z-[2] box-border h-[49px] w-[268px] text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_HIGH_IMPACT_TITLE_CLASS =
  'absolute left-[30px] top-[113px] z-[2] box-border flex h-[22px] w-[195px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_MATCH_HIGH_IMPACT_DESCRIPTION_CLASS =
  'absolute left-[30px] top-[145px] z-[2] box-border h-[49px] w-[268px] text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_ABOUT_SECTION_CLASS =
  'absolute left-[1px] top-[1024px] z-[9] box-border h-[460px] w-[1440px] bg-[#151C24] opacity-100';

const LIFTER_DETAILS_ABOUT_ARUN_CARD_CLASS =
  'absolute left-[43px] top-[1083px] z-[10] box-border h-[347px] w-[709px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-6 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_ABOUT_ARUN_TITLE_CLASS =
  'absolute left-[77.4px] top-[1116px] z-[11] box-border flex h-[34px] w-[368.34px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_ABOUT_ARUN_BIO_CLASS =
  'absolute left-[77px] top-[1156px] z-[11] box-border h-[79px] w-[623px] text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_ABOUT_ARUN_EXPERTISE_TITLE_CLASS =
  'absolute left-[77.4px] top-[1250px] z-[11] box-border flex h-[34px] w-[368.34px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_DATA_PM_EXPERT_TAG_BG_CLASS =
  'absolute left-[77px] top-[1297px] z-[11] box-border h-[32px] w-[134.4px] rounded-[7.68px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS =
  'box-border flex items-center justify-center text-center text-[14px] font-normal leading-[25.6px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_DATA_PM_EXPERT_TAG_TEXT_CLASS =
  'absolute left-[85.96px] top-[1298.56px] z-[12] h-[26.88px] w-[117.76px]';

const LIFTER_DETAILS_AB_TESTING_EXPERT_TAG_BG_CLASS =
  'absolute left-[225px] top-[1297px] z-[11] box-border h-[32px] w-[146px] rounded-[7.68px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_AB_TESTING_EXPERT_TAG_TEXT_CLASS =
  'absolute left-[225px] top-[1297px] z-[12] flex h-[32px] w-[146px] items-center justify-center';

const LIFTER_DETAILS_EXPERTISE_TAG_BG_BASE_CLASS =
  'absolute top-[1297px] z-[11] box-border h-[32px] w-[134.4px] rounded-[7.68px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_SQL_EXPERT_TAG_BG_CLASS = `${LIFTER_DETAILS_EXPERTISE_TAG_BG_BASE_CLASS} left-[385px]`;

const LIFTER_DETAILS_CAREER_TRANSITIONS_TAG_BG_CLASS =
  'absolute left-[533px] top-[1297px] z-[11] box-border h-[32px] w-[149px] rounded-[7.68px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_INTERVIEW_PREP_TAG_BG_CLASS =
  'absolute left-[77px] top-[1346px] z-[11] box-border h-[32px] w-[178px] rounded-[7.68px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_EXPERTISE_TAG_TEXT_BOX_CLASS =
  'absolute top-[1297px] z-[12] flex h-[32px] w-[134.4px] items-center justify-center';

const LIFTER_DETAILS_SQL_EXPERT_TAG_TEXT_CLASS = `${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_BOX_CLASS} left-[385px]`;
const LIFTER_DETAILS_CAREER_TRANSITIONS_TAG_TEXT_CLASS =
  'absolute left-[533px] top-[1297px] z-[12] flex h-[32px] w-[149px] items-center justify-center';
const LIFTER_DETAILS_INTERVIEW_PREP_TAG_TEXT_CLASS =
  'absolute left-[77px] top-[1346px] z-[12] flex h-[32px] w-[178px] items-center justify-center';

const LIFTER_DETAILS_SUCCESS_STORIES_CARD_CLASS =
  'absolute left-[790px] top-[1083px] z-[10] box-border h-[347px] w-[611px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_SUCCESS_STORIES_TITLE_CLASS =
  'absolute left-[826px] top-[1116px] z-[11] box-border flex h-[34px] w-[252px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_CLASS =
  'absolute left-[1265px] top-[1116px] z-[12] box-border flex h-[34px] w-[103px] items-center gap-2 border-0 bg-transparent p-0 text-[20px] font-medium leading-[20px] tracking-normal text-[#006A62] opacity-100 [font-family:var(--font-outfit)] hover:opacity-80';

const LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_TEXT_CLASS =
  'flex h-[34px] shrink-0 items-center';

const LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_ARROW_CLASS =
  'box-border h-[20px] w-[20.176599502563477px] shrink-0 object-contain opacity-100';

const LIFTER_DETAILS_SUCCESS_STORY_PRIYA_NAME_CLASS =
  'absolute left-[882px] top-[1176px] z-[12] box-border flex h-[34px] w-[252px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SUCCESS_STORY_PRIYA_AVATAR_CLASS =
  'absolute left-[826px] top-[1182px] z-[12] box-border h-[46px] w-[46px] shrink-0 rounded-full object-cover opacity-100';

const LIFTER_DETAILS_SUCCESS_STORY_PRIYA_ROLE_CLASS =
  'absolute left-[882px] top-[1211px] z-[12] box-border flex h-[17px] w-[154px] items-center text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORY_PRIYA_QUOTE_CLASS =
  'absolute left-[826px] top-[1246px] z-[12] box-border block w-[556px] text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORY_PRIYA_RATING_CLASS =
  'absolute left-[1294px] top-[1185px] z-[12] box-border h-[14px] w-[71px] object-contain opacity-100';

const LIFTER_DETAILS_SUCCESS_STORIES_DIVIDER_CLASS =
  'absolute left-[826px] top-[1284px] z-[12] box-border h-0 w-[542px] border-t-[0.5px] border-solid border-[#494949] opacity-100';

const LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_NAME_CLASS =
  'absolute left-[882px] top-[1305px] z-[12] box-border flex h-[34px] w-[252px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_AVATAR_CLASS =
  'absolute left-[826px] top-[1311px] z-[12] box-border h-[46px] w-[46px] shrink-0 rounded-full object-cover opacity-100';

const LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_ROLE_CLASS =
  'absolute left-[882px] top-[1340px] z-[12] box-border flex h-[17px] w-[154px] items-center text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_QUOTE_CLASS =
  'absolute left-[826px] top-[1375px] z-[12] box-border flex h-[17px] w-[556px] items-center text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_RATING_CLASS =
  'absolute left-[1294px] top-[1314px] z-[12] box-border h-[14px] w-[71px] object-contain opacity-100';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-50 box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_PANEL_CLASS =
  'absolute left-[430px] top-[180px] z-[1] box-border max-h-[calc(100%-200px)] w-[580px] max-w-[calc(100%-48px)] overflow-y-auto rounded-[28px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-8 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_TITLE_CLASS =
  'mb-6 text-[22px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORIES_LIST_CLASS =
  'box-border flex w-full flex-col gap-[16px] opacity-100';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_NAME_CLASS =
  'text-[18px] font-normal leading-[20px] text-[#DDDDDD] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_ROLE_CLASS =
  'mt-1 text-[13px] font-normal leading-[20px] text-[#9A9898] [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_QUOTE_CLASS =
  'text-[13px] font-normal leading-[20px] text-[#9A9898] [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_PRIYA_QUOTE_CLASS =
  'block w-full text-[13px] font-normal leading-[20px] text-[#9A9898] [font-family:var(--font-plus-jakarta-sans)]';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_RATING_CLASS =
  'h-[12px] w-[64px] shrink-0 object-contain';

const LIFTER_DETAILS_SUCCESS_STORIES_MODAL_DIVIDER_CLASS =
  'box-border h-0 w-full border-t-[0.5px] border-solid border-[#494949] opacity-100';

const LIFTER_DETAILS_SESSIONS_OFFERINGS_TITLE_CLASS =
  'absolute left-[42.01px] top-[1537px] z-[11] box-border flex h-[34px] w-[442.88px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSIONS_OFFERINGS_SUBTITLE_CLASS =
  'absolute left-[41px] top-[1573px] z-[11] box-border flex h-[34px] w-[447.92px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSIONS_CARDS_ROW_CLASS =
  'absolute left-[16px] top-[1622px] z-[10] box-border h-[371px] w-[1382px] opacity-100';

const LIFTER_DETAILS_SESSION_CARD_CLASS =
  'group relative box-border h-[330px] w-[321px] shrink-0 cursor-pointer rounded-[30px] border-[0.5px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_15px_0px_#00000014] transition-[background-color,background-image,height,box-shadow] duration-200 ease-in-out hover:h-[328px] hover:border-[#1E2227] hover:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#052E1F_101.2%)] hover:shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_SESSION_TITLE_CLASS =
  'absolute left-[20px] top-[38px] z-[1] box-border flex h-[25px] w-[269px] items-center text-[20px] font-medium leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SKILL_BUILDING_TAG_TEXT_CLASS =
  'absolute left-[27px] top-[75px] z-[1] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#2BCCC9] opacity-100 transition-colors duration-200 group-hover:text-[#36A48C] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_STRATEGY_TAG_TEXT_CLASS =
  'absolute left-[25px] top-[75px] z-[1] box-border flex h-[21px] w-[65.71px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#E5BEFB] opacity-100 transition-colors duration-200 group-hover:text-[#36A48C] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_REVIEW_TAG_TEXT_CLASS =
  'absolute left-[25px] top-[75px] z-[1] box-border flex h-[21px] w-[65.71px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#FFD063] opacity-100 transition-colors duration-200 group-hover:text-[#36A48C] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSION_INTERVIEW_PREP_TAG_TEXT_CLASS =
  'absolute left-[27px] top-[75px] z-[1] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#5BACDE] opacity-100 transition-colors duration-200 group-hover:text-[#36A48C] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SKILL_BUILDING_TAG_BG_CLASS =
  'absolute left-[20px] top-[73px] z-[0] box-border h-[25px] w-[105px] rounded-[6px] bg-[#1B3843] opacity-100 transition-colors duration-200 group-hover:bg-[#1B3843]';

const LIFTER_DETAILS_STRATEGY_TAG_BG_CLASS =
  'absolute left-[20px] top-[73px] z-[0] box-border h-[25px] w-[75px] rounded-[6px] bg-[#261D48] opacity-100 transition-colors duration-200 group-hover:bg-[#1B3843]';

const LIFTER_DETAILS_CAREER_GUIDANCE_TAG_BG_CLASS =
  'absolute left-[20px] top-[73px] z-[0] box-border h-[25px] w-[75px] rounded-[6px] bg-[#3D2F1C] opacity-100 transition-colors duration-200 group-hover:bg-[#1B3843]';

const LIFTER_DETAILS_SESSION_INTERVIEW_PREP_TAG_BG_CLASS =
  'absolute left-[20px] top-[73px] z-[0] box-border h-[25px] w-[105px] rounded-[6px] bg-[#153149] opacity-100 transition-colors duration-200 group-hover:bg-[#1B3843]';

const LIFTER_DETAILS_SESSION_BOOK_SESSION_CLASS =
  'absolute left-[18px] top-[241px] z-[1] box-border inline-flex h-[44px] w-[283px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-colors duration-200 group-hover:bg-white';

const LIFTER_DETAILS_SESSION_BOOK_SESSION_TEXT_CLASS =
  'box-border flex h-[24px] w-[92px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-white opacity-100 transition-colors duration-200 group-hover:text-[#1D1D1D] [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSION_PRICE_BG_CLASS =
  'absolute left-[17px] top-[179px] z-[0] box-border h-[28px] w-[71px] rounded-[6px] bg-[#1D232B] opacity-100';

const LIFTER_DETAILS_SESSION_PRICE_CLASS =
  'absolute left-[228px] top-[182px] z-[1] box-border flex h-[21px] w-[76px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSION_RATING_CLASS =
  'absolute left-[49px] top-[182px] z-[1] box-border flex h-[21px] w-[27px] items-center text-[16px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_SESSION_RATING_STAR_CLASS =
  'absolute left-[30px] top-[185.5px] z-[1] box-border h-[14px] w-[14px] object-contain opacity-100';

const LIFTER_DETAILS_SESSION_DIVIDER_CLASS =
  'absolute left-[17px] top-[159px] z-[1] box-border h-0 w-[286px] border-0 border-t-[0.5px] border-solid border-[#494949] opacity-100';

const LIFTER_DETAILS_SESSION_DURATION_CLASS =
  'absolute left-[39px] top-[120px] z-[1] box-border flex h-[21px] w-[59px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 transition-colors duration-200 group-hover:text-white [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSION_CLOCK_ICON_CLASS =
  'absolute left-[20px] top-[124px] z-[1] box-border h-[13px] w-[13px] object-contain opacity-100 transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert';

const LIFTER_DETAILS_SESSION_VIDEO_MEET_CLASS =
  'absolute left-[138px] top-[120px] z-[1] box-border flex h-[21px] w-[121px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 transition-colors duration-200 group-hover:text-white [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_SESSION_VIDEO_CAMERA_ICON_CLASS =
  'absolute left-[111px] top-[122px] z-[1] box-border h-[18px] w-[18px] object-contain opacity-100 transition-[filter] duration-200 group-hover:brightness-0 group-hover:invert';

const LIFTER_DETAILS_FIRST_SESSION_CARD_CLASS =
  'absolute left-[23px] top-[19px] z-[1]';

const LIFTER_DETAILS_REMAINING_SESSIONS_ROW_CLASS =
  'absolute left-[369px] top-[19px] z-[1] flex gap-[25px]';

const LIFTER_DETAILS_CAREER_JOURNEY_CARD_CLASS =
  'absolute left-[40px] top-[2046px] z-[10] box-border h-[596px] w-[650px] rounded-[40px] border-[1px] border-solid border-[#FFFFFF1A] opacity-100';

const LIFTER_DETAILS_CAREER_JOURNEY_CARD_INNER_CLASS =
  'relative h-full w-full overflow-hidden rounded-[40px] bg-[#11161D] bg-[url(/images/career-journey-grid.png)] bg-cover bg-center';

const LIFTER_DETAILS_CAREER_JOURNEY_TITLE_CLASS =
  'absolute left-[48px] top-[28px] z-[1] box-border flex h-[34px] w-[442.88px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_TITLE_CLASS =
  'absolute left-[117px] top-[99px] z-[1] box-border flex h-[22px] w-[166px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_WRAPPER_CLASS =
  'absolute left-[48px] top-[104px] z-[1] box-border flex h-[54.43px] w-[54.43px] items-center justify-center opacity-100';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_BG_CLASS =
  'absolute inset-0 rounded-full bg-[#1D3237] opacity-100';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_MARK_CLASS =
  'relative z-[1] box-border h-[19.8159px] w-[23.7782px] object-contain opacity-100 mix-blend-lighten';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_PERIOD_CLASS =
  'absolute left-[296px] top-[101px] z-[1] box-border flex h-[22px] w-[66px] items-center text-[14px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_DESCRIPTION_CLASS =
  'absolute left-[117px] top-[132px] z-[1] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-normal text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_TITLE_CLASS =
  'absolute left-[117px] top-[199px] z-[1] box-border flex h-[22px] w-[166px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_WRAPPER_CLASS =
  'absolute left-[48px] top-[145px] z-[1] box-border flex h-[54.4302px] w-[54.4302px] items-center justify-center opacity-100';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_BG_CLASS =
  'absolute inset-0 h-full w-full object-contain opacity-100';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_MARK_CLASS =
  'relative z-[1] box-border h-[24px] w-[24px] object-contain opacity-100';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_PERIOD_CLASS =
  'absolute left-[245px] top-[201px] z-[1] box-border flex h-[22px] w-[66px] items-center text-[14px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_CAREER_DATA_ANALYST_DESCRIPTION_CLASS =
  'absolute left-[117px] top-[232px] z-[1] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-normal text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_TITLE_CLASS =
  'absolute left-[117px] top-[299px] z-[1] box-border flex h-[22px] w-[166px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_WRAPPER_CLASS =
  'absolute left-[48px] top-[194px] z-[2] box-border flex h-[54.4302px] w-[54.4302px] items-center justify-center opacity-100';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_BG_CLASS =
  'absolute inset-0 h-full w-full object-contain opacity-100';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_MARK_CLASS =
  'relative z-[2] box-border h-[24px] w-[24px] object-contain opacity-100 mix-blend-lighten';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_PERIOD_CLASS =
  'absolute left-[250px] top-[301px] z-[1] box-border flex h-[22px] w-[66px] items-center text-[14px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_CAREER_ASSOCIATE_PM_DESCRIPTION_CLASS =
  'absolute left-[117px] top-[332px] z-[1] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-normal text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_TITLE_CLASS =
  'absolute left-[117px] top-[399px] z-[1] box-border flex h-[22px] w-[166px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_WRAPPER_CLASS =
  'absolute left-[48px] top-[240px] z-[1] box-border flex h-[54.4302px] w-[54.4302px] items-center justify-center opacity-100';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_BG_CLASS =
  'absolute inset-0 h-full w-full object-contain opacity-100';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_MARK_CLASS =
  'relative z-[1] box-border h-[24px] w-[24px] object-contain opacity-100 mix-blend-lighten';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_PERIOD_CLASS =
  'absolute left-[285px] top-[401px] z-[1] box-border flex h-[22px] w-[66px] items-center text-[14px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_DESCRIPTION_CLASS =
  'absolute left-[117px] top-[432px] z-[1] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-normal text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_WRAPPER_CLASS =
  'absolute left-[48px] top-[282px] z-[1] box-border flex h-[54.43px] w-[54.43px] items-center justify-center opacity-100';

const LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_BG_CLASS =
  'absolute inset-0 rounded-full bg-[#1D3237] opacity-100';

const LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_MARK_CLASS =
  'relative z-[1] box-border h-[24px] w-[24px] object-contain opacity-100';

const LIFTER_DETAILS_CAREER_SENIOR_PM_TITLE_CLASS =
  'absolute left-[117px] top-[499px] z-[1] box-border flex h-[22px] w-[166px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_SENIOR_PM_PERIOD_CLASS =
  'absolute left-[220px] top-[501px] z-[1] box-border flex h-[22px] w-[94px] items-center text-[14px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_CAREER_SENIOR_PM_DESCRIPTION_CLASS =
  'absolute left-[117px] top-[532px] z-[1] box-border flex h-[19px] w-[496px] items-center text-[16px] font-light leading-[20px] tracking-normal text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_CAREER_TIMELINE_CONNECTOR_CLASS =
  'absolute left-[100px] z-[11] box-border h-[34px] w-[34px] opacity-100';

const LIFTER_DETAILS_CAREER_TIMELINE_CONNECTOR_TOPS = [2208, 2307, 2406, 2505] as const;

const LIFTER_DETAILS_INSIGHTS_CARD_CLASS =
  'absolute left-[754px] top-[2046px] z-[10] box-border h-[596px] w-[650px] rounded-[40px] border border-solid border-[#FFFFFF1A] bg-[#11161D] opacity-100';

const LIFTER_DETAILS_LATEST_INSIGHTS_TITLE_CLASS =
  'absolute left-[802px] top-[2074px] z-[11] box-border flex h-[34px] w-[442.88px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_INSIGHT_ITEMS_STACK_CLASS =
  'absolute left-[48px] top-[82px] z-[11] flex flex-col gap-10';

const LIFTER_DETAILS_INSIGHT_ITEM_CARD_CLASS =
  'relative box-border h-[128px] w-[565px] shrink-0 rounded-[30px] border-[0.5px] border-solid border-[#4F4F4F] bg-[linear-gradient(90deg,#30414E_0%,#121C24_100%)] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const LIFTER_DETAILS_INSIGHT_TITLE_CLASS =
  'absolute left-[34px] top-[21px] z-[1] box-border flex h-[49px] w-[288px] items-center text-[20px] font-medium leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_THIRD_INSIGHT_TITLE_CLASS =
  'absolute left-[34px] top-[21px] z-[1] box-border flex h-[49px] w-[288px] items-center text-[20px] font-semibold leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_INSIGHT_READ_TIME_CLASS =
  'absolute left-[34px] top-[76px] z-[1] box-border flex h-[29px] w-[134px] items-center text-[16px] font-medium leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const LIFTER_DETAILS_INSIGHT_LIKES_CLASS =
  'absolute left-[513px] top-[19px] z-[1] box-border flex h-[29px] w-[25px] items-center text-[14px] font-medium leading-[20px] tracking-normal text-[#D5D5D5] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_INSIGHT_HEART_ICON_WRAPPER_CLASS =
  'absolute left-[496px] top-[28px] z-[1] box-border h-[13px] w-[13px] opacity-100';

const LIFTER_DETAILS_INSIGHT_HEART_ICON_MARK_CLASS =
  'absolute inset-0 box-border h-full w-full text-[#FD5050] opacity-100';

const LIFTER_DETAILS_INSIGHT_READ_INSIGHT_TEXT_CLASS =
  'box-border flex h-[24px] w-[88px] shrink-0 items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-[#FDFFFF] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_DETAILS_INSIGHT_READ_INSIGHT_BUTTON_CLASS =
  'absolute left-[421px] top-[69px] z-[1] box-border inline-flex h-[34px] w-[117px] items-center justify-center gap-2 rounded-[12px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const LIFTER_DETAILS_INSIGHT_ACTION_BUTTON_CLASS =
  'absolute left-[377px] top-[69px] z-[1] box-border inline-flex h-[34px] w-[34px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] opacity-100 transition-opacity hover:opacity-90';

const LIFTER_DETAILS_INSIGHT_BOOKMARK_ICON_CLASS =
  'absolute left-[10px] top-[9px] box-border h-[15.564054489135742px] w-[12.833334922790527px] object-contain opacity-100 brightness-0 invert';

const LIFTER_DETAILS_MATCH_SQL_DESCRIPTION_CLASS =
  'absolute left-[30px] top-[145px] z-[2] box-border h-[49px] w-[268px] text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const MATCH_REASONS = [
  {
    title: 'Strong SQL Expertise',
    description: 'You are building SQL skills, and Arun is an expert SQL instructor',
    iconBg: 'bg-[#6B4EFF]',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
        <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
      </svg>
    ),
  },
  {
    title: 'Product Management Journey',
    description: 'Successfully transitioned from engineering to product leadership',
    iconBg: 'bg-[#0B9BC1]',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" />
      </svg>
    ),
  },
  {
    title: 'Similar Career Path',
    description: 'Your trajectory aligns with Arun\u2019s experience and career progression',
    iconBg: 'bg-[#E85D5D]',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v10M9 10h6M9 14h6" />
      </svg>
    ),
  },
  {
    title: 'High Impact Sessions',
    description: '92% of similar risers rated sessions with Arun as “highly valuable”',
    iconBg: 'bg-[#D4A72C]',
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    ),
  },
] as const;

const EXPERTISE_TAGS = [
  'Data PM Expert',
  'A/B Testing Expert',
  'SQL Expert',
  'Career Transitions',
  'Interview Preparation',
] as const;

const SUCCESS_STORIES = [
  {
    name: 'Priya Sharma',
    role: 'Software Engineer',
    quote:
      '\u201CArun\u2019s guidance on product thinking and SQL was a real game changer for me.\u201D',
    avatar: '/images/myra-smith-avatar.png',
    rating: 4,
  },
  {
    name: 'Michael Smith',
    role: 'Software Engineer',
    quote:
      '\u201CThe mock interviews and feedbacks helped me crack multiple interviews\u201D',
    avatar: '/images/akash-rai-avatar.png',
    rating: 4,
  },
] as const;

const ALL_SUCCESS_STORIES = [
  SUCCESS_STORIES[0],
  SUCCESS_STORIES[1],
  SUCCESS_STORIES[1],
  SUCCESS_STORIES[1],
] as const;

const SESSIONS = [
  { title: 'SQLs for PMs Bootcamp', tag: 'Skill Building', price: 1500 },
  { title: 'Career Strategy Session', tag: 'Strategy', price: 1500 },
  { title: 'Resume + Portfolio', tag: 'Review', price: 1500 },
  { title: 'Mock PM Interview', tag: 'Interview Prep', price: 1500 },
] as const;

const INSIGHTS = [
  { title: '5 PM Interview mistakes (and how to avoid them)', readTime: '5 min read', likes: 100 },
  { title: 'How I moved from Engineering to Product Management', readTime: '10 min read', likes: 100 },
  { title: 'Roadmap to become a Senior PM in 2026', readTime: '5 min read', likes: 100 },
] as const;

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

function StarRating({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
          <path
            d="M8 1.5l1.76 3.57 3.94.57-2.85 2.78.67 3.92L8 10.67l-3.52 1.85.67-3.92-2.85-2.78 3.94-.57L8 1.5z"
            className={i < count ? 'fill-[#D4A72C]' : 'fill-none stroke-[#D4A72C]'}
            strokeWidth={i < count ? 0 : 1}
          />
        </svg>
      ))}
    </span>
  );
}

function SessionOfferingCard({
  session,
  className,
}: {
  session: (typeof SESSIONS)[number];
  className: string;
}) {
  return (
    <article className={className}>
      {session.tag === 'Skill Building' && (
        <span className={LIFTER_DETAILS_SKILL_BUILDING_TAG_BG_CLASS} aria-hidden />
      )}
      {session.tag === 'Strategy' && (
        <span className={LIFTER_DETAILS_STRATEGY_TAG_BG_CLASS} aria-hidden />
      )}
      {session.tag === 'Review' && (
        <span className={LIFTER_DETAILS_CAREER_GUIDANCE_TAG_BG_CLASS} aria-hidden />
      )}
      {session.tag === 'Interview Prep' && (
        <span className={LIFTER_DETAILS_SESSION_INTERVIEW_PREP_TAG_BG_CLASS} aria-hidden />
      )}
      {session.tag === 'Skill Building' ? (
        <span className={LIFTER_DETAILS_SKILL_BUILDING_TAG_TEXT_CLASS}>Skill Building</span>
      ) : session.tag === 'Strategy' ? (
        <span className={LIFTER_DETAILS_STRATEGY_TAG_TEXT_CLASS}>Strategy</span>
      ) : session.tag === 'Interview Prep' ? (
        <span className={LIFTER_DETAILS_SESSION_INTERVIEW_PREP_TAG_TEXT_CLASS}>Interview Prep</span>
      ) : (
        <span className={LIFTER_DETAILS_REVIEW_TAG_TEXT_CLASS}>Review</span>
      )}
      <h3 className={LIFTER_DETAILS_SESSION_TITLE_CLASS}>{session.title}</h3>
      <div className={LIFTER_DETAILS_SESSION_DIVIDER_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/clock-icon.png"
        alt=""
        className={LIFTER_DETAILS_SESSION_CLOCK_ICON_CLASS}
        aria-hidden
      />
      <p className={LIFTER_DETAILS_SESSION_DURATION_CLASS}>60 mins</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/video-camera-icon.png"
        alt=""
        className={LIFTER_DETAILS_SESSION_VIDEO_CAMERA_ICON_CLASS}
        aria-hidden
      />
      <p className={LIFTER_DETAILS_SESSION_VIDEO_MEET_CLASS}>Video Meet</p>
      <span className={LIFTER_DETAILS_SESSION_PRICE_BG_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/rating-star-icon.png"
        alt=""
        className={LIFTER_DETAILS_SESSION_RATING_STAR_CLASS}
        aria-hidden
      />
      <span className={LIFTER_DETAILS_SESSION_RATING_CLASS}>4.8</span>
      <p className={LIFTER_DETAILS_SESSION_PRICE_CLASS}>Rs. {session.price}</p>
      <Link href="/book-session" className={LIFTER_DETAILS_SESSION_BOOK_SESSION_CLASS}>
        <span className={LIFTER_DETAILS_SESSION_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
      </Link>
    </article>
  );
}

function SuccessStoriesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="success-stories-modal-title"
      onClick={onClose}
    >
      <div
        className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_PANEL_CLASS}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="success-stories-modal-title" className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_TITLE_CLASS}>
          Riser&apos;s Success Stories
        </h2>
        <div className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORIES_LIST_CLASS}>
          {ALL_SUCCESS_STORIES.map((story, index) => (
            <article key={`${story.name}-${index}`} className="box-border flex w-full shrink-0 flex-col gap-2">
              <div className="flex items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={story.avatar}
                  alt={story.name}
                  className="h-[40px] w-[40px] shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0 flex flex-1 items-start justify-between gap-4">
                  <div>
                    <p className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_NAME_CLASS}>{story.name}</p>
                    <p className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_ROLE_CLASS}>{story.role}</p>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/success-story-rating-stars.png"
                    alt="4 out of 5 stars"
                    className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_RATING_CLASS}
                  />
                </div>
              </div>
              <p
                className={
                  story.name === 'Priya Sharma'
                    ? LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_PRIYA_QUOTE_CLASS
                    : LIFTER_DETAILS_SUCCESS_STORIES_MODAL_STORY_QUOTE_CLASS
                }
              >
                {story.quote}
              </p>
              {index < ALL_SUCCESS_STORIES.length - 1 ? (
                <div className={LIFTER_DETAILS_SUCCESS_STORIES_MODAL_DIVIDER_CLASS} aria-hidden />
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LifterDetailsPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'k. manjunath';
  const [isSuccessStoriesModalOpen, setIsSuccessStoriesModalOpen] = useState(false);

  useEffect(() => {
    if (!isSuccessStoriesModalOpen) return;

    window.scrollTo({ top: 0, behavior: 'instant' });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSuccessStoriesModalOpen(false);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSuccessStoriesModalOpen]);

  return (
    <div className="relative mx-auto min-h-[2720px] w-full max-w-[1502px] pb-16">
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

      <h1 className={LIFTER_DETAILS_PAGE_TITLE_CLASS}>Lifter Details</h1>
      <p className={LIFTER_DETAILS_PAGE_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career
      </p>
      <nav aria-label="Breadcrumb" className={LIFTER_DETAILS_PAGE_BREADCRUMB_CLASS}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/connect-lifter" className="hover:opacity-80">
          Connect
        </Link>
      </nav>

      <section className={LIFTER_DETAILS_HERO_CARD_CLASS} aria-hidden />

      <div className={LIFTER_DETAILS_HERO_INFO_PANEL_CLASS} aria-hidden />

      <h2 className={LIFTER_DETAILS_HERO_NAME_CLASS}>Arun Kumar</h2>
      <p className={LIFTER_DETAILS_HERO_ROLE_CLASS}>Senior Product Manager,</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/google-logo.png"
        alt="Google"
        className={LIFTER_DETAILS_HERO_COMPANY_LOGO_CLASS}
      />

      <div className={LIFTER_DETAILS_HERO_MATCH_BADGE_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/match-target-icon.png" alt="" className={LIFTER_DETAILS_HERO_MATCH_BADGE_ICON_CLASS} aria-hidden />
      <span className={LIFTER_DETAILS_HERO_MATCH_BADGE_TEXT_CLASS}>94% Match</span>

      <div className={LIFTER_DETAILS_HERO_AVAILABILITY_CLASS}>
        <p>Availability:</p>
        <p className={LIFTER_DETAILS_HERO_AVAILABILITY_SCHEDULE_CLASS}>Mon to Fri | 10 am-9 pm</p>
        <p className={LIFTER_DETAILS_HERO_AVAILABILITY_SCHEDULE_CLASS}>Saturdays &amp; Sundays | 12 pm-4 pm</p>
      </div>

      <Link href="/book-session" className={LIFTER_DETAILS_HERO_BOOK_SESSION_CLASS}>
        <span className={LIFTER_DETAILS_HERO_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
      </Link>

      <div className={LIFTER_DETAILS_HERO_RATING_BG_CLASS} aria-hidden />

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/rating-star-icon.png" alt="" className={LIFTER_DETAILS_HERO_RATING_STAR_CLASS} aria-hidden />
      <span className={LIFTER_DETAILS_HERO_RATING_CLASS}>4.8</span>
      <div className={LIFTER_DETAILS_HERO_RATING_DIVIDER_CLASS} aria-hidden />
      <span className={LIFTER_DETAILS_HERO_SESSIONS_CLASS}>130 sessions</span>

      <div className={LIFTER_DETAILS_HERO_AVATAR_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/arun-kumar-avatar.png"
          alt="Arun Kumar"
          className={LIFTER_DETAILS_HERO_AVATAR_IMAGE_CLASS}
        />
      </div>

      <div className={LIFTER_DETAILS_MATCHED_SECTION_CLASS}>
        <h2 className={LIFTER_DETAILS_MATCHED_TITLE_CLASS}>Why you are matched</h2>
        <p className={LIFTER_DETAILS_MATCHED_SUBTITLE_CLASS}>
          Here&apos;s why Arun is a great match for your journey
        </p>

        <div className={LIFTER_DETAILS_MATCH_CARDS_ROW_CLASS}>
          {MATCH_REASONS.map((item) => (
            <article key={item.title} className={LIFTER_DETAILS_MATCH_CARD_CLASS}>
            {item.title === 'Strong SQL Expertise' ? (
              <>
                <div className={LIFTER_DETAILS_MATCH_SQL_ICON_BG_CLASS} aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/display-code-icon.png"
                  alt=""
                  className={LIFTER_DETAILS_MATCH_SQL_ICON_CLASS}
                  aria-hidden
                />
                <h3 className={LIFTER_DETAILS_MATCH_SQL_TITLE_CLASS}>{item.title}</h3>
                <p className={LIFTER_DETAILS_MATCH_SQL_DESCRIPTION_CLASS}>{item.description}</p>
              </>
            ) : item.title === 'Product Management Journey' ? (
              <>
                <div className={LIFTER_DETAILS_MATCH_PM_ICON_BG_CLASS} aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/product-management-icon.png"
                  alt=""
                  className={LIFTER_DETAILS_MATCH_CARD_ICON_CLASS}
                  aria-hidden
                />
                <h3 className={LIFTER_DETAILS_MATCH_PM_TITLE_CLASS}>{item.title}</h3>
                <p className={LIFTER_DETAILS_MATCH_PM_DESCRIPTION_CLASS}>{item.description}</p>
              </>
            ) : item.title === 'Similar Career Path' ? (
              <>
                <div className={LIFTER_DETAILS_MATCH_CAREER_PATH_ICON_BG_CLASS} aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/direction-signal-icon.png"
                  alt=""
                  className={LIFTER_DETAILS_MATCH_CARD_ICON_CLASS}
                  aria-hidden
                />
                <h3 className={LIFTER_DETAILS_MATCH_CAREER_PATH_TITLE_CLASS}>{item.title}</h3>
                <p className={LIFTER_DETAILS_MATCH_CAREER_PATH_DESCRIPTION_CLASS}>{item.description}</p>
              </>
            ) : item.title === 'High Impact Sessions' ? (
              <>
                <div className={LIFTER_DETAILS_MATCH_HIGH_IMPACT_ICON_BG_CLASS} aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/badge-check-icon.png"
                  alt=""
                  className={LIFTER_DETAILS_MATCH_CARD_ICON_CLASS}
                  aria-hidden
                />
                <h3 className={LIFTER_DETAILS_MATCH_HIGH_IMPACT_TITLE_CLASS}>{item.title}</h3>
                <p className={LIFTER_DETAILS_MATCH_HIGH_IMPACT_DESCRIPTION_CLASS}>{item.description}</p>
              </>
            ) : null}
            </article>
          ))}
        </div>
      </div>

      <div className={LIFTER_DETAILS_ABOUT_SECTION_CLASS} aria-hidden />

      <h2 className={LIFTER_DETAILS_ABOUT_ARUN_TITLE_CLASS}>About Arun</h2>
      <p className={LIFTER_DETAILS_ABOUT_ARUN_BIO_CLASS}>
        12+ years in product management across Google, Flipkart, and Freshworks. Passionate about helping aspiring
        PMs build data-driven decision making skills. Specialized in turning engineers into world class product
        thinkers
      </p>
      <h3 className={LIFTER_DETAILS_ABOUT_ARUN_EXPERTISE_TITLE_CLASS}>Areas of Expertise</h3>

      <div className={LIFTER_DETAILS_DATA_PM_EXPERT_TAG_BG_CLASS} aria-hidden />
      <span className={`${LIFTER_DETAILS_DATA_PM_EXPERT_TAG_TEXT_CLASS} ${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS}`}>
        Data PM Expert
      </span>

      <div className={LIFTER_DETAILS_AB_TESTING_EXPERT_TAG_BG_CLASS} aria-hidden />
      <span className={`${LIFTER_DETAILS_AB_TESTING_EXPERT_TAG_TEXT_CLASS} ${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS}`}>
        A/B Testing Expert
      </span>

      <div className={LIFTER_DETAILS_SQL_EXPERT_TAG_BG_CLASS} aria-hidden />
      <span className={`${LIFTER_DETAILS_SQL_EXPERT_TAG_TEXT_CLASS} ${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS}`}>
        SQL Expert
      </span>

      <div className={LIFTER_DETAILS_CAREER_TRANSITIONS_TAG_BG_CLASS} aria-hidden />
      <span className={`${LIFTER_DETAILS_CAREER_TRANSITIONS_TAG_TEXT_CLASS} ${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS}`}>
        Career Transitions
      </span>

      <div className={LIFTER_DETAILS_INTERVIEW_PREP_TAG_BG_CLASS} aria-hidden />
      <span className={`${LIFTER_DETAILS_INTERVIEW_PREP_TAG_TEXT_CLASS} ${LIFTER_DETAILS_EXPERTISE_TAG_TEXT_CLASS}`}>
        Interview Preparation
      </span>

      <article className={LIFTER_DETAILS_ABOUT_ARUN_CARD_CLASS} />

      <h2 className={LIFTER_DETAILS_SUCCESS_STORIES_TITLE_CLASS}>Riser&apos;s Success Stories</h2>

      <button
        type="button"
        className={LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_CLASS}
        onClick={() => setIsSuccessStoriesModalOpen(true)}
      >
        <span className={LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_TEXT_CLASS}>View All</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/right-arrow-icon.png"
          alt=""
          className={LIFTER_DETAILS_SUCCESS_STORIES_VIEW_ALL_ARROW_CLASS}
          aria-hidden
        />
      </button>

      <span className={LIFTER_DETAILS_SUCCESS_STORY_PRIYA_NAME_CLASS}>Priya Sharma</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SUCCESS_STORIES[0].avatar}
        alt="Priya Sharma"
        className={LIFTER_DETAILS_SUCCESS_STORY_PRIYA_AVATAR_CLASS}
      />
      <span className={LIFTER_DETAILS_SUCCESS_STORY_PRIYA_ROLE_CLASS}>Software Engineer</span>
      <p className={LIFTER_DETAILS_SUCCESS_STORY_PRIYA_QUOTE_CLASS}>
        {SUCCESS_STORIES[0].quote}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/success-story-rating-stars.png"
        alt="4 out of 5 stars"
        className={LIFTER_DETAILS_SUCCESS_STORY_PRIYA_RATING_CLASS}
      />
      <div className={LIFTER_DETAILS_SUCCESS_STORIES_DIVIDER_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SUCCESS_STORIES[1].avatar}
        alt="Michael Smith"
        className={LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_AVATAR_CLASS}
      />
      <span className={LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_NAME_CLASS}>Michael Smith</span>
      <span className={LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_ROLE_CLASS}>Software Engineer</span>
      <p className={LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_QUOTE_CLASS}>
        {SUCCESS_STORIES[1].quote}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/success-story-rating-stars.png"
        alt="4 out of 5 stars"
        className={LIFTER_DETAILS_SUCCESS_STORY_MICHAEL_RATING_CLASS}
      />

      <article className={LIFTER_DETAILS_SUCCESS_STORIES_CARD_CLASS}>
        <div className="space-y-4">
          {SUCCESS_STORIES.map((story) => (
            <div key={story.name} className="p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </article>

      <h2 className={LIFTER_DETAILS_SESSIONS_OFFERINGS_TITLE_CLASS}>Sessions &amp; Offerings</h2>
      <p className={LIFTER_DETAILS_SESSIONS_OFFERINGS_SUBTITLE_CLASS}>
        Sessions designed to help you grow
      </p>

      <div className={LIFTER_DETAILS_SESSIONS_CARDS_ROW_CLASS}>
        <SessionOfferingCard
          session={SESSIONS[0]}
          className={`${LIFTER_DETAILS_SESSION_CARD_CLASS} ${LIFTER_DETAILS_FIRST_SESSION_CARD_CLASS}`}
        />
        <div className={LIFTER_DETAILS_REMAINING_SESSIONS_ROW_CLASS}>
          {SESSIONS.slice(1).map((session) => (
            <SessionOfferingCard
              key={session.title}
              session={session}
              className={LIFTER_DETAILS_SESSION_CARD_CLASS}
            />
          ))}
        </div>
      </div>

      {LIFTER_DETAILS_CAREER_TIMELINE_CONNECTOR_TOPS.map((top) => (
        <svg
          key={top}
          className={LIFTER_DETAILS_CAREER_TIMELINE_CONNECTOR_CLASS}
          style={{ top: `${top}px` }}
          viewBox="0 0 34 34"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden
        >
          <line
            x1="17"
            y1="0"
            x2="17"
            y2="34"
            stroke="#707374"
            strokeWidth="2"
            strokeDasharray="3 3"
          />
        </svg>
      ))}

      <article className={LIFTER_DETAILS_CAREER_JOURNEY_CARD_CLASS}>
        <div className={LIFTER_DETAILS_CAREER_JOURNEY_CARD_INNER_CLASS}>
        <h2 className={LIFTER_DETAILS_CAREER_JOURNEY_TITLE_CLASS}>Arun&apos;s Career Journey</h2>
        <div className={`${LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_WRAPPER_CLASS} relative`} aria-hidden>
          <span className={LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_BG_CLASS} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-software-engineer-icon.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_ICON_MARK_CLASS}
          />
        </div>
        <p className={LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_TITLE_CLASS}>Software Engineer</p>
        <span className={LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_PERIOD_CLASS}>2014-2016</span>
        <p className={LIFTER_DETAILS_CAREER_SOFTWARE_ENGINEER_DESCRIPTION_CLASS}>
          Built scalable backend system &amp; APIs
        </p>
        <div className={`${LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_WRAPPER_CLASS} relative`} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-data-analyst-icon-bg.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_BG_CLASS}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-data-analyst-icon.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_DATA_ANALYST_ICON_MARK_CLASS}
          />
        </div>
        <p className={LIFTER_DETAILS_CAREER_DATA_ANALYST_TITLE_CLASS}>Data Analyst</p>
        <span className={LIFTER_DETAILS_CAREER_DATA_ANALYST_PERIOD_CLASS}>2016-2017</span>
        <p className={LIFTER_DETAILS_CAREER_DATA_ANALYST_DESCRIPTION_CLASS}>
          Discovered product through data and user insights
        </p>
        <div className={`${LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_WRAPPER_CLASS} relative`} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-associate-pm-icon-bg.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_BG_CLASS}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-associate-pm-icon.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_ASSOCIATE_PM_ICON_MARK_CLASS}
          />
        </div>
        <p className={LIFTER_DETAILS_CAREER_ASSOCIATE_PM_TITLE_CLASS}>Associate PM</p>
        <span className={LIFTER_DETAILS_CAREER_ASSOCIATE_PM_PERIOD_CLASS}>2017-2019</span>
        <p className={LIFTER_DETAILS_CAREER_ASSOCIATE_PM_DESCRIPTION_CLASS}>
          Started shaping product roadmap and features
        </p>
        <div className={`${LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_WRAPPER_CLASS} relative`} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-product-manager-icon-bg.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_BG_CLASS}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-product-manager-icon.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_ICON_MARK_CLASS}
          />
        </div>
        <p className={LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_TITLE_CLASS}>Product Manager</p>
        <span className={LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_PERIOD_CLASS}>2019-2021</span>
        <p className={LIFTER_DETAILS_CAREER_PRODUCT_MANAGER_DESCRIPTION_CLASS}>
          Led end to end products impacting millions of users
        </p>
        <div className={`${LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_WRAPPER_CLASS} relative`} aria-hidden>
          <span className={LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_BG_CLASS} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/senior-pm-google-logo.png"
            alt=""
            className={LIFTER_DETAILS_CAREER_SENIOR_PM_ICON_MARK_CLASS}
          />
        </div>
        <p className={LIFTER_DETAILS_CAREER_SENIOR_PM_TITLE_CLASS}>Senior PM</p>
        <span className={LIFTER_DETAILS_CAREER_SENIOR_PM_PERIOD_CLASS}>2021-Present</span>
        <p className={LIFTER_DETAILS_CAREER_SENIOR_PM_DESCRIPTION_CLASS}>
          Leading cross functional teams to build innovative Google products
        </p>
        </div>
      </article>

      <h2 className={LIFTER_DETAILS_LATEST_INSIGHTS_TITLE_CLASS}>Latest Insights from Arun</h2>
      <article className={LIFTER_DETAILS_INSIGHTS_CARD_CLASS}>
        <div className={LIFTER_DETAILS_INSIGHT_ITEMS_STACK_CLASS}>
          {INSIGHTS.map((insight, index) => (
            <article key={insight.title} className={LIFTER_DETAILS_INSIGHT_ITEM_CARD_CLASS}>
              <div className={`${LIFTER_DETAILS_INSIGHT_HEART_ICON_WRAPPER_CLASS} relative`} aria-hidden>
                <span className={LIFTER_DETAILS_INSIGHT_HEART_ICON_MARK_CLASS}>
                  <svg viewBox="0 0 24 24" className="block h-full w-full" fill="#FD5050" aria-hidden>
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </span>
              </div>
              <span className={LIFTER_DETAILS_INSIGHT_LIKES_CLASS}>{insight.likes}</span>
              {(index === 0 || index === 1) && (
                <>
                  <p className={LIFTER_DETAILS_INSIGHT_TITLE_CLASS}>{insight.title}</p>
                  <span className={LIFTER_DETAILS_INSIGHT_READ_TIME_CLASS}>{insight.readTime}</span>
                </>
              )}
              {index === 2 && (
                <>
                  <p className={LIFTER_DETAILS_THIRD_INSIGHT_TITLE_CLASS}>{insight.title}</p>
                  <span className={LIFTER_DETAILS_INSIGHT_READ_TIME_CLASS}>{insight.readTime}</span>
                </>
              )}
              <button type="button" className={LIFTER_DETAILS_INSIGHT_ACTION_BUTTON_CLASS} aria-label="Save insight">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/insight-bookmark-icon.png"
                  alt=""
                  className={LIFTER_DETAILS_INSIGHT_BOOKMARK_ICON_CLASS}
                  aria-hidden
                />
              </button>
              <button type="button" className={LIFTER_DETAILS_INSIGHT_READ_INSIGHT_BUTTON_CLASS}>
                <span className={LIFTER_DETAILS_INSIGHT_READ_INSIGHT_TEXT_CLASS}>Read Insight</span>
              </button>
            </article>
          ))}
        </div>
      </article>

      <SuccessStoriesModal
        open={isSuccessStoriesModalOpen}
        onClose={() => setIsSuccessStoriesModalOpen(false)}
      />
    </div>
  );
}
