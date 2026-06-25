'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useUser } from '@/lib/clerk-react';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';

const SKILL_BAR_TRACK_WIDTH_PX = 680;

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: '/dashboardrise' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/dashboardsubscriptionuser#feeds' },
] as const;

const NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[3px] after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:left-0 after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_RISE_ACTIVE_UNDERLINE_CLASS =
  'pointer-events-none absolute left-[500.37px] top-[79px] z-10 h-[7px] w-[61.63426971435547px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]';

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

const HEADER_ACCOUNT_CHEVRON_CLASS =
  'relative h-[16px] w-[16px] shrink-0 opacity-100';

const HEADER_ACCOUNT_CHEVRON_ICON_CLASS =
  'absolute left-[4px] top-[6px] h-[4px] w-[8px] opacity-100';

const HEADER_ACTIONS_CLASS =
  'absolute left-[1210px] top-[20px] flex items-center';

const HEADER_NOTIFICATION_BUTTON_CLASS =
  'box-border flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-elevated text-text-primary opacity-100 transition-colors hover:bg-surface';

const HEADER_NOTIFICATION_BELL_CLASS = 'h-[15px] w-[15px] opacity-100';

const HEADER_ACCOUNT_BUTTON_CLASS =
  'absolute left-[1257px] top-[20px] box-border flex h-[36px] w-[143px] shrink-0 items-center gap-1.5 rounded-[9999px] py-[10px] pl-[10px] pr-[24px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] transition-opacity hover:opacity-90';

const DASHBOARD_BLUR_ORB_BACKDROP_STYLE = {
  backdropFilter: 'blur(400px)',
  WebkitBackdropFilter: 'blur(400px)',
} as const;

const DASHBOARD_BLUR_ORB_CLASS =
  'pointer-events-none absolute left-[1104px] top-[63px] z-0 box-border h-[363px] w-[363px] rounded-full bg-[rgb(6_49_66/0.65)] opacity-100 [backdrop-filter:blur(400px)] [-webkit-backdrop-filter:blur(400px)]';

const DASHBOARD_BLUR_ORB_LEFT_CLASS =
  'pointer-events-none absolute left-[-65px] top-[625px] z-0 box-border h-[511px] w-[511px] rounded-full bg-[rgb(51_67_74/0.65)] opacity-100 [backdrop-filter:blur(400px)] [-webkit-backdrop-filter:blur(400px)]';

const TRAJECTORY_WEEKS_TO_GO_BUTTON_CLASS =
  'absolute left-[576px] top-[398px] z-10 box-border inline-flex h-[36px] w-[145px] items-center justify-center rounded-[9999px] px-[24px] py-[10px] text-center text-[16px] font-normal leading-[20px] tracking-normal text-white opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] [font-family:var(--font-outfit)]';

function navIsActive(pathname: string, href: string) {
  if (href.startsWith('/dashboardsubscriptionuser#')) return false;
  if (href === '/dashboardsubscriptionuser') return pathname === '/dashboardsubscriptionuser';
  if (href === '/dashboardrise') return pathname.startsWith('/dashboardrise') || pathname.startsWith('/roi');
  if (href === '/connect-lifter') {
    return pathname.startsWith('/connect') || pathname.startsWith('/lifter');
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

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function MountainScene() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-l-[40px] rounded-r-2xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/trajectory-mountain-bg.png"
        alt=""
        className="h-full w-full object-cover object-center"
      />
      <div
        className="absolute left-0 top-px h-[366px] w-[794px] rounded-bl-[40px] rounded-tl-[40px]"
        style={{
          background: 'linear-gradient(270.67deg, rgba(12, 16, 23, 0) 0.83%, #0C1017 63.49%)',
        }}
      />
    </div>
  );
}

const MISSION_CARD_CLASS =
  'relative h-[140px] w-[479px] rounded-[30px] border-[0.5px] border-[#4F4F4F] bg-[linear-gradient(90deg,#30414E_0%,#121C24_100%)] px-5 py-4 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const MISSION_CARDS_ROW_CLASS =
  '-mx-2 flex snap-x snap-mandatory gap-12 overflow-x-auto scroll-smooth pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

const MISSION_CARDS_GAP_PX = 12;

const MISSION_VIEW_DETAILS_CLASS =
  'box-border flex h-[34px] w-[117px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-[#064655] pb-[12px] pl-[19.69px] pr-[19.68px] pt-[12px] text-xs font-semibold text-white opacity-100 transition-opacity hover:opacity-90';

const MISSION_SCROLL_PREV_BUTTON_CLASS =
  'mt-[5px] box-border flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[50px] border border-[#FFFFFF] bg-[#F2F2F2] p-[10px] text-[#121C24] opacity-100 transition-opacity hover:opacity-90 disabled:opacity-30';

const MISSION_SCROLL_PREV_ARROW_CLASS = 'h-4 w-4 shrink-0';

const MISSION_SCROLL_NEXT_BUTTON_CLASS =
  'box-border flex h-[48px] w-[48px] shrink-0 items-center justify-center gap-[10px] rounded-[50px] bg-[#064655] pt-[10px] pr-[12px] pb-[10px] pl-[10px] opacity-100 transition-opacity hover:opacity-90 disabled:opacity-30';

const MISSION_SCROLL_NEXT_CHEVRON_CLASS =
  'h-[12px] w-[5.58578634262085px] shrink-0 opacity-100';

const MISSION_CARD_BG_CLASS =
  'rounded-[30px] border-[0.5px] border-[#4F4F4F] bg-[linear-gradient(90deg,#30414E_0%,#121C24_100%)] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SKILLS_PROGRESS_CLASS =
  'absolute left-[42px] top-[59px] box-border h-[397px] w-[899px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-0 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SKILLS_PROGRESS_TITLE_CLASS =
  'absolute left-[41px] top-[33px] flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_PRODUCT_STRATEGY_NAME_CLASS =
  'absolute left-[107px] top-[110px] flex h-[16px] w-[177px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_PRODUCT_STRATEGY_PCT_CLASS =
  'absolute left-[524px] top-[112px] flex h-[16px] w-[31px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const SKILLS_TOP_SKILL_LABEL_CLASS =
  'absolute left-[728px] top-[110px] flex h-[16px] w-[59px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#38D5FF] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_PRODUCT_STRATEGY_BAR_TRACK_CLASS =
  'absolute left-[107px] top-[143px] h-[7px] w-[680px] overflow-hidden rounded-[100px] bg-[#262E3A] opacity-100';

const SKILLS_PRODUCT_STRATEGY_BAR_FILL_CLASS =
  'absolute left-[107px] top-[141px] h-[7px] w-[434.922px] rotate-[0.44deg] rounded-[100px] bg-[#38D5FF] opacity-100';

const SKILLS_SQL_ICON_BG_CLASS =
  'absolute left-[41px] top-[203px] h-[49px] w-[49px] rounded-[14.13px] bg-[#4C5F6D] opacity-100';

const SKILLS_SQL_NAME_CLASS =
  'absolute left-[107px] top-[205px] flex h-[16px] w-[177px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_SQL_PCT_CLASS =
  'absolute left-[343px] top-[207px] flex h-[16px] w-[31px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const SKILLS_FOCUS_AREA_LABEL_CLASS =
  'absolute left-[708px] top-[205px] flex h-[16px] w-[79px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#BC9BFF] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_SQL_BAR_TRACK_CLASS =
  'absolute left-[107px] top-[238px] h-[7px] w-[680px] overflow-hidden rounded-[100px] bg-[#262E3A] opacity-100';

const SKILLS_SQL_BAR_FILL_CLASS =
  'absolute left-[107px] top-[238px] h-[7px] w-[245.959px] rotate-[0.44deg] rounded-[100px] bg-[#BC9BFF] opacity-100';

const SKILLS_STAKEHOLDER_NAME_CLASS =
  'absolute left-[107px] top-[300px] flex h-[16px] w-[265px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_STAKEHOLDER_PCT_CLASS =
  'absolute left-[451px] top-[302px] flex h-[16px] w-[31px] items-center text-[16px] font-normal capitalize leading-[16px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const SKILLS_FASTEST_GROWING_LABEL_CLASS =
  'absolute left-[648px] top-[300px] flex h-[16px] w-[139px] items-center justify-end text-right text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#F7F3BB] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_STAKEHOLDER_ICON_BG_CLASS =
  'absolute left-[41px] top-[298px] h-[49px] w-[49px] rounded-[14.13px] bg-[#4C5F6D] opacity-100';

const SKILLS_STAKEHOLDER_USERS_ICON_CLASS =
  'absolute left-[12.25px] top-[12.25px] h-[23.558px] w-[23.558px] text-[#F7F3BB] opacity-100';

const SKILLS_STAKEHOLDER_BAR_TRACK_CLASS =
  'absolute left-[107px] top-[333px] h-[7px] w-[680px] overflow-hidden rounded-[100px] bg-[#262E3A] opacity-100';

const SKILLS_STAKEHOLDER_BAR_FILL_CLASS =
  'absolute left-[107px] top-[331px] h-[7px] w-[360.466px] rotate-[0.44deg] rounded-[100px] bg-[#F7F3BB] opacity-100';

const AI_INSIGHTS_CLASS =
  'absolute left-[990px] top-[59px] box-border h-[397px] w-[478px] overflow-hidden rounded-[30px] border-[0.5px] border-[#5B5B5B] bg-[#12171E] p-5 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const AI_INSIGHTS_BADGE_CLASS =
  'absolute left-[35px] top-[35px] box-border flex h-[36px] w-[150px] items-center justify-center rounded-[100px] bg-[linear-gradient(90deg,#6B38D4_0.71%,#BAA2FF_81.74%)] p-px opacity-100';

const AI_INSIGHTS_BADGE_INNER_CLASS =
  'h-full w-full rounded-[100px] bg-[#1A1A28]';

const AI_INSIGHTS_SPARKLER_1_CLASS =
  'absolute left-[56px] top-[43px] h-[21px] w-[21px] text-[#8774DC] opacity-100';

const AI_INSIGHTS_LABEL_CLASS =
  'absolute left-[84px] top-[36px] flex h-[34px] w-[76px] items-center text-[16px] font-semibold leading-[20px] tracking-normal text-[#8774DC] opacity-100 [font-family:var(--font-outfit)]';

const AI_INSIGHTS_HEADLINE_CLASS =
  'absolute left-[35px] top-[93px] flex h-[56px] w-[395px] items-center text-[20px] font-semibold leading-[28px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const AI_INSIGHTS_BODY_CLASS =
  'absolute left-[35px] top-[154px] h-[57px] w-[404px] text-[14px] font-normal leading-[24px] tracking-normal text-[#9A9898] opacity-100 [font-family:var(--font-plus-jakarta-sans)]';

const AI_INSIGHTS_INDUSTRY_TREND_TAG_CLASS =
  'absolute left-[35px] top-[225px] h-[30px] w-[117px] rounded-[10px] bg-[#1D232B] opacity-100';

const AI_INSIGHTS_INDUSTRY_TREND_TEXT_CLASS =
  'absolute left-[49px] top-[228px] flex h-[21px] w-[90px] items-center text-[14px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const AI_INSIGHTS_RELEVANT_TAG_CLASS =
  'absolute left-[163px] top-[225px] h-[30px] w-[119px] rounded-[10px] bg-[#1D232B] opacity-100';

const AI_INSIGHTS_RELEVANT_TEXT_CLASS =
  'absolute left-[175px] top-[228px] flex h-[21px] w-[95px] items-center text-[14px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const AI_INSIGHTS_CHART_CLASS =
  'pointer-events-none absolute left-[78px] top-[178px] h-[248px] w-[392px] opacity-100';

const RECOMMENDED_LIFTERS_HEADER_CLASS =
  'absolute left-[41px] top-[1330px] z-10 flex h-[34px] w-[1348px] items-center justify-between opacity-100';

const RECOMMENDED_LIFTERS_TITLE_CLASS =
  'flex h-[34px] shrink-0 items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const RECOMMENDED_LIFTERS_SUBTITLE_CLASS =
  'absolute left-[41px] top-[1366px] flex h-[34px] w-[444px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const RECOMMENDED_LIFTERS_VIEW_ALL_CLASS =
  'relative left-[60px] flex h-[34px] shrink-0 items-center gap-2 text-[20px] font-medium leading-[20px] tracking-normal text-[#006A62] opacity-100 [font-family:var(--font-outfit)] hover:opacity-80';

const RECOMMENDED_LIFTERS_VIEW_ALL_ARROW_CLASS =
  'inline-flex h-[9.687px] w-[20px] shrink-0 items-center justify-center opacity-100';

const LIFTER_CARD_BASE_CLASS =
  `relative box-border h-[401px] w-[321px] shrink-0 snap-start overflow-hidden p-[12px] ${MISSION_CARD_BG_CLASS}`;

const ARUN_KUMAR_CARD_BG_CLASS =
  'rounded-[30px] border-[0.5px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const ARUN_KUMAR_CARD_CLASS =
  `relative box-border h-[401px] w-[321px] shrink-0 snap-start overflow-hidden p-[12px] ${ARUN_KUMAR_CARD_BG_CLASS}`;

const LIFTER_CARDS_GAP_PX = 61;

const LIFTER_CARD_WIDTH_PX = 321;

const LIFTER_CARDS_PEEK_PX = 107;

const RECOMMENDED_LIFTERS_CAROUSEL_WIDTH_PX =
  LIFTER_CARD_WIDTH_PX * 3 + LIFTER_CARDS_GAP_PX * 2 + LIFTER_CARDS_PEEK_PX;

const RECOMMENDED_LIFTERS_CAROUSEL_CLASS =
  'absolute left-[35px] top-[1427px] z-10 h-[401px] w-[1430px] overflow-hidden opacity-100';

const RECOMMENDED_LIFTERS_CAROUSEL_ROW_CLASS =
  'flex h-full snap-x snap-mandatory gap-[61px] overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

const RECOMMENDED_RISERS_HEADER_CLASS =
  'absolute left-[41px] top-[1890px] z-10 flex h-[34px] w-[1348px] items-center justify-between opacity-100';

const RECOMMENDED_RISERS_TITLE_CLASS = RECOMMENDED_LIFTERS_TITLE_CLASS;

const RECOMMENDED_RISERS_SUBTITLE_CLASS =
  'absolute left-[41px] top-[1926px] flex h-[34px] w-[444px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const RECOMMENDED_RISERS_VIEW_ALL_CLASS = RECOMMENDED_LIFTERS_VIEW_ALL_CLASS;

const RECOMMENDED_RISERS_VIEW_ALL_ARROW_CLASS = RECOMMENDED_LIFTERS_VIEW_ALL_ARROW_CLASS;

const RECOMMENDED_RISERS_CAROUSEL_CLASS =
  'absolute left-[35px] top-[1987px] z-10 h-[401px] w-[1430px] overflow-hidden opacity-100';

const RECOMMENDED_RISERS_CAROUSEL_ROW_CLASS = RECOMMENDED_LIFTERS_CAROUSEL_ROW_CLASS;

const LIFTER_CARD_SCROLL_CLASS = LIFTER_CARD_BASE_CLASS;

const POSITIONED_LIFTER_CARD_CLASS: Record<'1' | '2' | '3' | '4', string> = {
  '1': ARUN_KUMAR_CARD_CLASS,
  '2': ARUN_KUMAR_CARD_CLASS,
  '3': ARUN_KUMAR_CARD_CLASS,
  '4': ARUN_KUMAR_CARD_CLASS,
};

const LIFTER_CARD_NAME_CLASS =
  'absolute left-[143px] top-[39px] flex h-[22px] w-[111px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_NAME_CLASS = LIFTER_CARD_NAME_CLASS;

const MYRA_SMITH_NAME_CLASS = LIFTER_CARD_NAME_CLASS;

const AKASH_RAI_NAME_CLASS = LIFTER_CARD_NAME_CLASS;

const AARAV_RATHORE_NAME_CLASS =
  'absolute left-[143px] top-[39px] flex h-[22px] w-[146px] items-center text-[20px] font-medium leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const AARAV_RATHORE_ROLE_CLASS =
  'absolute left-[143px] top-[66px] flex h-[22px] w-[171px] items-center text-[14px] font-normal leading-[20px] tracking-normal text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const LIFTER_CARD_ROLE_CLASS =
  'absolute left-[143px] top-[66px] flex h-[22px] w-[93px] items-center text-[14px] font-normal leading-[20px] tracking-normal text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_ROLE_CLASS = LIFTER_CARD_ROLE_CLASS;

const MYRA_SMITH_ROLE_CLASS = LIFTER_CARD_ROLE_CLASS;

const AKASH_RAI_ROLE_CLASS = LIFTER_CARD_ROLE_CLASS;

const LIFTER_CARD_AVATAR_CLASS =
  'absolute left-[23px] top-[27px] h-[99px] w-[99px] rounded-full object-cover opacity-100';

const LIFTER_CARD_MATCH_BADGE_BG_CLASS =
  'absolute left-[143px] top-[96px] h-[25px] w-[105px] rounded-[6px] border border-solid border-[#0D3D49] bg-[#0D3D49] opacity-100';

const MYRA_SMITH_MATCH_BADGE_BG_CLASS = LIFTER_CARD_MATCH_BADGE_BG_CLASS;

const AKASH_RAI_MATCH_BADGE_BG_CLASS = LIFTER_CARD_MATCH_BADGE_BG_CLASS;

const LIFTER_CARD_MATCH_BADGE_TEXT_CLASS =
  'absolute left-[171px] top-[98px] flex h-[21px] w-[69px] items-center justify-center text-center text-[14px] font-normal leading-[20px] tracking-normal text-[#C3C1C1] opacity-100 [font-family:var(--font-outfit)]';

const MYRA_SMITH_MATCH_BADGE_TEXT_CLASS = LIFTER_CARD_MATCH_BADGE_TEXT_CLASS;

const AKASH_RAI_MATCH_BADGE_TEXT_CLASS = LIFTER_CARD_MATCH_BADGE_TEXT_CLASS;

const ARUN_KUMAR_MATCH_BADGE_BG_CLASS = LIFTER_CARD_MATCH_BADGE_BG_CLASS;

const ARUN_KUMAR_MATCH_BADGE_TEXT_CLASS = LIFTER_CARD_MATCH_BADGE_TEXT_CLASS;

const LIFTER_CARD_MATCH_BADGE_TARGET_CLASS =
  'absolute left-[151px] top-[99px] h-[18px] w-[18px] text-accent-cyan opacity-100';

const LIFTER_CARD_BIO_CLASS =
  'absolute left-[18px] top-[139px] h-[70px] w-[286px] text-[14px] font-normal leading-[20px] tracking-normal text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_BIO_CLASS = LIFTER_CARD_BIO_CLASS;

const MYRA_SMITH_BIO_CLASS = LIFTER_CARD_BIO_CLASS;

const AKASH_RAI_BIO_CLASS = LIFTER_CARD_BIO_CLASS;

const LIFTER_CARD_PRODUCT_STRATEGY_BG_CLASS =
  'absolute left-[18px] top-[219px] h-[25px] w-[105px] rounded-[6px] bg-[#1D232B] opacity-100';

const ARUN_KUMAR_PRODUCT_STRATEGY_BG_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_BG_CLASS;

const MYRA_SMITH_PRODUCT_STRATEGY_BG_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_BG_CLASS;

const AKASH_RAI_PRODUCT_STRATEGY_BG_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_BG_CLASS;

const LIFTER_CARD_PRODUCT_STRATEGY_CLASS =
  'absolute left-[25px] top-[221px] flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const ARUN_KUMAR_PRODUCT_STRATEGY_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_CLASS;

const MYRA_SMITH_PRODUCT_STRATEGY_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_CLASS;

const AKASH_RAI_PRODUCT_STRATEGY_CLASS = LIFTER_CARD_PRODUCT_STRATEGY_CLASS;

const LIFTER_CARD_LEADERSHIP_BG_CLASS =
  'absolute left-[132px] top-[219px] h-[25px] w-[78px] rounded-[6px] bg-[#1D232B] opacity-100';

const ARUN_KUMAR_LEADERSHIP_BG_CLASS = LIFTER_CARD_LEADERSHIP_BG_CLASS;

const MYRA_SMITH_LEADERSHIP_BG_CLASS = LIFTER_CARD_LEADERSHIP_BG_CLASS;

const AKASH_RAI_LEADERSHIP_BG_CLASS = LIFTER_CARD_LEADERSHIP_BG_CLASS;

const LIFTER_CARD_LEADERSHIP_CLASS =
  'absolute left-[139px] top-[221px] flex h-[21px] w-[63px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const ARUN_KUMAR_LEADERSHIP_CLASS = LIFTER_CARD_LEADERSHIP_CLASS;

const MYRA_SMITH_LEADERSHIP_CLASS = LIFTER_CARD_LEADERSHIP_CLASS;

const AKASH_RAI_LEADERSHIP_CLASS = LIFTER_CARD_LEADERSHIP_CLASS;

const LIFTER_CARD_DIVIDER_CLASS =
  'absolute left-[17px] top-[264px] h-0 w-[286px] border-t-[0.5px] border-solid border-[#494949] opacity-100';

const ARUN_KUMAR_DIVIDER_CLASS = LIFTER_CARD_DIVIDER_CLASS;

const MYRA_SMITH_DIVIDER_CLASS = LIFTER_CARD_DIVIDER_CLASS;

const AKASH_RAI_DIVIDER_CLASS = LIFTER_CARD_DIVIDER_CLASS;

const LIFTER_CARD_RATING_CLASS =
  'absolute left-[37px] top-[281px] flex h-[21px] w-[27px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_RATING_CLASS = LIFTER_CARD_RATING_CLASS;

const MYRA_SMITH_RATING_CLASS = LIFTER_CARD_RATING_CLASS;

const AKASH_RAI_RATING_CLASS = LIFTER_CARD_RATING_CLASS;

const LIFTER_CARD_STAR_CLASS =
  'absolute left-[18px] top-[284.5px] h-[14px] w-[14px] fill-accent-gold opacity-100';

const ARUN_KUMAR_STAR_CLASS = LIFTER_CARD_STAR_CLASS;

const MYRA_SMITH_STAR_CLASS = LIFTER_CARD_STAR_CLASS;

const AKASH_RAI_STAR_CLASS = LIFTER_CARD_STAR_CLASS;

const LIFTER_CARD_SESSIONS_CLASS =
  'absolute left-[86px] top-[281px] flex h-[21px] w-[93px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_SESSIONS_CLASS = LIFTER_CARD_SESSIONS_CLASS;

const MYRA_SMITH_SESSIONS_CLASS = LIFTER_CARD_SESSIONS_CLASS;

const AKASH_RAI_SESSIONS_CLASS = LIFTER_CARD_SESSIONS_CLASS;

const LIFTER_CARD_VIEW_PROFILE_CLASS =
  'absolute left-[17px] top-[330px] box-border flex h-[44px] w-[137px] items-center justify-center rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] p-px opacity-100';

const ARUN_KUMAR_VIEW_PROFILE_CLASS = LIFTER_CARD_VIEW_PROFILE_CLASS;

const MYRA_SMITH_VIEW_PROFILE_CLASS = LIFTER_CARD_VIEW_PROFILE_CLASS;

const AKASH_RAI_VIEW_PROFILE_CLASS = LIFTER_CARD_VIEW_PROFILE_CLASS;

const LIFTER_CARD_VIEW_PROFILE_INNER_CLASS =
  'flex h-full w-full items-center justify-center gap-2 rounded-[10px] bg-[#232C3A] py-[12px] pl-[19.69px] pr-[19.68px]';

const ARUN_KUMAR_VIEW_PROFILE_INNER_CLASS = LIFTER_CARD_VIEW_PROFILE_INNER_CLASS;

const MYRA_SMITH_VIEW_PROFILE_INNER_CLASS = LIFTER_CARD_VIEW_PROFILE_INNER_CLASS;

const AKASH_RAI_VIEW_PROFILE_INNER_CLASS = LIFTER_CARD_VIEW_PROFILE_INNER_CLASS;

const LIFTER_CARD_VIEW_PROFILE_TEXT_CLASS =
  'flex h-[24px] w-[85px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_VIEW_PROFILE_TEXT_CLASS = LIFTER_CARD_VIEW_PROFILE_TEXT_CLASS;

const MYRA_SMITH_VIEW_PROFILE_TEXT_CLASS = LIFTER_CARD_VIEW_PROFILE_TEXT_CLASS;

const AKASH_RAI_VIEW_PROFILE_TEXT_CLASS = LIFTER_CARD_VIEW_PROFILE_TEXT_CLASS;

const LIFTER_CARD_BOOK_SESSION_CLASS =
  'absolute left-[166px] top-[330px] box-border flex h-[44px] w-[137px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const ARUN_KUMAR_BOOK_SESSION_CLASS = LIFTER_CARD_BOOK_SESSION_CLASS;

const MYRA_SMITH_BOOK_SESSION_CLASS = LIFTER_CARD_BOOK_SESSION_CLASS;

const AKASH_RAI_BOOK_SESSION_CLASS = LIFTER_CARD_BOOK_SESSION_CLASS;

const LIFTER_CARD_BOOK_SESSION_TEXT_CLASS =
  'flex h-[24px] w-[92px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const ARUN_KUMAR_BOOK_SESSION_TEXT_CLASS = LIFTER_CARD_BOOK_SESSION_TEXT_CLASS;

const MYRA_SMITH_BOOK_SESSION_TEXT_CLASS = LIFTER_CARD_BOOK_SESSION_TEXT_CLASS;

const AKASH_RAI_BOOK_SESSION_TEXT_CLASS = LIFTER_CARD_BOOK_SESSION_TEXT_CLASS;

const RISER_CARD_CONNECTIONS_CLASS =
  'absolute left-[18px] top-[281px] flex h-[21px] w-[140px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const RISER_CARD_CONNECT_CLASS = LIFTER_CARD_BOOK_SESSION_CLASS;

const RISER_CARD_CONNECT_TEXT_CLASS = LIFTER_CARD_BOOK_SESSION_TEXT_CLASS;

const COMMUNITY_SECTION_CLASS =
  'absolute left-[40px] top-[1900px] box-border h-[587px] w-[1420px] overflow-hidden opacity-100';

const COMMUNITY_SECTION_TITLE_CLASS =
  'absolute left-[2px] top-0 z-[3] flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMMUNITY_SECTION_SUBTITLE_CLASS =
  'absolute left-[1px] top-[36px] z-[3] flex h-[34px] w-[668px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const COMMUNITY_PANEL_CLASS =
  'absolute left-0 top-[101px] z-[1] box-border h-[481px] w-[1420px] overflow-hidden rounded-[30px] bg-[#2E2E2E66] backdrop-blur-[15px]';

const COMMUNITY_FEED_LAYER_CLASS =
  'pointer-events-none absolute inset-0 z-[1] overflow-hidden px-10 pt-32 pb-7';

const COMMUNITY_FEED_BLUR_CLASS = 'flex h-full w-full flex-col gap-3 blur-[6px]';

const COMMUNITY_FEED_ROW_CLASS =
  'flex items-center justify-between gap-6 border-b border-white/[0.06] pb-3 last:border-b-0';

const COMMUNITY_FEED_ITEM_CLASS = 'flex min-w-0 items-center gap-3';

const COMMUNITY_FEED_AVATAR_CLASS =
  'h-12 w-12 shrink-0 rounded-full object-cover opacity-100';

const COMMUNITY_FEED_NAME_CLASS =
  'truncate text-[16px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] [font-family:var(--font-outfit)]';

const COMMUNITY_FEED_ROLE_CLASS =
  'truncate text-[14px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] [font-family:var(--font-outfit)]';

const COMMUNITY_FEED_VIEW_PROFILE_CLASS =
  'rounded-lg border border-white/[0.12] px-4 py-2 text-[12px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]';

const COMMUNITY_FEED_BOOK_SESSION_CLASS =
  'rounded-lg bg-[#0B9BC1] px-4 py-2 text-[12px] font-medium text-white [font-family:var(--font-outfit)]';

const COMMUNITY_UNLOCK_CARD_CLASS =
  'absolute left-[470px] top-[155px] z-[2] relative box-border h-[383px] w-[464px] rounded-[30px] bg-[#11161D] opacity-100 shadow-[0px_0px_15px_0px_#8484841A]';

const COMMUNITY_UNLOCK_ICON_CLASS =
  'mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#0B9BC1] to-[#3DDC97]';

const COMMUNITY_UNLOCK_TITLE_CLASS =
  'absolute left-[129px] top-[104px] z-[1] flex h-[34px] w-[206px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMMUNITY_UNLOCK_DESC_CLASS =
  'absolute left-[79px] top-[151px] z-[1] flex h-[47px] w-[306px] items-center justify-center text-center text-[16px] font-light leading-[24px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const COMMUNITY_UNLOCK_MEMBERS_ROW_CLASS =
  'absolute left-[84px] top-[225px] z-[1] flex h-[29px] items-center gap-2';

const COMMUNITY_UNLOCK_MEMBERS_CLASS =
  'flex h-[29px] w-[170px] shrink-0 items-center text-[16px] font-semibold leading-[20px] tracking-normal opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const COMMUNITY_UNLOCK_AVATARS_CLASS = 'flex shrink-0 -space-x-2';

const COMMUNITY_UNLOCK_CTA_CLASS =
  'absolute left-[38px] top-[305px] z-[1] box-border inline-flex h-[48px] w-[389px] items-center justify-center rounded-[10px] bg-[#064655] opacity-100 transition-opacity hover:opacity-95';

const COMMUNITY_UNLOCK_CTA_TEXT_CLASS =
  'flex h-[13px] w-[133px] items-center justify-center text-center text-[16px] font-medium leading-[13px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const MISSIONS = [
  {
    id: '1',
    icon: 'people',
    iconBg: 'bg-accent-cyan/15',
    iconColor: 'text-accent-cyan',
    title: 'Mentor 2 Junior Developers',
    description: 'Build leadership by guiding others',
    tag: '2 hrs | Product Strategy',
  },
  {
    id: '2',
    icon: 'code',
    iconSrc: '/images/display-code-icon.png',
    iconBg: 'bg-accent-purple/15',
    iconColor: 'text-accent-purple',
    title: 'Complete TypeScript Deepdive',
    description: 'Level up your technical depth',
    tag: '1 hr | Data Analysis',
  },
  {
    id: '3',
    icon: 'book',
    iconBg: 'bg-accent-gold/15',
    iconColor: 'text-accent-gold',
    title: 'Study System Design Patterns',
    description: 'Strengthen your architecture skills',
    tag: 'Recommended Match: 94%',
  },
] as const;

const LIFTERS = [
  {
    id: '1',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0 1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    color: 'from-accent-cyan/30 to-accent-purple/30',
  },
  {
    id: '2',
    name: 'Myra Smith',
    role: 'Sr. PM, Google',
    match: 92,
    bio: '8 years building consumer products at Google. Specializes in 0 1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    color: 'from-accent-purple/30 to-accent-gold/20',
  },
  {
    id: '3',
    name: 'Akash Rai',
    role: 'Sr. PM, Google',
    match: 91,
    bio: '8 years building consumer products at Google. Specializes in 0 1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    color: 'from-accent-green/20 to-accent-cyan/30',
  },
  {
    id: '4',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0 1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    color: 'from-accent-cyan/30 to-accent-purple/30',
  },
] as const;

const RISERS = [
  {
    id: '1',
    name: 'Myra Rai',
    role: 'Sr. PM, Apple',
    match: 94,
    bio: '8 years building consumer products at Apple. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
    color: 'from-accent-purple/30 to-accent-gold/20',
  },
  {
    id: '2',
    name: 'Aarav Rathore',
    role: 'Lead Designer, AppInf',
    match: 92,
    bio: '8 years building consumer products at Apple. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
    color: 'from-accent-cyan/30 to-accent-purple/30',
  },
  {
    id: '3',
    name: 'Ria Sharma',
    role: 'PM, Nintendo',
    match: 91,
    bio: '8 years building consumer products at Nintendo. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
    color: 'from-accent-green/20 to-accent-cyan/30',
  },
  {
    id: '4',
    name: 'Rohan Shah',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    connections: '300+',
    color: 'from-accent-cyan/30 to-accent-purple/30',
  },
] as const;

const RISER_AVATAR_IMAGES: Partial<Record<(typeof RISERS)[number]['id'], string>> = {
  '1': '/images/myra-smith-avatar.png',
  '2': '/images/arun-kumar-avatar.png',
  '3': '/images/akash-rai-avatar.png',
  '4': '/images/arun-kumar-avatar.png',
};

function MissionIcon({ type, className = 'h-5 w-5 text-accent-cyan' }: { type: (typeof MISSIONS)[number]['icon']; className?: string }) {
  if (type === 'people') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }
  if (type === 'code') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3M16 9l-3 3 3 3M4 5h16v14H4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  );
}

function BoxIconBrain({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M19.864 8.465a3.505 3.505 0 0 0-3.03-4.449A3.005 3.005 0 0 0 14 2a2.98 2.98 0 0 0-2 .78A2.98 2.98 0 0 0 10 2c-1.301 0-2.41.831-2.825 2.015a3.505 3.505 0 0 0-3.039 4.45A4.028 4.028 0 0 0 2 12c0 1.075.428 2.086 1.172 2.832A4.067 4.067 0 0 0 3 16c0 1.957 1.412 3.59 3.306 3.934A3.515 3.515 0 0 0 9.5 22c.979 0 1.864-.407 2.5-1.059A3.484 3.484 0 0 0 14.5 22a3.51 3.51 0 0 0 3.19-2.06 4.006 4.006 0 0 0 3.138-5.108A4.003 4.003 0 0 0 22 12a4.028 4.028 0 0 0-2.136-3.535zM9.5 20c-.711 0-1.33-.504-1.47-1.198L7.818 18H7c-1.103 0-2-.897-2-2 0-.352.085-.682.253-.981l.456-.816-.784-.51A2.019 2.019 0 0 1 4 12c0-.977.723-1.824 1.682-1.972l1.693-.26-1.059-1.346a1.502 1.502 0 0 1 1.498-2.39L9 6.207V5a1 1 0 0 1 2 0v13.5c0 .827-.673 1.5-1.5 1.5zm9.575-6.308-.784.51.456.816c.168.3.253.63.253.982 0 1.103-.897 2-2.05 2h-.818l-.162.802A1.502 1.502 0 0 1 14.5 20c-.827 0-1.5-.673-1.5-1.5V5c0-.552.448-1 1-1s1 .448 1 1.05v1.207l1.186-.225a1.502 1.502 0 0 1 1.498 2.39l-1.059 1.347 1.693.26A2.002 2.002 0 0 1 20 12c0 .683-.346 1.315-.925 1.692z" />
    </svg>
  );
}

function BoxIconUsers({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.604 11.048a5.67 5.67 0 0 0 .751-3.44c-.179-1.784-1.175-3.361-2.803-4.44l-1.105 1.666c1.119.742 1.8 1.799 1.918 2.974a3.693 3.693 0 0 1-1.072 2.986l-1.192 1.192 1.618.475C18.951 13.701 19 17.957 19 18h2c0-1.789-.956-5.285-4.396-6.952z" />
      <path d="M9.5 12c2.206 0 4-1.794 4-4s-1.794-4-4-4-4 1.794-4 4 1.794 4 4 4zm0-6c1.103 0 2 .897 2 2s-.897 2-2 2-2-.897-2-2 .897-2 2-2zm1.5 7H8c-3.309 0-6 2.691-6 6v1h2v-1c0-2.206 1.794-4 4-4h3c2.206 0 4 1.794 4 4v1h2v-1c0-3.309-2.691-6-6-6z" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 fill-accent-gold" aria-hidden>
      <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
    </svg>
  );
}

function MatchBadgeTargetIcon() {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/images/match-target-icon.png"
      alt=""
      className={`${LIFTER_CARD_MATCH_BADGE_TARGET_CLASS} object-contain`}
      aria-hidden
    />
  );
}

function FigmaLifterMatchBadge({ match }: { match: number }) {
  return (
    <>
      <span className={LIFTER_CARD_MATCH_BADGE_BG_CLASS} aria-hidden />
      <MatchBadgeTargetIcon />
      <span className={LIFTER_CARD_MATCH_BADGE_TEXT_CLASS}>{match}% Match</span>
    </>
  );
}

const LIFTER_AVATAR_IMAGES: Partial<Record<(typeof LIFTERS)[number]['id'], string>> = {
  '1': '/images/arun-kumar-avatar.png',
  '2': '/images/myra-smith-avatar.png',
  '3': '/images/akash-rai-avatar.png',
  '4': '/images/arun-kumar-avatar.png',
};

function LifterCard({
  lifter,
  className,
  showArunKumarName = false,
}: {
  lifter: (typeof LIFTERS)[number];
  className: string;
  showArunKumarName?: boolean;
}) {
  const figmaAvatarSrc = LIFTER_AVATAR_IMAGES[lifter.id];
  const showMyraSmithName = lifter.id === '2';
  const showAkashRaiName = lifter.id === '3';
  const useFigmaName = showArunKumarName || showMyraSmithName || showAkashRaiName;

  return (
    <article className={className}>
      {showArunKumarName && <span className={ARUN_KUMAR_NAME_CLASS}>Arun Kumar</span>}
      {showMyraSmithName && <span className={MYRA_SMITH_NAME_CLASS}>Myra Smith</span>}
      {showAkashRaiName && <span className={AKASH_RAI_NAME_CLASS}>Akash Rai</span>}
      {showArunKumarName && <span className={ARUN_KUMAR_ROLE_CLASS}>Sr. PM, Google</span>}
      {showMyraSmithName && <span className={MYRA_SMITH_ROLE_CLASS}>Sr. PM, Google</span>}
      {showAkashRaiName && <span className={AKASH_RAI_ROLE_CLASS}>Sr. PM, Google</span>}
      {figmaAvatarSrc && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={figmaAvatarSrc}
          alt={lifter.name}
          className={LIFTER_CARD_AVATAR_CLASS}
        />
      )}
      {showArunKumarName && <FigmaLifterMatchBadge match={lifter.match} />}
      {showMyraSmithName && <FigmaLifterMatchBadge match={lifter.match} />}
      {showAkashRaiName && <FigmaLifterMatchBadge match={lifter.match} />}
      {showArunKumarName && (
        <p className={ARUN_KUMAR_BIO_CLASS}>
          8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....
        </p>
      )}
      {showMyraSmithName && (
        <p className={MYRA_SMITH_BIO_CLASS}>
          8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....
        </p>
      )}
      {showAkashRaiName && (
        <p className={AKASH_RAI_BIO_CLASS}>
          8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....
        </p>
      )}
      {showMyraSmithName && (
        <>
          <span className={MYRA_SMITH_PRODUCT_STRATEGY_BG_CLASS} aria-hidden />
          <span className={MYRA_SMITH_PRODUCT_STRATEGY_CLASS}>Product Strategy</span>
        </>
      )}
      {showMyraSmithName && (
        <>
          <span className={MYRA_SMITH_LEADERSHIP_BG_CLASS} aria-hidden />
          <span className={MYRA_SMITH_LEADERSHIP_CLASS}>Leadership</span>
        </>
      )}
      {showAkashRaiName && (
        <>
          <span className={AKASH_RAI_PRODUCT_STRATEGY_BG_CLASS} aria-hidden />
          <span className={AKASH_RAI_PRODUCT_STRATEGY_CLASS}>Product Strategy</span>
        </>
      )}
      {showAkashRaiName && (
        <>
          <span className={AKASH_RAI_LEADERSHIP_BG_CLASS} aria-hidden />
          <span className={AKASH_RAI_LEADERSHIP_CLASS}>Leadership</span>
        </>
      )}
      {showArunKumarName && (
        <>
          <span className={ARUN_KUMAR_PRODUCT_STRATEGY_BG_CLASS} aria-hidden />
          <span className={ARUN_KUMAR_PRODUCT_STRATEGY_CLASS}>Product Strategy</span>
        </>
      )}
      {showArunKumarName && (
        <>
          <span className={ARUN_KUMAR_LEADERSHIP_BG_CLASS} aria-hidden />
          <span className={ARUN_KUMAR_LEADERSHIP_CLASS}>Leadership</span>
        </>
      )}
      {showAkashRaiName && <div className={AKASH_RAI_DIVIDER_CLASS} aria-hidden />}
      {showMyraSmithName && <div className={MYRA_SMITH_DIVIDER_CLASS} aria-hidden />}
      {showArunKumarName && <div className={ARUN_KUMAR_DIVIDER_CLASS} aria-hidden />}
      {showAkashRaiName && (
        <svg viewBox="0 0 20 20" className={AKASH_RAI_STAR_CLASS} aria-hidden>
          <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
        </svg>
      )}
      {showMyraSmithName && (
        <svg viewBox="0 0 20 20" className={MYRA_SMITH_STAR_CLASS} aria-hidden>
          <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
        </svg>
      )}
      {showArunKumarName && (
        <svg viewBox="0 0 20 20" className={ARUN_KUMAR_STAR_CLASS} aria-hidden>
          <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
        </svg>
      )}
      {showMyraSmithName && <span className={MYRA_SMITH_RATING_CLASS}>{lifter.rating}</span>}
      {showArunKumarName && <span className={ARUN_KUMAR_RATING_CLASS}>4.8</span>}
      {showAkashRaiName && <span className={AKASH_RAI_RATING_CLASS}>{lifter.rating}</span>}
      {showMyraSmithName && (
        <span className={MYRA_SMITH_SESSIONS_CLASS}>{lifter.sessions} sessions</span>
      )}
      {showArunKumarName && (
        <span className={ARUN_KUMAR_SESSIONS_CLASS}>130 sessions</span>
      )}
      {showAkashRaiName && (
        <span className={AKASH_RAI_SESSIONS_CLASS}>{lifter.sessions} sessions</span>
      )}
      {showMyraSmithName && (
        <Link href="/connect-lifter" className={MYRA_SMITH_VIEW_PROFILE_CLASS}>
          <span className={MYRA_SMITH_VIEW_PROFILE_INNER_CLASS}>
            <span className={MYRA_SMITH_VIEW_PROFILE_TEXT_CLASS}>View Profile</span>
          </span>
        </Link>
      )}
      {showArunKumarName && (
        <Link href="/connect-lifter" className={ARUN_KUMAR_VIEW_PROFILE_CLASS}>
          <span className={ARUN_KUMAR_VIEW_PROFILE_INNER_CLASS}>
            <span className={ARUN_KUMAR_VIEW_PROFILE_TEXT_CLASS}>View Profile</span>
          </span>
        </Link>
      )}
      {showAkashRaiName && (
        <Link href="/connect-lifter" className={AKASH_RAI_VIEW_PROFILE_CLASS}>
          <span className={AKASH_RAI_VIEW_PROFILE_INNER_CLASS}>
            <span className={AKASH_RAI_VIEW_PROFILE_TEXT_CLASS}>View Profile</span>
          </span>
        </Link>
      )}
      {showAkashRaiName && (
        <Link href="/settings" className={AKASH_RAI_BOOK_SESSION_CLASS}>
          <span className={AKASH_RAI_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
        </Link>
      )}
      {showMyraSmithName && (
        <Link href="/settings" className={MYRA_SMITH_BOOK_SESSION_CLASS}>
          <span className={MYRA_SMITH_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
        </Link>
      )}
      {showArunKumarName && (
        <Link href="/settings" className={ARUN_KUMAR_BOOK_SESSION_CLASS}>
          <span className={ARUN_KUMAR_BOOK_SESSION_TEXT_CLASS}>Book Session</span>
        </Link>
      )}
      <div className="flex items-start gap-3">
        {!figmaAvatarSrc && (
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${lifter.color} text-sm font-bold text-text-primary`}
        >
          {lifter.name
            .split(' ')
            .map((n) => n[0])
            .join('')}
        </div>
        )}
        <div className="min-w-0">
          {!useFigmaName && (
            <p className="truncate font-display text-sm font-semibold text-text-primary">{lifter.name}</p>
          )}
          {!showArunKumarName && !showMyraSmithName && !showAkashRaiName && (
            <p className="truncate text-xs text-text-secondary">{lifter.role}</p>
          )}
          {!showArunKumarName && !showMyraSmithName && !showAkashRaiName && (
          <Badge variant="cyan" className="mt-1.5">
            <span aria-hidden>🎯</span>
            <span className="ml-1">{lifter.match}% Match</span>
          </Badge>
          )}
        </div>
      </div>
      {!showArunKumarName && !showMyraSmithName && !showAkashRaiName && (
      <p className="mt-3 flex-1 text-xs leading-relaxed text-text-secondary">{lifter.bio}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {lifter.skills
          .filter(
            (skill) =>
              !(
                (showArunKumarName || showMyraSmithName || showAkashRaiName) &&
                (skill === 'Product Strategy' || skill === 'Leadership')
              ),
          )
          .map((skill) => (
          <span key={skill} className="rounded-md px-2 py-0.5 text-[10px] font-semibold">
            <span className="bg-gradient-to-r from-accent-cyan to-accent-green bg-clip-text text-transparent">
              {skill}
            </span>
          </span>
        ))}
      </div>
      {!showArunKumarName && !showMyraSmithName && !showAkashRaiName && (
      <p className="mt-3 flex items-center gap-1 text-xs text-text-muted">
        <StarIcon />
        <span>{lifter.rating}</span>
        <span className="mx-1">|</span>
        <span>{lifter.sessions} sessions</span>
      </p>
      )}
      {!showArunKumarName && !showMyraSmithName && !showAkashRaiName && (
      <div className="mt-4 flex gap-2">
        <Link
          href="/connect-lifter"
          className="flex-1 rounded-lg border border-white/[0.12] py-2 text-center text-xs font-medium text-text-primary transition-colors hover:bg-elevated"
        >
          View Profile
        </Link>
        <Link
          href="/settings"
          className="flex-1 rounded-lg bg-accent-cyan py-2 text-center text-xs font-medium text-base transition-opacity hover:opacity-90"
        >
          Book Session
        </Link>
      </div>
      )}
    </article>
  );
}

function RiserCard({ riser, className }: { riser: (typeof RISERS)[number]; className: string }) {
  const avatarSrc = RISER_AVATAR_IMAGES[riser.id];

  return (
    <article className={className}>
      <span className={riser.id === '2' ? AARAV_RATHORE_NAME_CLASS : LIFTER_CARD_NAME_CLASS}>
        {riser.name}
      </span>
      <span className={riser.id === '2' ? AARAV_RATHORE_ROLE_CLASS : LIFTER_CARD_ROLE_CLASS}>
        {riser.role}
      </span>
      {avatarSrc && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={avatarSrc} alt={riser.name} className={LIFTER_CARD_AVATAR_CLASS} />
      )}
      <FigmaLifterMatchBadge match={riser.match} />
      <p className={LIFTER_CARD_BIO_CLASS}>{riser.bio}</p>
      <span className={LIFTER_CARD_PRODUCT_STRATEGY_BG_CLASS} aria-hidden />
      <span className={LIFTER_CARD_PRODUCT_STRATEGY_CLASS}>{riser.skills[0]}</span>
      <span className={LIFTER_CARD_LEADERSHIP_BG_CLASS} aria-hidden />
      <span className={LIFTER_CARD_LEADERSHIP_CLASS}>{riser.skills[1]}</span>
      <div className={LIFTER_CARD_DIVIDER_CLASS} aria-hidden />
      <span className={RISER_CARD_CONNECTIONS_CLASS}>{riser.connections} connections</span>
      <Link href="/connect-lifter" className={LIFTER_CARD_VIEW_PROFILE_CLASS}>
        <span className={LIFTER_CARD_VIEW_PROFILE_INNER_CLASS}>
          <span className={LIFTER_CARD_VIEW_PROFILE_TEXT_CLASS}>View Profile</span>
        </span>
      </Link>
      <Link href="/connect-lifter" className={RISER_CARD_CONNECT_CLASS}>
        <span className={RISER_CARD_CONNECT_TEXT_CLASS}>+ Connect</span>
      </Link>
    </article>
  );
}

function CommunityFeedProfile({ lifter }: { lifter: (typeof LIFTERS)[number] }) {
  const avatarSrc = LIFTER_AVATAR_IMAGES[lifter.id];

  return (
    <div className={COMMUNITY_FEED_ROW_CLASS}>
      <div className={COMMUNITY_FEED_ITEM_CLASS}>
        {avatarSrc ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={avatarSrc} alt={lifter.name} className={COMMUNITY_FEED_AVATAR_CLASS} />
        ) : (
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${lifter.color} text-sm font-bold text-[#DDDDDD]`}
          >
            {lifter.name
              .split(' ')
              .map((n) => n[0])
              .join('')}
          </div>
        )}
        <div className="min-w-0">
          <p className={COMMUNITY_FEED_NAME_CLASS}>{lifter.name}</p>
          <p className={COMMUNITY_FEED_ROLE_CLASS}>{lifter.role}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className={COMMUNITY_FEED_VIEW_PROFILE_CLASS}>View Profile</span>
        <span className={COMMUNITY_FEED_BOOK_SESSION_CLASS}>Book Session</span>
      </div>
    </div>
  );
}

function CommunityUnlockCard() {
  const memberAvatars = [LIFTERS[0], LIFTERS[1], LIFTERS[2], LIFTERS[0], LIFTERS[1]];

  return (
    <div className={COMMUNITY_UNLOCK_CARD_CLASS}>
      <h3 className={COMMUNITY_UNLOCK_TITLE_CLASS}>Unlock Community</h3>
      <p className={COMMUNITY_UNLOCK_DESC_CLASS}>
        Connect, learn and grow with a community of ambitious professionals
      </p>
      <div className={COMMUNITY_UNLOCK_MEMBERS_ROW_CLASS}>
        <div className={COMMUNITY_UNLOCK_AVATARS_CLASS}>
          {memberAvatars.map((lifter, index) => {
            const avatarSrc = LIFTER_AVATAR_IMAGES[lifter.id];
            return avatarSrc ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={`unlock-member-${lifter.id}-${index}`}
                src={avatarSrc}
                alt={lifter.name}
                className="h-7 w-7 rounded-full border-2 border-[#11161D] object-cover"
              />
            ) : (
              <span
                key={`unlock-member-${lifter.id}-${index}`}
                className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#11161D] bg-[#0B9BC133] text-[10px] font-bold text-[#0B9BC1]"
              >
                {lifter.name[0]}
              </span>
            );
          })}
        </div>
        <span className={COMMUNITY_UNLOCK_MEMBERS_CLASS}>2800+ active members</span>
      </div>
      <div className="flex h-full flex-col items-center px-8 pt-8 text-center">
        <div className={COMMUNITY_UNLOCK_ICON_CLASS}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-white">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </div>
      </div>
      <Link href="/settings" className={COMMUNITY_UNLOCK_CTA_CLASS}>
        <span className={COMMUNITY_UNLOCK_CTA_TEXT_CLASS}>Upgrade to Unlock</span>
      </Link>
    </div>
  );
}

export default function DashboardSubscriptionUserPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const firstName = user?.firstName ?? 'Priya';
  const displayName = user?.fullName || user?.firstName || 'Alex Smith';
  const missionsRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateMissionScroll = useCallback(() => {
    const el = missionsRef.current;
    if (!el) return;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = missionsRef.current;
    if (!el) return;
    updateMissionScroll();
    el.addEventListener('scroll', updateMissionScroll, { passive: true });
    window.addEventListener('resize', updateMissionScroll);
    return () => {
      el.removeEventListener('scroll', updateMissionScroll);
      window.removeEventListener('resize', updateMissionScroll);
    };
  }, [updateMissionScroll]);

  const scrollMissions = (direction: 'prev' | 'next') => {
    const el = missionsRef.current;
    if (!el) return;
    const card = el.querySelector('article');
    const gap = MISSION_CARDS_GAP_PX;
    const amount = (card?.getBoundingClientRect().width ?? 320) + gap;
    el.scrollBy({ left: direction === 'next' ? amount : -amount, behavior: 'smooth' });
  };

  return (
    <>
      <div className="relative mx-auto w-full max-w-[1502px]">
      <div className={DASHBOARD_BLUR_ORB_CLASS} style={DASHBOARD_BLUR_ORB_BACKDROP_STYLE} aria-hidden />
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

      <div className="relative mx-auto min-h-[2480px] max-w-[1502px] pb-8 pt-[53px]">
      <div className={DASHBOARD_BLUR_ORB_LEFT_CLASS} style={DASHBOARD_BLUR_ORB_BACKDROP_STYLE} aria-hidden />
      <div className="px-[38px]">
      <header className="relative mb-6">
        <h1 className="flex h-[28px] items-center gap-2 text-[30px] font-semibold leading-[60px] tracking-normal text-[#9C9C9C] [font-family:var(--font-outfit)]">
          {getGreeting()}, {firstName}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/waving-hand.png"
            alt=""
            className="h-[28px] w-[28px] shrink-0 object-contain"
            aria-hidden
          />
        </h1>
        <p className="absolute left-[3px] top-[40px] flex h-[20px] w-[268px] items-center text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] [font-family:var(--font-outfit)]">
          Let&apos;s keep building your future.
        </p>
      </header>
      </div>

      <section className="mb-10 ml-[41px] mt-[50px] w-[1359px] shrink-0">
        <div className="relative h-[367px] w-[1415px] shrink-0 overflow-hidden rounded-l-[40px] rounded-r-2xl border border-white/[0.06]">
          <MountainScene />

          <h2 className="absolute left-[29px] top-[43px] z-10 h-[20px] w-[192px] align-middle text-[16px] font-normal leading-[20px] tracking-normal text-[#ACABAB] [font-family:var(--font-outfit)]">
            My Trajectory
          </h2>

          <span className="absolute left-[29px] top-[75px] z-10 flex h-[28px] w-[309px] items-center text-[30px] font-medium leading-[60px] tracking-normal text-[#CFCFCF] [font-family:var(--font-outfit)]">
            Product Manager
          </span>
          <span
            className="absolute left-[285px] top-[75px] z-10 inline-flex h-[31px] w-[31px] items-center justify-center"
            aria-hidden
          >
            <svg width="31" height="31" viewBox="0 0 31 31" fill="none" className="h-full w-full">
              <defs>
                <linearGradient id="trajectory-arrow-grad" x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="1.1%" stopColor="#0B9BC1" />
                  <stop offset="100%" stopColor="#16F3A2" />
                </linearGradient>
              </defs>
              <path
                d="M1 15.5H22M22 15.5L14.5 9.5M22 15.5L14.5 21.5"
                stroke="url(#trajectory-arrow-grad)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="absolute left-[338px] top-[75px] z-10 flex h-[28px] w-[180px] items-center text-[30px] font-medium leading-[60px] tracking-normal text-[#CFCFCF] [font-family:var(--font-outfit)]">
            Senior PM
          </span>

          <p className="absolute left-[233px] top-[167px] z-10 flex h-[28px] w-[230px] items-center text-[16px] font-medium leading-[60px] tracking-normal [font-family:var(--font-outfit)]">
            <span className="bg-[linear-gradient(90deg,#6B38D4_0.71%,#BAA2FF_81.74%)] bg-clip-text text-transparent">
              Career Potential Unlocked
            </span>
          </p>

          <p className="absolute left-[233px] top-[197px] z-10 flex h-[28px] w-[370px] items-center text-[24px] font-normal leading-[60px] tracking-normal text-[#CACACA] [font-family:var(--font-outfit)]">
            Rs. 1.2L of Rs. 16L
          </p>

          <p className="absolute left-[233px] top-[243px] z-10 flex h-[28px] w-[158px] items-center text-[16px] font-medium leading-[60px] tracking-normal [font-family:var(--font-outfit)]">
            <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_100%)] bg-clip-text text-transparent">
              Next Milestone
            </span>
          </p>

          <p className="absolute left-[233px] top-[273px] z-10 flex h-[28px] w-[370px] items-center text-[24px] font-normal leading-[60px] tracking-normal text-[#CACACA] [font-family:var(--font-outfit)]">
            SQL Advanced
          </p>

          <div className="absolute left-[29px] top-[141px] z-10 h-[194px] w-[682px] overflow-hidden rounded-[40px] border border-white/[0.08] bg-[#00000026]">
            <div className="absolute left-[40px] top-[33px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/trajectory-progress-42.png"
                alt="42% complete"
                className="h-[122.18px] w-[122.18px] object-contain opacity-100"
              />
            </div>
          </div>

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/trajectory-reward-chest-transparent.png"
            alt=""
            aria-hidden
            className="pointer-events-none absolute left-[494px] top-[143px] z-10 h-[109px] w-[220px] object-contain opacity-100"
          />

          <Link
            href="/dashboardrise"
            className="absolute left-1/2 top-[43px] z-10 -translate-x-1/2 text-sm font-medium text-text-primary hover:underline"
          >
            View All
          </Link>
        </div>
      </section>

      <span className={TRAJECTORY_WEEKS_TO_GO_BUTTON_CLASS}>2 weeks to go</span>

      <h2 className="absolute left-[41px] top-[526px] z-10 flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] [font-family:var(--font-outfit)]">
        This Week&apos;s Missions
      </h2>
      <p className="absolute left-[41px] top-[552px] z-10 flex h-[34px] w-[191px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] [font-family:var(--font-outfit)]">
        Refreshes on Monday
      </p>

      <div className="px-[38px]">
      <section className="mb-10">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div />
          <div className="flex gap-[10px]">
            <button
              type="button"
              onClick={() => scrollMissions('prev')}
              disabled={!canScrollPrev}
              aria-label="Scroll missions left"
              className={MISSION_SCROLL_PREV_BUTTON_CLASS}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className={MISSION_SCROLL_PREV_ARROW_CLASS} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scrollMissions('next')}
              disabled={!canScrollNext}
              aria-label="Scroll missions right"
              className={MISSION_SCROLL_NEXT_BUTTON_CLASS}
            >
              <svg viewBox="0 0 6 12" fill="none" className={MISSION_SCROLL_NEXT_CHEVRON_CLASS} aria-hidden>
                <path
                  d="M1 1L5 6L1 11"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div ref={missionsRef} className={MISSION_CARDS_ROW_CLASS}>
          {MISSIONS.map((mission) => (
            <article key={mission.id} className={`flex shrink-0 snap-start flex-col ${MISSION_CARD_CLASS}`}>
              <div className="flex items-start gap-2.5">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${mission.iconBg}`}>
                  {'iconSrc' in mission && mission.iconSrc ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={mission.iconSrc} alt="" className="h-4 w-4 object-contain" aria-hidden />
                  ) : (
                    <MissionIcon type={mission.icon} className={`h-4 w-4 ${mission.iconColor}`} />
                  )}
                </div>
                <div className="min-w-0 flex-1 mt-2">
                  <h3 className="font-display text-sm font-semibold leading-snug text-text-primary">{mission.title}</h3>
                  <p className="mt-1.5 text-xs leading-snug text-text-secondary">{mission.description}</p>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <p className="shrink-0 text-xs font-medium">
                      <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent">
                        {mission.tag}
                      </span>
                    </p>
                    <button type="button" className={MISSION_VIEW_DETAILS_CLASS}>
                      View Details
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
      </div>

      <section className="relative py-10 mb-0 box-border h-[496px] shrink-0 bg-[#0B1620] opacity-100">
        <div className={SKILLS_PROGRESS_CLASS}>
          <h2 className={SKILLS_PROGRESS_TITLE_CLASS}>Skills Progress</h2>
          <div
            className="absolute left-[41px] top-[108px] h-[49px] w-[49px] rounded-[14.13px] bg-[#4C5F6D] opacity-100"
            aria-hidden
          />
          <BoxIconBrain className="absolute left-[51px] top-[118px] h-[27.971px] w-[27.971px] text-accent-cyan opacity-100" />
          <span className="absolute left-[107px] top-[110px] flex h-[16px] max-w-[177px] items-center truncate text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]">
            Product Strategy
          </span>
          <span className={SKILLS_PRODUCT_STRATEGY_PCT_CLASS}>72%</span>
          <span className={SKILLS_TOP_SKILL_LABEL_CLASS}>Top Skill</span>
          <div className={SKILLS_PRODUCT_STRATEGY_BAR_TRACK_CLASS} aria-hidden />
          <div
            className="absolute left-[107px] top-[141px] h-[7px] rotate-[0.44deg] rounded-[100px] opacity-100"
            style={{
              width: `${0.72 * SKILL_BAR_TRACK_WIDTH_PX}px`,
              backgroundColor: '#38D5FF',
            }}
            aria-hidden
          />
          <div className={SKILLS_SQL_ICON_BG_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/sql-data-analysis-icon.png"
              alt=""
              className="absolute left-[12px] top-[12px] h-[25px] w-[25px] object-contain opacity-100"
              aria-hidden
            />
          </div>
          <span className="absolute left-[107px] top-[205px] flex h-[16px] max-w-[177px] items-center truncate text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]">
            SQL & Data Analysis
          </span>
          <span className={SKILLS_SQL_PCT_CLASS}>45%</span>
          <span className={SKILLS_FOCUS_AREA_LABEL_CLASS}>Focus Area</span>
          <div className={SKILLS_SQL_BAR_TRACK_CLASS} aria-hidden />
          <div
            className="absolute left-[107px] top-[238px] h-[7px] rotate-[0.44deg] rounded-[100px] opacity-100"
            style={{
              width: `${0.45 * SKILL_BAR_TRACK_WIDTH_PX}px`,
              backgroundColor: '#BC9BFF',
            }}
            aria-hidden
          />
          <span className="absolute left-[107px] top-[300px] flex h-[16px] max-w-[265px] items-center truncate text-[16px] font-normal capitalize leading-[16px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]">
            Stakeholder Management
          </span>
          <span className={SKILLS_STAKEHOLDER_PCT_CLASS}>60%</span>
          <span className={SKILLS_FASTEST_GROWING_LABEL_CLASS}>Fastest Growing</span>
          <div className={SKILLS_STAKEHOLDER_ICON_BG_CLASS}>
            <BoxIconUsers className={SKILLS_STAKEHOLDER_USERS_ICON_CLASS} />
          </div>
          <div className={SKILLS_STAKEHOLDER_BAR_TRACK_CLASS} aria-hidden />
          <div
            className="absolute left-[107px] top-[331px] h-[7px] rotate-[0.44deg] rounded-[100px] opacity-100"
            style={{
              width: `${0.6 * SKILL_BAR_TRACK_WIDTH_PX}px`,
              backgroundColor: '#F7F3BB',
            }}
            aria-hidden
          />
        </div>

        <div className={AI_INSIGHTS_CLASS}>
          <div className={AI_INSIGHTS_BADGE_CLASS}>
            <div className={AI_INSIGHTS_BADGE_INNER_CLASS} aria-hidden />
          </div>
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className={AI_INSIGHTS_SPARKLER_1_CLASS}
            fill="currentColor"
          >
            <path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
          </svg>
          <span className={AI_INSIGHTS_LABEL_CLASS}>AI Insights</span>
          <h3 className={AI_INSIGHTS_HEADLINE_CLASS}>AI Product Management hiring up by 34% in Bangalore</h3>
          <p className={AI_INSIGHTS_BODY_CLASS}>
            Companies like Flipkart, PhonePe, and Razorpay are actively hiring PMs with AI/ML experience.
          </p>
          <span className={AI_INSIGHTS_INDUSTRY_TREND_TAG_CLASS} aria-hidden />
          <span className={AI_INSIGHTS_INDUSTRY_TREND_TEXT_CLASS}>Industry Trend</span>
          <span className={AI_INSIGHTS_RELEVANT_TAG_CLASS} aria-hidden />
          <span className={AI_INSIGHTS_RELEVANT_TEXT_CLASS}>Relevant to you</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/ai-insights-chart.png"
            alt=""
            className={AI_INSIGHTS_CHART_CLASS}
            aria-hidden
          />
        </div>
      </section>

      <div className={RECOMMENDED_LIFTERS_HEADER_CLASS}>
        <h2 className={RECOMMENDED_LIFTERS_TITLE_CLASS}>Recommended Lifters</h2>
        <Link href="/connect-lifter" className={RECOMMENDED_LIFTERS_VIEW_ALL_CLASS}>
          View All
          <span className={RECOMMENDED_LIFTERS_VIEW_ALL_ARROW_CLASS} aria-hidden>
            <svg width="20" height="9.687" viewBox="0 0 20 9.687" fill="none" className="h-full w-full">
              <path
                d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719"
                stroke="#006A62"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </Link>
      </div>
      <p className={RECOMMENDED_LIFTERS_SUBTITLE_CLASS}>
        Mentors matched to your career stage, skills and goals
      </p>

      <div className={RECOMMENDED_LIFTERS_CAROUSEL_CLASS}>
        <div className={RECOMMENDED_LIFTERS_CAROUSEL_ROW_CLASS}>
          {LIFTERS.map((lifter) => (
            <LifterCard
              key={lifter.id}
              lifter={lifter}
              className={POSITIONED_LIFTER_CARD_CLASS[lifter.id]}
              showArunKumarName={lifter.id === '1' || lifter.id === '4'}
            />
          ))}
        </div>
      </div>

      <div id="feeds" className={RECOMMENDED_RISERS_HEADER_CLASS}>
        <h2 className={RECOMMENDED_RISERS_TITLE_CLASS}>Recommended Risers</h2>
        <Link href="/connect-lifter" className={RECOMMENDED_RISERS_VIEW_ALL_CLASS}>
          View All
          <span className={RECOMMENDED_RISERS_VIEW_ALL_ARROW_CLASS} aria-hidden>
            <svg width="20" height="9.687" viewBox="0 0 20 9.687" fill="none" className="h-full w-full">
              <path
                d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719"
                stroke="#006A62"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </Link>
      </div>
      <p className={RECOMMENDED_RISERS_SUBTITLE_CLASS}>
        Peers matched to your career stage, skills and goals
      </p>

      <div className={RECOMMENDED_RISERS_CAROUSEL_CLASS}>
        <div className={RECOMMENDED_RISERS_CAROUSEL_ROW_CLASS}>
          {RISERS.map((riser) => (
            <RiserCard key={riser.id} riser={riser} className={ARUN_KUMAR_CARD_CLASS} />
          ))}
        </div>
      </div>
      </div>
      </div>
    </>
  );
}
