'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { Avatar } from '@/components/ui/Avatar';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[119px] z-10 box-border flex h-[31px] w-[1362px] items-center justify-between opacity-100';

const PAGE_TITLE_CLASS =
  'box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_BREADCRUMB_CLASS =
  'box-border flex h-[20px] w-[280px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_ANALYTICS_CARD_CLASS =
  'absolute left-[40px] top-[179px] z-10 box-border h-[221px] w-[302px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-5 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const FEEDS_ANALYTICS_GRID_CLASS =
  'absolute left-[50px] top-[246px] z-10 box-border grid h-[117px] w-[280px] grid-cols-3 grid-rows-2 overflow-hidden opacity-100';

const FEEDS_SAVED_ARTICLES_CLASS =
  'absolute left-[40px] top-[429px] z-10 box-border h-[358px] w-[302px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const FEEDS_SAVED_ARTICLES_TITLE_CLASS =
  'absolute left-[58px] top-[454.66px] z-[11] box-border flex h-[18.81px] w-[173px] items-center text-[16px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_SAVED_ARTICLES_LIST_CLASS =
  'absolute left-[57px] top-[501px] z-[11] box-border flex h-[251.08px] w-[266px] flex-col gap-[18.92px] opacity-100';

const FEEDS_SAVED_ARTICLE_CARD_CLASS =
  'relative box-border h-[71.08px] w-[266px] shrink-0 rounded-[16.66px] border-[0.28px] border-solid border-[#4F4F4F] bg-[linear-gradient(90deg,#30414E_0%,#121C24_100%)] opacity-100 shadow-[0px_0px_8.33px_0px_#00000014]';

const FEEDS_SAVED_ARTICLE_TITLE_CLASS =
  'absolute left-[18.88px] top-[11.66px] box-border flex h-[27.21px] w-[159.93px] items-center text-[12px] font-medium leading-[15px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_SAVED_ARTICLE_LIKE_COUNT_CLASS =
  'absolute left-[233px] top-[11px] box-border flex h-[16px] w-[20px] items-center text-[12px] font-medium leading-[11.11px] tracking-[0] text-[#D5D5D5] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_SAVED_ARTICLE_HEART_ICON_CLASS =
  'absolute left-[217px] top-[12px] box-border h-[13px] w-[13px] opacity-100';

const FEEDS_SAVED_ARTICLE_HEART_SHAPE_CLASS = 'h-full w-full';

const FEEDS_SAVED_ARTICLE_READ_TIME_CLASS =
  'absolute left-[18.88px] top-[42.2px] box-border flex h-[16.1px] w-[74.41px] items-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[10px] font-medium leading-[11.11px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_SAVED_ARTICLE_READ_BUTTON_CLASS =
  'absolute left-[167px] top-[37px] box-border flex h-[22px] w-[86px] items-center justify-center gap-[4.44px] overflow-hidden rounded-[6.66px] bg-[#064655] px-[10.93px] py-[6.66px] opacity-100';

const FEEDS_SAVED_ARTICLE_READ_BUTTON_LABEL_CLASS =
  'box-border flex h-[14px] w-[66px] shrink-0 items-center justify-center overflow-hidden text-center text-[12px] font-normal leading-[13.33px] tracking-[0] whitespace-nowrap text-[#FDFFFF] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_HEADER_CLASS =
  'absolute left-[1099px] top-[183px] z-[11] box-border h-[59px] w-[302px] rounded-t-[30px] border-b-[0.5px] border-solid border-[#5B5B5B] bg-[#171B22] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const FEEDS_RIGHT_SIDEBAR_CLASS =
  'absolute left-[1099px] top-[242px] z-10 box-border flex h-[826px] w-[302px] flex-col overflow-hidden rounded-b-[30px] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const FEEDS_TRENDING_FLAME_ICON_CLASS =
  'absolute left-[1116px] top-[205px] z-[11] box-border h-[17px] w-[17px] opacity-100';

const FEEDS_TRENDING_TITLE_CLASS =
  'absolute left-[1138px] top-[200px] z-[11] box-border flex h-[28px] w-[218px] items-center text-[16px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_ARTICLES_LIST_CLASS =
  'absolute left-[1117px] top-[290px] z-[11] box-border flex w-[266px] flex-col gap-[18.92px] opacity-100';

const FEEDS_TRENDING_ARTICLE_CARD_CLASS =
  'relative box-border h-[71.08px] w-[266px] shrink-0 rounded-[16.66px] border-[0.28px] border-solid border-[#4F4F4F] bg-[linear-gradient(90deg,#30414E_0%,#121C24_100%)] opacity-100 shadow-[0px_0px_8.33px_0px_#00000014]';

const FEEDS_TRENDING_ARTICLES_TITLE_CLASS =
  'absolute left-[1116px] top-[254px] z-[11] box-border flex h-[28px] w-[218px] items-center text-[14px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_DIVIDER_CLASS =
  'absolute left-[1116px] top-[579px] z-[11] box-border h-0 w-[285px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const FEEDS_TRENDING_DIVIDER_LOWER_CLASS =
  'absolute left-[1116px] top-[659px] z-[11] box-border h-0 w-[285px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const FEEDS_TRENDING_DIVIDER_LIFTER_CLASS =
  'absolute left-[1116px] top-[739px] z-[11] box-border h-0 w-[285px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const FEEDS_TRENDING_DIVIDER_LIFTER_LOWER_CLASS =
  'absolute left-[1116px] top-[871px] z-[11] box-border h-0 w-[285px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const FEEDS_TRENDING_DIVIDER_BOTTOM_CLASS =
  'absolute left-[1116px] top-[951px] z-[11] box-border h-0 w-[285px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const FEEDS_TRENDING_RISERS_TITLE_CLASS =
  'absolute left-[1116px] top-[472px] z-[11] box-border flex h-[28px] w-[218px] items-center text-[14px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_RISERS_SECTION_CLASS =
  'absolute left-[1116px] top-[500px] z-[11] box-border h-[239px] w-[285px] opacity-100';

const FEEDS_TRENDING_PROFILE_NAME_CLASS =
  'absolute left-[1167px] z-[11] box-border flex h-[28px] w-[101px] items-center text-[14px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_RISER_NAME_TOPS = [514, 594, 674] as const;

const FEEDS_TRENDING_LIFTER_NAME_TOPS = [806, 881, 956] as const;

const FEEDS_TRENDING_PROFILE_MATCH_CLASS =
  'absolute left-[1167px] z-[11] box-border flex h-[17px] w-[68px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[14px] font-normal leading-[25.6px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_RISER_MATCH_TOPS = [540, 620, 700] as const;

const FEEDS_TRENDING_LIFTER_MATCH_TOPS = [832, 907, 982] as const;

const FEEDS_TRENDING_RISER_ACTION_TOPS = [529.17, 609.17, 689.17] as const;

const FEEDS_TRENDING_LIFTER_ACTION_TOPS = [821.17, 896.17, 971.17] as const;

const FEEDS_TRENDING_ACTION_BUTTON_CLASS =
  'absolute left-[1299px] z-[11] box-border flex h-[22px] w-[86px] items-center justify-center gap-[4.44px] overflow-hidden rounded-[6.66px] bg-[#064655] px-[10.93px] py-[6.66px] opacity-100';

const FEEDS_TRENDING_CONNECT_LABEL_CLASS =
  'box-border flex h-[14px] w-[52px] shrink-0 items-center justify-center overflow-hidden text-center align-middle text-[12px] font-normal leading-[13.33px] tracking-[0] whitespace-nowrap text-[#FDFFFF] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_VIEW_PROFILE_LABEL_CLASS =
  'box-border flex shrink-0 items-center justify-center overflow-hidden text-center text-[12px] font-normal leading-[13.33px] tracking-[0] whitespace-nowrap text-[#FDFFFF] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_PROFILE_AVATAR_CLASS =
  'absolute left-[1116px] z-[11] box-border h-[41px] w-[41px] shrink-0 rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] p-px opacity-100';

const FEEDS_TRENDING_RISER_AVATAR_TOPS = [517, 597, 677] as const;

const FEEDS_TRENDING_LIFTER_AVATAR_TOPS = [809, 889, 969] as const;

const FEEDS_TRENDING_LIFTERS_TITLE_CLASS =
  'absolute left-[1116px] top-[764px] z-[11] box-border flex h-[28px] w-[218px] items-center text-[14px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_TRENDING_LIFTERS_SECTION_CLASS =
  'absolute left-[1116px] top-[792px] z-[11] box-border h-[218px] w-[285px] opacity-100';

const DETAIL_COLUMN_CLASS =
  'absolute left-[374px] top-[179px] z-10 box-border flex w-[692px] flex-col opacity-100';

const DETAIL_HERO_CLASS =
  'box-border h-[316px] w-[692px] overflow-hidden rounded-[10px] object-cover opacity-100';

const DETAIL_TITLE_CLASS =
  'absolute left-[374px] top-[521px] z-[11] box-border flex h-[28px] w-[524px] items-center text-[24px] font-normal leading-[15px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_READ_TIME_CLASS =
  'absolute left-[980px] top-[527px] z-[11] box-border flex h-4 w-[86px] items-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-medium leading-[11.11px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_AUTHOR_AVATAR_CLASS =
  'absolute left-[374px] top-[576px] z-[11] box-border h-[36px] w-[36px] overflow-hidden rounded-[44.31px] opacity-100';

const DETAIL_AUTHOR_NAME_CLASS =
  'absolute left-[420px] top-[569px] z-[11] box-border flex h-[28px] w-[291px] items-center text-[16px] font-medium leading-[60px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_AUTHOR_ROLE_CLASS =
  'absolute left-[420px] top-[595px] z-[11] box-border flex h-[22px] w-[185px] items-center text-[14px] font-normal leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_AUTHOR_SEPARATOR_DOT_CLASS =
  'absolute left-[588px] top-[606px] z-[11] box-border h-1 w-1 rounded-full bg-[#898585] opacity-100';

const DETAIL_AUTHOR_TIME_CLASS =
  'absolute left-[600px] top-[596px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[14px] font-normal leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_BOOKMARK_CLASS =
  'absolute left-[969px] top-[584px] z-[11] box-border flex h-[45px] w-[97px] items-center text-[20px] font-medium leading-[31.13px] tracking-[0px] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_BOOKMARK_ICON_CLASS =
  'absolute left-[938px] top-[595.51px] z-[11] box-border h-[25px] w-[25px] opacity-100';

const DETAIL_AUTHOR_DIVIDER_CLASS =
  'absolute left-[374px] top-[644px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const DETAIL_ENGAGEMENT_DIVIDER_CLASS =
  'absolute left-[374px] top-[1510px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const DETAIL_COMMENTS_DIVIDER_CLASS =
  'absolute left-[374px] top-[2054px] z-10 box-border h-0 w-[692px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const DETAIL_COMMENT_DIVIDER_UPPER_CLASS =
  'absolute left-[374px] top-[1925px] z-10 box-border h-0 w-[692px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const DETAIL_COMMENT_DIVIDER_MID_CLASS =
  'absolute left-[374px] top-[1795px] z-10 box-border h-0 w-[692px] border-t-[0.32px] border-solid border-[#454545] opacity-100';

const DETAIL_BODY_CLASS =
  'absolute left-[374px] top-[661px] z-[11] box-border h-[211px] w-[692px] text-[16px] font-normal leading-[24px] tracking-[0px] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_BODY_CONTINUE_CLASS =
  'absolute left-[374px] top-[882px] z-[11] box-border h-[631px] w-[692px] opacity-100';

const DETAIL_HEADING_CLASS =
  'box-border text-[20px] font-medium leading-[24px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_SECTION_TEXT_CLASS =
  'box-border text-[16px] font-normal leading-[24px] tracking-[0px] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_LIST_CLASS =
  'mt-2 box-border list-none space-y-0 pl-0 text-[16px] font-normal leading-[24px] tracking-[0px] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_ENGAGEMENT_CLASS =
  'absolute left-[374px] top-[1425px] z-[11] box-border flex h-[45.13px] w-[249px] items-center gap-[16px] opacity-100';

const DETAIL_ENGAGEMENT_ITEM_CLASS =
  'box-border flex h-[29px] items-center gap-1 opacity-100';

const DETAIL_COMMENT_COMPOSER_CLASS =
  'absolute left-[374px] top-[1545px] z-[11] box-border flex h-[53px] w-[692px] items-center opacity-100';

const DETAIL_COMMENT_INPUT_CLASS =
  'absolute left-[432px] top-[1545px] z-[11] box-border h-[53px] w-[634px] rounded-[15.37px] border-[1.28px] border-solid border-[#2A2A2A] bg-[#12171E] px-4 text-[14px] font-normal leading-[100%] tracking-[0px] text-white placeholder:h-[18px] placeholder:w-[224.16px] placeholder:text-[14px] placeholder:font-normal placeholder:leading-[100%] placeholder:tracking-[0px] placeholder:text-[#535B59] outline-none opacity-100 [font-family:var(--font-outfit)] placeholder:[font-family:var(--font-outfit)]';

const DETAIL_COMMENTS_TITLE_CLASS =
  'absolute left-[374px] top-[1627px] z-[11] box-border flex h-[28px] w-[387px] items-center text-[20px] font-medium leading-[60px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_AVATAR_CLASS =
  'box-border h-[45px] w-[45px] shrink-0 overflow-hidden rounded-full opacity-100';

const DETAIL_COMMENT_AVATAR_LAST_CLASS =
  'absolute left-[374px] top-[1943px] z-[11] box-border h-[45px] w-[45px] overflow-hidden rounded-full opacity-100';

const DETAIL_COMMENT_AVATAR_MID_CLASS =
  'absolute left-[374px] top-[1813px] z-[11] box-border h-[45px] w-[45px] overflow-hidden rounded-full opacity-100';

const DETAIL_COMMENT_AVATAR_FIRST_CLASS =
  'absolute left-[374px] top-[1684px] z-[11] box-border h-[45px] w-[45px] overflow-hidden rounded-full opacity-100';

const DETAIL_COMMENT_NAME_LAST_CLASS =
  'absolute left-[433px] top-[1952px] z-[11] box-border flex h-[28px] w-[64px] items-center text-[14px] font-medium leading-[60px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_NAME_MID_CLASS =
  'absolute left-[433px] top-[1822px] z-[11] box-border flex h-[28px] w-[87px] items-center text-[14px] font-medium leading-[60px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_NAME_FIRST_CLASS =
  'absolute left-[433px] top-[1693px] z-[11] box-border flex h-[28px] w-[64px] items-center text-[14px] font-medium leading-[60px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_TIME_LAST_CLASS =
  'absolute left-[502px] top-[1956px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[12px] font-normal leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_TIME_MID_CLASS =
  'absolute left-[518px] top-[1826px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[12px] font-normal leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_TIME_FIRST_CLASS =
  'absolute left-[502px] top-[1697px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[12px] font-normal leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_BODY_LAST_CLASS =
  'absolute left-[434px] top-[1982px] z-[11] box-border flex h-[27px] w-[634px] items-center text-[14px] font-light leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_BODY_MID_CLASS =
  'absolute left-[433px] top-[1853px] z-[11] box-border flex h-[27px] w-[634px] items-center text-[14px] font-light leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_BODY_FIRST_CLASS =
  'absolute left-[434px] top-[1723px] z-[11] box-border flex h-[27px] w-[634px] items-center text-[14px] font-light leading-[20px] tracking-[0px] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const DETAIL_COMMENT_ACTIONS_LAST_CLASS =
  'absolute left-[431px] top-[2013px] z-[11] box-border flex h-[24.19px] w-[106px] items-center gap-4 opacity-100';

const DETAIL_COMMENT_ACTIONS_MID_CLASS =
  'absolute left-[430px] top-[1885px] z-[11] box-border flex h-[24.19px] w-[106px] items-center gap-4 opacity-100';

const DETAIL_COMMENT_ACTIONS_FIRST_CLASS =
  'absolute left-[431px] top-[1754px] z-[11] box-border flex h-[24.19px] w-[106px] items-center gap-4 opacity-100';

const DETAIL_LOAD_MORE_CLASS =
  'absolute left-[652px] top-[2092px] z-[11] box-border flex h-[17px] w-[137px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[14px] font-normal leading-[25.6px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_ICON_MASK_STYLE = {
  WebkitMaskSize: 'contain',
  maskSize: 'contain',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskPosition: 'center',
  maskPosition: 'center',
} as const;

const ANALYTICS = [
  { label: 'Impressions', value: '1.2k' },
  { label: 'Posts', value: '24' },
  { label: 'Articles', value: '18' },
  { label: 'Comments', value: '100' },
  { label: 'Likes', value: '180' },
  { label: 'Saves', value: '14' },
] as const;

const SAVED_ARTICLES = [
  '5 PM Interview mistakes (and how to avoid them)',
  'How I moved from Engineering to Product...',
  'Roadmap to become a Senior PM in 2026',
] as const;

const TRENDING_ARTICLES = [
  '5 PM Interview mistakes that cost you the offer',
  'Roadmap to become a Senior PM in 2026',
] as const;

const RISERS = [
  { name: 'Madhari Roy', match: '94% Match', avatar: '/images/myra-smith-avatar.png' },
  { name: 'Mia Sharma', match: '94% Match', avatar: '/images/akash-rai-avatar.png' },
  { name: 'Rohit Kapoor', match: '94% Match', avatar: '/images/arun-kumar-avatar.png' },
] as const;

const LIFTERS = [
  { name: 'Madhari Roy', match: '94% Match', avatar: '/images/myra-smith-avatar.png' },
  { name: 'Mukesh Sharma', match: '94% Match', avatar: '/images/akash-rai-avatar.png' },
  { name: 'Rohit Kapoor', match: '94% Match', avatar: '/images/arun-kumar-avatar.png' },
] as const;

const COMMENTS = [
  {
    id: '1',
    name: 'Akash Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/akash-rai-avatar.png',
  },
  {
    id: '2',
    name: 'Madhav Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    time: '1 hr',
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    avatar: '/images/akash-rai-avatar.png',
  },
] as const;

function AnalyticsMetricsGrid() {
  return (
    <div className={FEEDS_ANALYTICS_GRID_CLASS}>
      {ANALYTICS.map((item, index) => {
        const row = Math.floor(index / 3);
        const col = index % 3;
        const isCheckerDark = (row + col) % 2 === 0;

        return (
          <div
            key={item.label}
            className={`flex flex-col items-center justify-center ${
              isCheckerDark ? 'bg-[#131A22]' : 'bg-[#0C1219]'
            } ${col < 2 ? 'border-r border-solid border-[#323232]' : ''} ${row < 1 ? 'border-b border-solid border-[#323232]' : ''}`}
          >
            <p className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text font-outfit text-[18px] font-semibold leading-none text-transparent">
              {item.value}
            </p>
            <p className="mt-1 font-outfit text-[11px] text-[#8C8C8C]">{item.label}</p>
          </div>
        );
      })}
    </div>
  );
}

function SavedArticleHeartIcon() {
  return (
    <div className={FEEDS_SAVED_ARTICLE_HEART_ICON_CLASS} aria-hidden>
      <svg viewBox="0 0 16 16" fill="none" className={FEEDS_SAVED_ARTICLE_HEART_SHAPE_CLASS}>
        <path
          d="M8 13.5s-5-3.2-5-6.8a3 3 0 0 1 5.2-2.1A3 3 0 0 1 13 6.7c0 3.6-5 6.8-5 6.8Z"
          fill="#FF0404"
        />
      </svg>
    </div>
  );
}

function HeartIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <path
        d="M8 13.5s-5-3.2-5-6.8a3 3 0 0 1 5.2-2.1A3 3 0 0 1 13 6.7c0 3.6-5 6.8-5 6.8Z"
        fill="#FF4D6D"
      />
    </svg>
  );
}

function FeedsCommentIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-[#898585] ${className}`}
      style={{
        ...FEEDS_ICON_MASK_STYLE,
        WebkitMaskImage: 'url(/images/feeds-comment-icon.png)',
        maskImage: 'url(/images/feeds-comment-icon.png)',
      }}
    />
  );
}

function FeedsRepostIcon({ className = 'h-[13px] w-[13px] shrink-0' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-[#898585] ${className}`}
      style={{
        ...FEEDS_ICON_MASK_STYLE,
        WebkitMaskImage: 'url(/images/feeds-repost-icon.png)',
        maskImage: 'url(/images/feeds-repost-icon.png)',
      }}
    />
  );
}

function SavedArticleCard({
  title,
  likes = '100',
  readTime = '5 min read',
}: {
  title: string;
  likes?: string;
  readTime?: string;
}) {
  return (
    <div className={FEEDS_SAVED_ARTICLE_CARD_CLASS}>
      <p className={FEEDS_SAVED_ARTICLE_TITLE_CLASS}>{title}</p>
      <SavedArticleHeartIcon />
      <span className={FEEDS_SAVED_ARTICLE_LIKE_COUNT_CLASS}>{likes}</span>
      <span className={FEEDS_SAVED_ARTICLE_READ_TIME_CLASS}>{readTime}</span>
      <button type="button" className={FEEDS_SAVED_ARTICLE_READ_BUTTON_CLASS}>
        <span className={FEEDS_SAVED_ARTICLE_READ_BUTTON_LABEL_CLASS}>Read Insight</span>
      </button>
    </div>
  );
}

function TrendingArticleCard({
  title,
  likes = '100',
  readTime = '5 min read',
}: {
  title: string;
  likes?: string;
  readTime?: string;
}) {
  return (
    <div className={FEEDS_TRENDING_ARTICLE_CARD_CLASS}>
      <p className={FEEDS_SAVED_ARTICLE_TITLE_CLASS}>{title}</p>
      <SavedArticleHeartIcon />
      <span className={FEEDS_SAVED_ARTICLE_LIKE_COUNT_CLASS}>{likes}</span>
      <span className={FEEDS_SAVED_ARTICLE_READ_TIME_CLASS}>{readTime}</span>
      <button type="button" className={FEEDS_SAVED_ARTICLE_READ_BUTTON_CLASS}>
        <span className={FEEDS_SAVED_ARTICLE_READ_BUTTON_LABEL_CLASS}>Read Insight</span>
      </button>
    </div>
  );
}

function TrendingProfileMatch({ match, top }: { match: string; top: number }) {
  return (
    <p className={FEEDS_TRENDING_PROFILE_MATCH_CLASS} style={{ top: `${top}px` }}>
      {match}
    </p>
  );
}

function TrendingProfileName({ name, top }: { name: string; top: number }) {
  return (
    <p className={FEEDS_TRENDING_PROFILE_NAME_CLASS} style={{ top: `${top}px` }}>
      {name}
    </p>
  );
}

function TrendingProfileAvatar({
  src,
  alt,
  top,
}: {
  src: string;
  alt: string;
  top: number;
}) {
  return (
    <div className={FEEDS_TRENDING_PROFILE_AVATAR_CLASS} style={{ top: `${top}px` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="h-full w-full rounded-full object-cover" />
    </div>
  );
}

function TrendingProfileActionButton({ label, top }: { label: string; top: number }) {
  const labelClass =
    label === '+Connect' ? FEEDS_TRENDING_CONNECT_LABEL_CLASS : FEEDS_TRENDING_VIEW_PROFILE_LABEL_CLASS;

  return (
    <button type="button" className={FEEDS_TRENDING_ACTION_BUTTON_CLASS} style={{ top: `${top}px` }}>
      <span className={labelClass}>{label}</span>
    </button>
  );
}

function SuggestionRow({
  name,
  match,
  avatar,
  actionLabel,
  hideName = false,
  hideMatch = false,
  hideAction = false,
  hideAvatar = false,
}: {
  name: string;
  match: string;
  avatar: string;
  actionLabel: string;
  hideName?: boolean;
  hideMatch?: boolean;
  hideAction?: boolean;
  hideAvatar?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        {!hideAvatar && <Avatar name={name} src={avatar} size="sm" />}
        <div className="min-w-0">
          {!hideName && <p className="truncate font-outfit text-[14px] font-medium text-white">{name}</p>}
          {!hideMatch && <p className="font-outfit text-[12px] text-[#16F3A2]">{match}</p>}
        </div>
      </div>
      {!hideAction && (
        <button
          type="button"
          className="shrink-0 rounded-[8px] border border-solid border-transparent px-3 py-1.5 font-outfit text-[12px] text-[#16F3A2] [background:linear-gradient(#0C1420,#0C1420)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function FeedsDetailsPage() {
  return (
    <div className="relative min-h-[max(100vh,2300px)] w-full overflow-x-hidden bg-dash-header-bg">
      <DashboardTopBar />

      <header className={PAGE_HEADER_CLASS}>
        <h1 className={PAGE_TITLE_CLASS}>Feeds</h1>
        <p className={PAGE_BREADCRUMB_CLASS}>
          <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
            Home
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <Link href="/feeds-all" className="transition-colors hover:text-white">
            Feeds
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <Link href="/feeds-articles" className="text-[#7F7F7F] transition-colors hover:text-white">
            Articles
          </Link>
        </p>
      </header>

      <section className={FEEDS_ANALYTICS_CARD_CLASS}>
        <h2 className="font-outfit text-[18px] font-semibold text-white">My Analytics</h2>
      </section>
      <AnalyticsMetricsGrid />

      <aside className={FEEDS_SAVED_ARTICLES_CLASS} aria-label="Saved Articles" />
      <h2 className={FEEDS_SAVED_ARTICLES_TITLE_CLASS}>Saved Articles</h2>
      <div className={FEEDS_SAVED_ARTICLES_LIST_CLASS}>
        {SAVED_ARTICLES.map((title) => (
          <SavedArticleCard key={title} title={title} />
        ))}
      </div>

      <h2 className={DETAIL_TITLE_CLASS}>5 PM Interview mistakes (and how to avoid them)</h2>
      <p className={DETAIL_READ_TIME_CLASS}>10 min read</p>
      <p className={DETAIL_AUTHOR_NAME_CLASS}>Priya Kapoor</p>
      <p className={DETAIL_AUTHOR_ROLE_CLASS}>Product Designer, Swiggy</p>
      <div className={DETAIL_AUTHOR_SEPARATOR_DOT_CLASS} aria-hidden />
      <p className={DETAIL_AUTHOR_TIME_CLASS}>2 hr</p>
      <div className={DETAIL_AUTHOR_AVATAR_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/myra-smith-avatar.png"
          alt="Priya Kapoor"
          className="h-full w-full object-cover"
        />
      </div>
      <button type="button" className={DETAIL_BOOKMARK_CLASS}>
        Bookmark
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/feeds-bookmark-icon.svg"
        alt=""
        className={DETAIL_BOOKMARK_ICON_CLASS}
        aria-hidden
      />
      <div className={DETAIL_AUTHOR_DIVIDER_CLASS} aria-hidden />
      <div className={DETAIL_BODY_CLASS}>
        <p>
          Landing a Product Manager role isn&apos;t just about knowing frameworks and buzzwords.
          Most candidates fail interviews not because they lack knowledge, but because they
          communicate it poorly.
        </p>
        <p className="mt-6">
          After reviewing hundreds of PM interview experiences and mentoring aspiring product
          managers, I&apos;ve noticed the same mistakes appear repeatedly.
        </p>
        <p className="mt-6">
          Here are the five most common PM interview mistakes—and how you can avoid them.
        </p>
      </div>

      <div className={DETAIL_BODY_CONTINUE_CLASS}>
        <h3 className={DETAIL_HEADING_CLASS}>1. Jumping Straight To The Solution</h3>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>
          One of the biggest mistakes candidates make is rushing into feature ideas before fully
          understanding the problem.
        </p>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>When asked:</p>
        <p className={`mt-2 ${DETAIL_SECTION_TEXT_CLASS}`}>&quot;How would you improve Spotify?&quot;</p>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>
          Many candidates immediately start suggesting new features.
          <br />
          Strong PMs do something different.
        </p>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>They first ask:</p>
        <ul className={DETAIL_LIST_CLASS}>
          <li>Who is the user?</li>
          <li>What problem are we solving?</li>
          <li>What business goal are we optimizing for?</li>
          <li>How will success be measured?</li>
        </ul>
        <h3 className={`mt-8 ${DETAIL_HEADING_CLASS}`}>How To Avoid It</h3>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>
          Slow down. Spend the first few minutes clarifying assumptions and defining the problem
          space before proposing solutions.
        </p>
        <p className={`mt-4 ${DETAIL_SECTION_TEXT_CLASS}`}>
          Interviewers are evaluating your thinking process, not your creativity alone.
        </p>
      </div>

      <div className={DETAIL_ENGAGEMENT_CLASS}>
        <button type="button" className={DETAIL_ENGAGEMENT_ITEM_CLASS}>
          <HeartIcon className="h-4 w-4 shrink-0" />
          <span className="font-outfit text-[14px] text-[#BCBCBC]">100</span>
        </button>
        <button type="button" className={DETAIL_ENGAGEMENT_ITEM_CLASS}>
          <FeedsCommentIcon />
          <span className="font-outfit text-[14px] text-[#BCBCBC]">30</span>
        </button>
        <button type="button" className={DETAIL_ENGAGEMENT_ITEM_CLASS}>
          <FeedsRepostIcon className="h-[13px] w-[13px] shrink-0 rotate-90" />
          <span className="font-outfit text-[14px] text-[#BCBCBC]">10</span>
        </button>
      </div>
      <div className={DETAIL_ENGAGEMENT_DIVIDER_CLASS} aria-hidden />

      <article className={DETAIL_COLUMN_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/feeds-article-thumbnail.png"
          alt="5 PM Interview mistakes (and how to avoid them)"
          className={DETAIL_HERO_CLASS}
        />
      </article>

      <div className={DETAIL_COMMENT_COMPOSER_CLASS}>
        <div className={DETAIL_COMMENT_AVATAR_CLASS}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/myra-smith-avatar.png"
            alt="You"
            className="h-full w-full object-cover"
          />
        </div>
      </div>
      <input
        type="text"
        placeholder="Add your thoughts..."
        className={DETAIL_COMMENT_INPUT_CLASS}
      />
      <h3 className={DETAIL_COMMENTS_TITLE_CLASS}>All Comments</h3>

      <div className={DETAIL_COMMENT_ACTIONS_FIRST_CLASS}>
        <button type="button" className="flex items-center gap-1">
          <HeartIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="font-outfit text-[12px] text-[#BCBCBC]">100</span>
        </button>
        <button
          type="button"
          className="font-outfit text-[12px] text-[#868686] transition-colors hover:text-white"
        >
          Reply
        </button>
      </div>
      <p className={DETAIL_COMMENT_BODY_FIRST_CLASS}>{COMMENTS[0].body}</p>
      <p className={DETAIL_COMMENT_NAME_FIRST_CLASS}>{COMMENTS[0].name}</p>
      <p className={DETAIL_COMMENT_TIME_FIRST_CLASS}>{COMMENTS[0].time}</p>
      <div className={DETAIL_COMMENT_AVATAR_FIRST_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={COMMENTS[0].avatar}
          alt={COMMENTS[0].name}
          className="h-full w-full object-cover"
        />
      </div>
      <div className={DETAIL_COMMENT_ACTIONS_MID_CLASS}>
        <button type="button" className="flex items-center gap-1">
          <HeartIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="font-outfit text-[12px] text-[#BCBCBC]">100</span>
        </button>
        <button
          type="button"
          className="font-outfit text-[12px] text-[#868686] transition-colors hover:text-white"
        >
          Reply
        </button>
      </div>
      <p className={DETAIL_COMMENT_BODY_MID_CLASS}>{COMMENTS[1].body}</p>
      <p className={DETAIL_COMMENT_NAME_MID_CLASS}>{COMMENTS[1].name}</p>
      <p className={DETAIL_COMMENT_TIME_MID_CLASS}>{COMMENTS[1].time}</p>
      <div className={DETAIL_COMMENT_AVATAR_MID_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={COMMENTS[1].avatar}
          alt={COMMENTS[1].name}
          className="h-full w-full object-cover"
        />
      </div>
      <div className={DETAIL_COMMENT_DIVIDER_MID_CLASS} aria-hidden />
      <div className={DETAIL_COMMENT_AVATAR_LAST_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={COMMENTS[2].avatar}
          alt={COMMENTS[2].name}
          className="h-full w-full object-cover"
        />
      </div>
      <div className={DETAIL_COMMENT_DIVIDER_UPPER_CLASS} aria-hidden />
      <p className={DETAIL_COMMENT_NAME_LAST_CLASS}>{COMMENTS[2].name}</p>
      <p className={DETAIL_COMMENT_TIME_LAST_CLASS}>{COMMENTS[2].time}</p>
      <p className={DETAIL_COMMENT_BODY_LAST_CLASS}>{COMMENTS[2].body}</p>
      <div className={DETAIL_COMMENT_ACTIONS_LAST_CLASS}>
        <button type="button" className="flex items-center gap-1">
          <HeartIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="font-outfit text-[12px] text-[#BCBCBC]">100</span>
        </button>
        <button
          type="button"
          className="font-outfit text-[12px] text-[#868686] transition-colors hover:text-white"
        >
          Reply
        </button>
      </div>

      <button type="button" className={DETAIL_LOAD_MORE_CLASS}>
        Load All Comments
      </button>
      <div className={DETAIL_COMMENTS_DIVIDER_CLASS} aria-hidden />

      <div className={FEEDS_TRENDING_HEADER_CLASS} aria-hidden />
      <aside className={FEEDS_RIGHT_SIDEBAR_CLASS} aria-label="Trending" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/feeds-trending-flame-icon.png"
        alt=""
        className={FEEDS_TRENDING_FLAME_ICON_CLASS}
      />
      <h2 className={FEEDS_TRENDING_TITLE_CLASS}>Trending this week</h2>
      <h3 className={FEEDS_TRENDING_ARTICLES_TITLE_CLASS}>Articles</h3>
      <h3 className={FEEDS_TRENDING_RISERS_TITLE_CLASS}>Risers</h3>
      <h3 className={FEEDS_TRENDING_LIFTERS_TITLE_CLASS}>Lifters</h3>
      {RISERS.map((person, index) => (
        <TrendingProfileName key={`riser-name-${person.name}`} name={person.name} top={FEEDS_TRENDING_RISER_NAME_TOPS[index]} />
      ))}
      {RISERS.map((person, index) => (
        <TrendingProfileMatch key={`riser-match-${person.name}`} match={person.match} top={FEEDS_TRENDING_RISER_MATCH_TOPS[index]} />
      ))}
      {RISERS.map((person, index) => (
        <TrendingProfileActionButton
          key={`riser-action-${person.name}`}
          label="+Connect"
          top={FEEDS_TRENDING_RISER_ACTION_TOPS[index]}
        />
      ))}
      {LIFTERS.map((person, index) => (
        <TrendingProfileActionButton
          key={`lifter-action-${person.name}`}
          label="View Profile"
          top={FEEDS_TRENDING_LIFTER_ACTION_TOPS[index]}
        />
      ))}
      {RISERS.map((person, index) => (
        <TrendingProfileAvatar
          key={`riser-avatar-${person.name}`}
          src={person.avatar}
          alt={person.name}
          top={FEEDS_TRENDING_RISER_AVATAR_TOPS[index]}
        />
      ))}
      {LIFTERS.map((person, index) => (
        <TrendingProfileAvatar
          key={`lifter-avatar-${person.name}`}
          src={person.avatar}
          alt={person.name}
          top={FEEDS_TRENDING_LIFTER_AVATAR_TOPS[index]}
        />
      ))}
      {LIFTERS.map((person, index) => (
        <TrendingProfileName key={`lifter-name-${person.name}`} name={person.name} top={FEEDS_TRENDING_LIFTER_NAME_TOPS[index]} />
      ))}
      {LIFTERS.map((person, index) => (
        <TrendingProfileMatch key={`lifter-match-${person.name}`} match={person.match} top={FEEDS_TRENDING_LIFTER_MATCH_TOPS[index]} />
      ))}
      <div className={FEEDS_TRENDING_ARTICLES_LIST_CLASS}>
        {TRENDING_ARTICLES.map((title) => (
          <TrendingArticleCard key={title} title={title} />
        ))}
      </div>
      <div className={FEEDS_TRENDING_DIVIDER_CLASS} aria-hidden />
      <div className={FEEDS_TRENDING_DIVIDER_LOWER_CLASS} aria-hidden />
      <div className={FEEDS_TRENDING_DIVIDER_LIFTER_CLASS} aria-hidden />
      <div className={FEEDS_TRENDING_DIVIDER_LIFTER_LOWER_CLASS} aria-hidden />
      <div className={FEEDS_TRENDING_DIVIDER_BOTTOM_CLASS} aria-hidden />
      <section className={FEEDS_TRENDING_RISERS_SECTION_CLASS} aria-label="Risers">
        <div>
          {RISERS.map((person) => (
            <SuggestionRow
              key={person.name}
              name={person.name}
              match={person.match}
              avatar={person.avatar}
              actionLabel="+Connect"
              hideName
              hideMatch
              hideAction
              hideAvatar
            />
          ))}
        </div>
      </section>
      <section className={FEEDS_TRENDING_LIFTERS_SECTION_CLASS} aria-label="Lifters">
        <div>
          {LIFTERS.map((person) => (
            <SuggestionRow
              key={`lifter-${person.name}`}
              name={person.name}
              match={person.match}
              avatar={person.avatar}
              actionLabel="View Profile"
              hideName
              hideMatch
              hideAction
              hideAvatar
            />
          ))}
        </div>
      </section>
    </div>
  );
}
