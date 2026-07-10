'use client';

import Link from 'next/link';
import { Fragment } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,1920px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_BANNER_CLASS =
  'absolute left-[389px] top-[245px] z-10 box-border h-[297px] w-[1011px] overflow-hidden rounded-[40px] opacity-100';

const CURRENT_PLAN_BANNER_IMAGE_CLASS =
  'box-border h-[297px] w-[1011px] object-cover opacity-100';

const CURRENT_PLAN_LABEL_CLASS =
  'absolute left-[430px] top-[282px] z-[11] box-border flex h-[20px] w-[192px] items-center text-[16px] font-semibold leading-[20px] tracking-[0px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_RISE_CLASS =
  'absolute left-[430px] top-[314px] z-[11] box-border flex h-[28px] w-[574px] items-center text-[30px] font-medium leading-[60px] tracking-[0px] text-[#16F3A2] opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_PRICE_CLASS =
  'absolute left-[490px] top-[314px] z-[11] box-border flex h-[28px] items-center text-[30px] font-medium leading-[60px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_PRICE_MONTH_CLASS = 'relative top-[5px] text-[14px] text-[#777474]';

const CURRENT_PLAN_RENEWAL_CLASS =
  'absolute left-[430px] top-[354px] z-[11] box-border flex h-[28px] w-[574px] items-center text-[16px] font-normal leading-[60px] tracking-[0px] text-[#777474] opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_FEATURES_LABEL_CLASS =
  'absolute left-[430px] top-[406px] z-[11] box-border flex h-[20px] w-[192px] items-center text-[16px] font-medium leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_AI_TRAJECTORY_BG_CLASS =
  'absolute left-[430px] top-[441px] z-[12] box-border h-[25px] w-[86px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_AI_TRAJECTORY_LABEL_CLASS =
  'absolute left-[435px] top-[443px] z-[13] box-border flex h-[21px] w-[76px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_MILESTONE_TRACKING_BG_CLASS =
  'absolute left-[526px] top-[441px] z-[12] box-border h-[25px] w-[119px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_MILESTONE_TRACKING_LABEL_CLASS =
  'absolute left-[531px] top-[443px] z-[13] box-border flex h-[21px] w-[109px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_CAREER_VALUE_ROI_BG_CLASS =
  'absolute left-[655px] top-[441px] z-[12] box-border h-[25px] w-[119px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_CAREER_VALUE_ROI_LABEL_CLASS =
  'absolute left-[660px] top-[443px] z-[13] box-border flex h-[21px] w-[109px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_WEEKLY_ACTIONS_AI_BG_CLASS =
  'absolute left-[784px] top-[441px] z-[12] box-border h-[25px] w-[119px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_WEEKLY_ACTIONS_AI_LABEL_CLASS =
  'absolute left-[789px] top-[443px] z-[13] box-border flex h-[21px] w-[109px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_PULSE_INSIGHTS_BG_CLASS =
  'absolute left-[430px] top-[481px] z-[12] box-border h-[25px] w-[132px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_PULSE_INSIGHTS_LABEL_CLASS =
  'absolute left-[435px] top-[483px] z-[13] box-border flex h-[21px] w-[121px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEATURE_TAG_LIFTER_BROWSING_BG_CLASS =
  'absolute left-[572px] top-[481px] z-[12] box-border h-[25px] w-[97px] rounded-[6px] bg-[#1D232B] opacity-100';

const FEATURE_TAG_LIFTER_BROWSING_LABEL_CLASS =
  'absolute left-[578px] top-[483px] z-[13] box-border flex h-[21px] w-[85px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const WHAT_YOU_ARE_MISSING_SECTION_CLASS =
  'absolute left-[389px] top-[588px] z-[11] box-border h-[340px] w-[1013px] opacity-100';

const WHAT_YOU_ARE_MISSING_TITLE_CLASS =
  'absolute left-0 top-0 box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const WHAT_YOU_ARE_MISSING_SUBTITLE_CLASS =
  'absolute left-0 top-[34px] box-border flex h-[34px] w-[453px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const WHAT_YOU_ARE_MISSING_CARDS_ROW_CLASS =
  'absolute left-0 top-[96px] box-border flex h-[244px] w-full gap-[31px] opacity-100';

const MISSING_CARD_CLASS =
  'group relative box-border flex h-[244px] w-[230px] shrink-0 flex-col overflow-hidden rounded-[21.47px] border-[0.36px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_10.74px_0px_#00000014] outline-none transition-[background,box-shadow,border-color] hover:border-0 hover:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#052E1F_101.2%)] hover:shadow-[0px_0px_10.74px_0px_#5A5A5A4D]';

const MISSING_CARD_LOCK_BG_CLASS =
  'absolute left-[16px] top-[26px] box-border flex h-[50.6513671875px] w-[50.6513671875px] items-center justify-center rounded-full bg-[#261D48] opacity-100 transition-colors group-hover:bg-[#1B3843]';

const MISSING_CARD_LOCK_ICON_CLASS =
  'relative z-[1] box-border h-6 w-6 object-contain opacity-100 transition-opacity group-hover:opacity-0';

const MISSING_CARD_LOCK_ICON_GRADIENT_CLASS =
  'pointer-events-none absolute left-1/2 top-1/2 z-[2] box-border h-6 w-6 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-opacity group-hover:opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] [mask-image:url(/images/profile-metric-padlock-icon.png)] [mask-size:contain] [mask-repeat:no-repeat] [mask-position:center] [-webkit-mask-image:url(/images/profile-metric-padlock-icon.png)] [-webkit-mask-size:contain] [-webkit-mask-repeat:no-repeat] [-webkit-mask-position:center]';

const MISSING_CARD_TITLE_CLASS =
  'absolute left-[16px] top-[96px] box-border flex h-[16px] w-[190px] items-center text-[16px] font-medium leading-[14.31px] tracking-[0px] text-[#DDDDDD] opacity-100 transition-colors group-hover:text-white [font-family:var(--font-outfit)]';

const MISSING_CARD_DESCRIPTION_CLASS =
  'absolute left-[16px] top-[118px] box-border h-[38px] w-[205px] text-[14px] font-normal leading-[19px] tracking-[0px] text-[#717171] opacity-100 transition-colors group-hover:text-white [font-family:var(--font-outfit)]';

const MISSING_CARD_UPGRADE_BUTTON_CLASS =
  'absolute left-[16px] top-[182px] box-border flex h-[31.49127197265625px] w-[200.8590087890625px] items-center justify-center gap-[5.73px] rounded-[7.16px] bg-[#064655] px-[14.09px] py-[8.59px] opacity-100 outline-none transition-[background-color,opacity] hover:opacity-90 group-hover:bg-white';

const MISSING_CARD_UPGRADE_TEXT_CLASS =
  'box-border flex h-[18px] w-[46px] items-center justify-center text-center text-[11.45px] font-normal leading-[17.18px] tracking-[0px] text-white opacity-100 transition-colors group-hover:text-[#1D1D1D] [font-family:var(--font-outfit)]';

const COMPARE_PLANS_SECTION_CLASS =
  'absolute left-[389px] top-[974px] z-[11] box-border h-[514px] w-[1011px] opacity-100';

const COMPARE_PLANS_TITLE_CLASS =
  'absolute left-0 top-0 box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_PLANS_SUBTITLE_CLASS =
  'absolute left-0 top-[34px] box-border flex h-[34px] w-[453px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_PLANS_CARDS_ROW_CLASS =
  'absolute left-0 top-[96px] box-border flex h-[418px] w-full gap-[36px] opacity-100';

const COMPARE_CARD_CLASS =
  'relative box-border flex h-[418px] w-[313px] shrink-0 flex-col rounded-[32.65px] border-[0.54px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_16.32px_0px_#00000014]';

const COMPARE_CARD_CURRENT_CLASS =
  'relative box-border flex h-[418px] w-[313px] shrink-0 flex-col rounded-[32.65px] border-[0.54px] border-solid border-transparent opacity-100 shadow-[0px_0px_16.32px_0px_#00000014] [background:linear-gradient(#11161D,#11161D)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const COMPARE_CARD_DISCOVER_TITLE_CLASS =
  'absolute left-[24.33px] top-[34px] box-border flex h-[20px] w-[192px] items-center text-[16px] font-semibold leading-[20px] tracking-[0px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_PRICE_CLASS =
  'absolute left-[24px] top-[63.47px] box-border flex h-[28px] w-[220px] items-center text-[30px] font-medium leading-[60px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_TITLE_CLASS =
  'absolute left-[24.33px] top-[34px] box-border flex h-[20px] w-[192px] items-center text-[16px] font-semibold leading-[20px] tracking-[0px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_TITLE_CLASS =
  'absolute left-[24.33px] top-[34px] box-border flex h-[20px] w-[192px] items-center text-[16px] font-semibold leading-[20px] tracking-[0px] bg-[linear-gradient(90deg,#6B38D4_0.71%,#BAA2FF_81.74%)] bg-clip-text text-transparent opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_PRICE_CLASS =
  'absolute left-[24px] top-[63.47px] box-border flex h-[28px] min-w-[209px] w-max items-center whitespace-nowrap opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_PRICE_AMOUNT_CLASS =
  'text-[30px] font-medium leading-[28px] tracking-[0px] text-[#E5BEFB]';

const COMPARE_CARD_ACCELERATE_PRICE_MONTH_CLASS =
  'relative top-[5px] text-[14px] font-medium leading-[28px] tracking-[0px] text-[#777474]';

const COMPARE_CARD_ACCELERATE_FEATURE_1_LABEL_CLASS =
  'absolute left-[43px] top-[110.16px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_FEATURE_2_LABEL_CLASS =
  'absolute left-[43px] top-[143px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_FEATURE_3_LABEL_CLASS =
  'absolute left-[43px] top-[176px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_FEATURE_4_LABEL_CLASS =
  'absolute left-[43px] top-[209px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_FEATURE_5_LABEL_CLASS =
  'absolute left-[43px] top-[242px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_ACCELERATE_FEATURE_6_LABEL_CLASS =
  'absolute left-[43px] top-[275px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_CURRENT_BADGE_BG_CLASS =
  'absolute left-[198px] top-[31px] box-border h-[25px] w-[90px] rounded-[6px] bg-[#1D232B] opacity-100';

const COMPARE_CARD_RISE_CURRENT_BADGE_LABEL_CLASS =
  'absolute left-[205px] top-[33px] box-border flex h-[21px] w-[76px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-[0px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_PRICE_CLASS =
  'absolute left-[24px] top-[63px] box-border flex h-[28px] w-[209px] items-center text-[30px] font-medium leading-[60px] tracking-[0px] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_PRICE_AMOUNT_CLASS = 'text-[#16F3A2]';

const COMPARE_CARD_RISE_PRICE_MONTH_CLASS = 'relative top-[5px] text-[14px] text-[#777474]';

const COMPARE_CARD_RISE_FEATURE_1_LABEL_CLASS =
  'absolute left-[43px] top-[110.16px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_FEATURE_2_LABEL_CLASS =
  'absolute left-[43px] top-[143px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_FEATURE_3_LABEL_CLASS =
  'absolute left-[43px] top-[176px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_FEATURE_4_LABEL_CLASS =
  'absolute left-[43px] top-[209px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_FEATURE_5_LABEL_CLASS =
  'absolute left-[43px] top-[242px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_RISE_FEATURE_6_LABEL_CLASS =
  'absolute left-[43px] top-[275px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#484646] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISABLED_BUTTON_CLASS =
  'absolute left-[23px] top-[330px] box-border flex h-[47.88222122192383px] w-[273.11920166015625px] items-center justify-center gap-[8.71px] rounded-[10.88px] bg-[#252F3D] pt-[13.06px] pr-[21.42px] pb-[13.06px] pl-[21.43px] opacity-100 disabled:cursor-not-allowed';

const COMPARE_CARD_UPGRADE_BUTTON_CLASS =
  'group absolute left-[23px] top-[330px] box-border flex h-[47.88222122192383px] w-[273.11920166015625px] items-center justify-center gap-[8.71px] rounded-[10.88px] bg-[#064655] pt-[13.06px] pr-[21.42px] pb-[13.06px] pl-[21.43px] opacity-100 transition-[background-color] hover:bg-white';

const COMPARE_CARD_UPGRADE_BUTTON_TEXT_CLASS =
  'box-border flex h-[27px] w-[175px] items-center justify-center text-center text-[17.41px] font-normal leading-[26.12px] tracking-[0px] text-white opacity-100 transition-colors group-hover:text-[#1D1D1D] [font-family:var(--font-outfit)]';

const COMPARE_CARD_CURRENT_USERS_ONLY_TEXT_CLASS =
  'box-border flex h-[27px] w-[147px] items-center justify-center text-center text-[17.41px] font-normal leading-[26.12px] tracking-[0px] text-[#979393] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_YOUR_CURRENT_PLAN_TEXT_CLASS =
  'box-border flex h-[27px] w-[137px] items-center justify-center text-center text-[17.41px] font-normal leading-[26.12px] tracking-[0px] text-[#979393] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_1_LABEL_CLASS =
  'absolute left-[43px] top-[110.16px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_2_LABEL_CLASS =
  'absolute left-[43px] top-[143px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_3_LABEL_CLASS =
  'absolute left-[43px] top-[176px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_4_LABEL_CLASS =
  'absolute left-[43px] top-[209px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#484646] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_5_LABEL_CLASS =
  'absolute left-[43px] top-[242px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#484646] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_DISCOVER_FEATURE_6_LABEL_CLASS =
  'absolute left-[43px] top-[275px] box-border flex h-[24px] w-[211px] items-center text-[14px] font-normal leading-[21.76px] tracking-[0px] text-[#484646] opacity-100 [font-family:var(--font-outfit)]';

const COMPARE_CARD_FEATURE_CHECK_ICON_CLASSES = [
  'absolute left-[23px] top-[116px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[149px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[182px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[215px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[248px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[281px] box-border h-3 w-3 object-contain opacity-100',
] as const;

const COMPARE_CARD_FEATURE_EXCLUDED_ICON_CLASSES = [
  'absolute left-[23px] top-[214.84px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[247.84px] box-border h-3 w-3 object-contain opacity-100',
  'absolute left-[23px] top-[280.84px] box-border h-3 w-3 object-contain opacity-100',
] as const;

const PRIMARY_BUTTON_CLASS =
  'mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] bg-[#064655] text-[16px] font-normal text-white transition-opacity hover:opacity-90 [font-family:var(--font-outfit)]';

const DISABLED_BUTTON_CLASS =
  'mt-auto flex h-[44px] w-full items-center justify-center rounded-[10px] border border-solid border-[#5B5B5B] bg-transparent text-[16px] font-normal text-[#7F7F7F] [font-family:var(--font-outfit)]';

const TRUST_PANEL_CLASS =
  'absolute left-[389px] top-[1554px] z-[11] box-border h-[330px] w-[1011px] overflow-hidden rounded-[40px] bg-[#11161D] opacity-100';

const TRUST_PANEL_TITLE_CLASS =
  'absolute left-[341.21px] top-[38px] z-[1] box-border flex h-[34px] w-[329.2264709472656px] items-center justify-center text-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_1_ICON_SHELL_CLASS =
  'absolute left-[72px] top-[122px] z-[1] relative box-border h-[43.994140625px] w-[43.994140625px] opacity-100';

const TRUST_PANEL_ITEM_1_ICON_BG_CLASS =
  'absolute inset-0 box-border h-[43.994140625px] w-[43.994140625px] object-cover opacity-100';

const TRUST_PANEL_ITEM_1_CLOCK_ICON_CLASS =
  'absolute left-[82px] top-[132px] z-[2] box-border h-6 w-6 object-contain opacity-100';

const TRUST_PANEL_ITEM_1_TITLE_CLASS =
  'absolute left-[131.71px] top-[120px] z-[1] box-border flex h-[22px] w-[282.29296875px] items-center text-[20px] font-medium leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_1_DESCRIPTION_CLASS =
  'absolute left-[129px] top-[145px] z-[1] box-border flex h-[23px] w-[332px] items-center text-[16px] font-light leading-[20px] tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_2_ICON_SHELL_CLASS =
  'absolute left-[535px] top-[80px] z-[1] relative box-border h-[43.994140625px] w-[43.994140625px] opacity-100';

const TRUST_PANEL_ITEM_2_CANCEL_ICON_CLASS =
  'absolute left-[545px] top-[132px] z-[2] box-border h-6 w-6 object-contain opacity-100';

const TRUST_PANEL_ITEM_2_TITLE_CLASS =
  'absolute left-[594.71px] top-[120px] z-[1] box-border flex h-[22px] w-[282.29296875px] items-center text-[20px] font-medium leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_2_DESCRIPTION_CLASS =
  'absolute left-[592px] top-[145px] z-[1] box-border flex h-[23px] w-[360px] items-center text-[16px] font-light leading-[20px] tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_3_ICON_SHELL_CLASS =
  'absolute left-[72px] top-[130px] z-[1] relative box-border h-[43.994140625px] w-[43.994140625px] opacity-100';

const TRUST_PANEL_ITEM_3_LOCK_ICON_CLASS =
  'absolute left-[82px] top-[225px] z-[2] box-border h-6 w-6 object-contain opacity-100';

const TRUST_PANEL_ITEM_3_TITLE_CLASS =
  'absolute left-[131.71px] top-[216px] z-[1] box-border flex h-[22px] w-[282.29296875px] items-center text-[20px] font-medium leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_3_DESCRIPTION_CLASS =
  'absolute left-[129px] top-[241px] z-[1] box-border flex h-[23px] w-[351px] items-center text-[16px] font-light leading-[20px] tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_4_ICON_SHELL_CLASS =
  'absolute left-[535px] top-[82px] z-[1] relative box-border h-[43.994140625px] w-[43.994140625px] opacity-100';

const TRUST_PANEL_ITEM_4_VERIFIED_ICON_CLASS =
  'absolute left-[545px] top-[223px] z-[2] box-border h-6 w-6 object-contain opacity-100';

const TRUST_PANEL_ITEM_4_TITLE_CLASS =
  'absolute left-[594.71px] top-[216px] z-[1] box-border flex h-[22px] w-[282.29296875px] items-center text-[20px] font-medium leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const TRUST_PANEL_ITEM_4_DESCRIPTION_CLASS =
  'absolute left-[592px] top-[241px] z-[1] box-border flex h-[23px] w-[332px] items-center text-[16px] font-light leading-[20px] tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const CURRENT_PLAN_FEATURES = [
  'AI Trajectory',
  'Milestone Tracking',
  'Career-Value ROI',
  'Weekly Actions AI',
  'Pulse Insights (3/wk)',
  'Lifter Browsing',
] as const;

const FEATURE_TAG_CONFIG: ReadonlyArray<{
  label: (typeof CURRENT_PLAN_FEATURES)[number];
  bgClass: string;
  labelClass: string;
}> = [
  {
    label: 'AI Trajectory',
    bgClass: FEATURE_TAG_AI_TRAJECTORY_BG_CLASS,
    labelClass: FEATURE_TAG_AI_TRAJECTORY_LABEL_CLASS,
  },
  {
    label: 'Milestone Tracking',
    bgClass: FEATURE_TAG_MILESTONE_TRACKING_BG_CLASS,
    labelClass: FEATURE_TAG_MILESTONE_TRACKING_LABEL_CLASS,
  },
  {
    label: 'Career-Value ROI',
    bgClass: FEATURE_TAG_CAREER_VALUE_ROI_BG_CLASS,
    labelClass: FEATURE_TAG_CAREER_VALUE_ROI_LABEL_CLASS,
  },
  {
    label: 'Weekly Actions AI',
    bgClass: FEATURE_TAG_WEEKLY_ACTIONS_AI_BG_CLASS,
    labelClass: FEATURE_TAG_WEEKLY_ACTIONS_AI_LABEL_CLASS,
  },
  {
    label: 'Pulse Insights (3/wk)',
    bgClass: FEATURE_TAG_PULSE_INSIGHTS_BG_CLASS,
    labelClass: FEATURE_TAG_PULSE_INSIGHTS_LABEL_CLASS,
  },
  {
    label: 'Lifter Browsing',
    bgClass: FEATURE_TAG_LIFTER_BROWSING_BG_CLASS,
    labelClass: FEATURE_TAG_LIFTER_BROWSING_LABEL_CLASS,
  },
];

const MISSING_FEATURES = [
  {
    title: 'Unlimited Lifter Sessions',
    description: 'Book as many expert sessions as you need.',
  },
  {
    title: 'Community Access',
    description: 'Join 2800+ professionals on similar career paths.',
  },
  {
    title: 'Unlimited AI Insights',
    description: 'Get personalised market signals & insights everyday.',
  },
  {
    title: 'Priority AI Regeneration',
    description: 'Refresh your roadmap instantly with priority processing.',
  },
] as const;

const DISCOVER_FEATURES = [
  { label: 'Preview Trajectory', included: true },
  { label: '1 trajectory generation per month', included: true },
  { label: 'Limited Skill Mapping', included: true },
  { label: 'No Milestone Tracking', included: false },
  { label: 'No Lifter Browsing', included: false },
  { label: 'No Pulse Insights', included: false },
] as const;

const RISE_FEATURES = [
  { label: 'Full AI Trajectory', included: true },
  { label: 'Milestone Tracking + ROI', included: true },
  { label: 'Weekly AI Actions', included: true },
  { label: 'Pulse Insights (3/wk)', included: true },
  { label: 'Lifter Browsing', included: true },
  { label: 'No Session Booking', included: false },
] as const;

const ACCELERATE_FEATURES = [
  { label: 'Everything in Rise', included: true },
  { label: 'Unlimited Mentor Sessions', included: true },
  { label: 'Community Access', included: true },
  { label: 'Unlimited Pulse Insights', included: true },
  { label: 'Priority AI regeneration', included: true },
  { label: 'Advanced Career Analytics', included: true },
] as const;

const TRUST_ITEMS = [
  {
    icon: '/images/timer-outline-icon.png',
    title: '30 day money back guarantee',
    description: 'Not satisfied? Get a full refund within 30 days.',
  },
  {
    icon: '/images/trust-cancel-icon.png',
    title: 'Cancel Anytime',
    description: 'You can cancel or change your plan at any time.',
  },
  {
    icon: '/images/trust-lock-icon.png',
    title: 'Secure Payments',
    description: 'Your payment information is encrypted and safe.',
  },
  {
    icon: '/images/trust-verified-icon.png',
    title: 'No Hidden Changes',
    description: 'Transparent pricing. No surprises.',
  },
] as const;

function CompareFeatureExcludedIcons({ rows }: { rows: readonly number[] }) {
  return (
    <>
      {rows.map((row) => (
        <img
          key={row}
          src="/images/compare-feature-excluded-icon.png"
          alt=""
          className={COMPARE_CARD_FEATURE_EXCLUDED_ICON_CLASSES[row]}
          aria-hidden
        />
      ))}
    </>
  );
}

function CompareFeatureCheckIcons({ rows }: { rows: readonly number[] }) {
  return (
    <>
      {rows.map((row) => (
        <img
          key={row}
          src="/images/compare-feature-check-icon.png"
          alt=""
          className={COMPARE_CARD_FEATURE_CHECK_ICON_CLASSES[row]}
          aria-hidden
        />
      ))}
    </>
  );
}

function FeatureList({ features }: { features: ReadonlyArray<{ label: string; included: boolean }> }) {
  return (
    <ul className="mb-6 flex flex-1 flex-col gap-3">
      {features.map(({ label, included }) => (
        <li key={label} className="flex items-center gap-2 text-[14px] [font-family:var(--font-outfit)]">
          {included ? (
            <span className="text-[#16F3A2]" aria-hidden>
              ✓
            </span>
          ) : (
            <span className="text-[#5B5B5B]" aria-hidden>
              ×
            </span>
          )}
          <span className={included ? 'text-[#93A9A2]' : 'text-[#5B5B5B]'}>{label}</span>
        </li>
      ))}
    </ul>
  );
}

export default function SettingsSubscriptionPage() {
  return (
    <div className={PAGE_CLASS}>
      <DashboardTopBar />

      <h1 className={PAGE_HEADER_TITLE_CLASS}>My Account</h1>

      <header className={PAGE_HEADER_CLASS}>
        <p className={PAGE_HEADER_BREADCRUMB_CLASS}>
          <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
            Home
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <span>Settings</span>
        </p>
      </header>

      <p className={PAGE_HEADER_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career.
      </p>

      <AccountSettingsSidebar />

      <section className={CURRENT_PLAN_BANNER_CLASS} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/subscriptions.png"
          alt=""
          className={`${CURRENT_PLAN_BANNER_IMAGE_CLASS} absolute inset-0`}
          aria-hidden
        />
      </section>

      <p className={CURRENT_PLAN_LABEL_CLASS}>Current Plan</p>

      <p className={CURRENT_PLAN_RISE_CLASS}>Rise</p>
      <p className={CURRENT_PLAN_PRICE_CLASS}>
        (Rs. 999 <span className={CURRENT_PLAN_PRICE_MONTH_CLASS}>/ month</span>)
      </p>

      <p className={CURRENT_PLAN_RENEWAL_CLASS}>renews on Dec 24, 2027</p>

      <p className={CURRENT_PLAN_FEATURES_LABEL_CLASS}>Features Included</p>

      {FEATURE_TAG_CONFIG.map(({ label, bgClass, labelClass }) => (
        <Fragment key={label}>
          <div className={bgClass} aria-hidden />
          <span className={labelClass}>{label}</span>
        </Fragment>
      ))}

      <section className={WHAT_YOU_ARE_MISSING_SECTION_CLASS} aria-label="What you are missing">
        <h2 className={WHAT_YOU_ARE_MISSING_TITLE_CLASS}>What you are missing</h2>
        <p className={WHAT_YOU_ARE_MISSING_SUBTITLE_CLASS}>
          Upgrade to Accelerate and unlock your full potential
        </p>
        <div className={WHAT_YOU_ARE_MISSING_CARDS_ROW_CLASS}>
          {MISSING_FEATURES.map(({ title, description }) => (
            <article key={title} className={MISSING_CARD_CLASS}>
              <div className={MISSING_CARD_LOCK_BG_CLASS} aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/profile-metric-padlock-icon.png"
                  alt=""
                  className={MISSING_CARD_LOCK_ICON_CLASS}
                  aria-hidden
                />
                <div className={MISSING_CARD_LOCK_ICON_GRADIENT_CLASS} aria-hidden />
              </div>
              <h3 className={MISSING_CARD_TITLE_CLASS}>{title}</h3>
              <p className={MISSING_CARD_DESCRIPTION_CLASS}>{description}</p>
              <Link href="/pricing" className={MISSING_CARD_UPGRADE_BUTTON_CLASS}>
                <span className={MISSING_CARD_UPGRADE_TEXT_CLASS}>Upgrade</span>
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className={COMPARE_PLANS_SECTION_CLASS} aria-label="Compare plans">
        <h2 className={COMPARE_PLANS_TITLE_CLASS}>Compare Plans</h2>
        <p className={COMPARE_PLANS_SUBTITLE_CLASS}>Choose the plan that fits your goals</p>
        <div className={COMPARE_PLANS_CARDS_ROW_CLASS}>
          <article className={COMPARE_CARD_CLASS}>
            <p className={COMPARE_CARD_DISCOVER_TITLE_CLASS}>Discover</p>
            <p className={COMPARE_CARD_DISCOVER_PRICE_CLASS}>Free Plan</p>
            <CompareFeatureCheckIcons rows={[0, 1, 2]} />
            <span className={COMPARE_CARD_DISCOVER_FEATURE_1_LABEL_CLASS}>Preview Trajectory</span>
            <span className={COMPARE_CARD_DISCOVER_FEATURE_2_LABEL_CLASS}>1 trajectory generation per month</span>
            <span className={COMPARE_CARD_DISCOVER_FEATURE_3_LABEL_CLASS}>Limited Skill Mapping</span>
            <CompareFeatureExcludedIcons rows={[0, 1, 2]} />
            <span className={COMPARE_CARD_DISCOVER_FEATURE_4_LABEL_CLASS}>No Milestone Tracking</span>
            <span className={COMPARE_CARD_DISCOVER_FEATURE_5_LABEL_CLASS}>No Lifter Browsing</span>
            <span className={COMPARE_CARD_DISCOVER_FEATURE_6_LABEL_CLASS}>No Pulse Insights</span>
            <button type="button" disabled className={COMPARE_CARD_DISABLED_BUTTON_CLASS}>
              <span className={COMPARE_CARD_CURRENT_USERS_ONLY_TEXT_CLASS}>Current Users Only</span>
            </button>
          </article>

          <article className={COMPARE_CARD_CURRENT_CLASS}>
            <p className={COMPARE_CARD_RISE_TITLE_CLASS}>Rise</p>
            <div className={COMPARE_CARD_RISE_CURRENT_BADGE_BG_CLASS} aria-hidden />
            <span className={COMPARE_CARD_RISE_CURRENT_BADGE_LABEL_CLASS}>Current Plan</span>
            <p className={COMPARE_CARD_RISE_PRICE_CLASS}>
              <span className={COMPARE_CARD_RISE_PRICE_AMOUNT_CLASS}>Rs. 999</span>
              <span className={COMPARE_CARD_RISE_PRICE_MONTH_CLASS}> / month</span>
            </p>
            <CompareFeatureCheckIcons rows={[0, 1, 2, 3, 4]} />
            <span className={COMPARE_CARD_RISE_FEATURE_1_LABEL_CLASS}>Full AI Trajectory</span>
            <span className={COMPARE_CARD_RISE_FEATURE_2_LABEL_CLASS}>Milestone Tracking + ROI</span>
            <span className={COMPARE_CARD_RISE_FEATURE_3_LABEL_CLASS}>Weekly AI Actions</span>
            <span className={COMPARE_CARD_RISE_FEATURE_4_LABEL_CLASS}>Pulse Insights (3/wk)</span>
            <span className={COMPARE_CARD_RISE_FEATURE_5_LABEL_CLASS}>Lifter Browsing</span>
            <CompareFeatureExcludedIcons rows={[2]} />
            <span className={COMPARE_CARD_RISE_FEATURE_6_LABEL_CLASS}>No Session Booking</span>
            <button type="button" disabled className={COMPARE_CARD_DISABLED_BUTTON_CLASS}>
              <span className={COMPARE_CARD_YOUR_CURRENT_PLAN_TEXT_CLASS}>Your Current Plan</span>
            </button>
          </article>

          <article className={COMPARE_CARD_CLASS}>
            <p className={COMPARE_CARD_ACCELERATE_TITLE_CLASS}>Accelerate</p>
            <p className={COMPARE_CARD_ACCELERATE_PRICE_CLASS}>
              <span className={COMPARE_CARD_ACCELERATE_PRICE_AMOUNT_CLASS}>Rs. 1,999</span>
              <span className={COMPARE_CARD_ACCELERATE_PRICE_MONTH_CLASS}> / month</span>
            </p>
            <CompareFeatureCheckIcons rows={[0, 1, 2, 3, 4, 5]} />
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_1_LABEL_CLASS}>Everything in Rise</span>
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_2_LABEL_CLASS}>Unlimited Mentor Sessions</span>
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_3_LABEL_CLASS}>Community Access</span>
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_4_LABEL_CLASS}>Unlimited Pulse Insights</span>
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_5_LABEL_CLASS}>Priority AI regeneration</span>
            <span className={COMPARE_CARD_ACCELERATE_FEATURE_6_LABEL_CLASS}>Advanced Career Analytics</span>
            <Link href="/pricing" className={COMPARE_CARD_UPGRADE_BUTTON_CLASS}>
              <span className={COMPARE_CARD_UPGRADE_BUTTON_TEXT_CLASS}>Upgrade to Accelerate</span>
            </Link>
          </article>
        </div>
      </section>

      <section className={TRUST_PANEL_CLASS} aria-label="Safe secure hassle free">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/payment-trust-grid-bg.png"
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          aria-hidden
        />
        <h2 className={TRUST_PANEL_TITLE_CLASS}>Safe. Secure. Hassle Free.</h2>
        <div className={TRUST_PANEL_ITEM_1_ICON_SHELL_CLASS} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/trust-icon-bg.png" alt="" className={TRUST_PANEL_ITEM_1_ICON_BG_CLASS} aria-hidden />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/timer-outline-icon.png" alt="" className={TRUST_PANEL_ITEM_1_CLOCK_ICON_CLASS} aria-hidden />
        <p className={TRUST_PANEL_ITEM_1_TITLE_CLASS}>30 day money back guarantee</p>
        <p className={TRUST_PANEL_ITEM_1_DESCRIPTION_CLASS}>
          Not satisfied? Get a full refund within 30 days.
        </p>
        <div className={TRUST_PANEL_ITEM_2_ICON_SHELL_CLASS} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/trust-icon-bg.png" alt="" className={TRUST_PANEL_ITEM_1_ICON_BG_CLASS} aria-hidden />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/trust-cancel-icon.png"
          alt=""
          className={TRUST_PANEL_ITEM_2_CANCEL_ICON_CLASS}
          aria-hidden
        />
        <p className={TRUST_PANEL_ITEM_2_TITLE_CLASS}>Cancel Anytime</p>
        <p className={TRUST_PANEL_ITEM_2_DESCRIPTION_CLASS}>
          You can cancel or change your plan at any time.
        </p>
        <div className={TRUST_PANEL_ITEM_3_ICON_SHELL_CLASS} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/trust-icon-bg.png" alt="" className={TRUST_PANEL_ITEM_1_ICON_BG_CLASS} aria-hidden />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/trust-lock-icon.png"
          alt=""
          className={TRUST_PANEL_ITEM_3_LOCK_ICON_CLASS}
          aria-hidden
        />
        <p className={TRUST_PANEL_ITEM_3_TITLE_CLASS}>Secure Payments</p>
        <p className={TRUST_PANEL_ITEM_3_DESCRIPTION_CLASS}>
          Your payment information is encrypted and safe.
        </p>
        <div className={TRUST_PANEL_ITEM_4_ICON_SHELL_CLASS} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/trust-icon-bg.png" alt="" className={TRUST_PANEL_ITEM_1_ICON_BG_CLASS} aria-hidden />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/trust-verified-icon.png"
          alt=""
          className={TRUST_PANEL_ITEM_4_VERIFIED_ICON_CLASS}
          aria-hidden
        />
        <p className={TRUST_PANEL_ITEM_4_TITLE_CLASS}>No Hidden Changes</p>
        <p className={TRUST_PANEL_ITEM_4_DESCRIPTION_CLASS}>Transparent pricing. No surprises.</p>
      </section>
    </div>
  );
}
