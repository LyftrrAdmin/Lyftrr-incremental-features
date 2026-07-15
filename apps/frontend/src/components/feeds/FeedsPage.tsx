'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { Avatar } from '@/components/ui/Avatar';

export const FEED_TABS = ['For You', 'Posts', 'Articles'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

const FEED_TAB_HREFS: Record<FeedTab, string> = {
  'For You': '/feeds-all',
  Posts: '/feeds-post',
  Articles: '/feeds-articles',
};

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[119px] z-10 box-border flex h-[31px] w-[1362px] items-center justify-between opacity-100';

const PAGE_TITLE_CLASS =
  'box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_BREADCRUMB_CLASS =
  'box-border flex h-[20px] w-[216px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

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

const FEEDS_COMPOSER_CLASS =
  'absolute left-[374px] top-[179px] z-10 box-border h-[67px] w-[692px] overflow-hidden rounded-[15px] bg-[#1F2630] opacity-100';

const FEEDS_COMPOSER_INPUT_CLASS =
  'absolute left-[16px] top-[23.5px] box-border h-[20px] w-[660px] bg-transparent text-[16px] font-normal leading-[100%] tracking-[0] text-white placeholder:text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)]';

const FEEDS_COMPOSER_CREATE_BUTTON_CLASS =
  'absolute left-[581px] top-[18px] box-border h-[32px] w-[95px] rounded-[10px] bg-[#064655] opacity-100';

const FEEDS_COMPOSER_CREATE_BUTTON_LABEL_CLASS =
  'absolute left-[14px] top-[4px] box-border flex h-[24px] w-[44px] items-center justify-center text-center text-[14px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_COMPOSER_CREATE_BUTTON_ARROW_CLASS =
  'absolute left-[66px] top-[8.5px] box-border h-4 w-4 text-white opacity-100';

const FEEDS_TABS_CONTAINER_CLASS =
  'absolute left-[374px] top-[281px] z-10 box-border flex h-[42px] w-[265px] items-center overflow-hidden rounded-[15px] border border-[#000000] bg-[#000000] opacity-100 [box-shadow:inset_0_0_0_1px_#9999994D,inset_0_0_0_1px_#33333373]';

const FEEDS_TABS_ACTIVE_BG_CLASS =
  'absolute top-[8px] z-0 box-border h-[28px] w-[75px] rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 transition-[left] duration-200 ease-out';

const FEED_TAB_ACTIVE_LEFTS = [11, 95, 179] as const;

const FEEDS_DIVIDER_CLASS =
  'absolute left-[375px] top-[355px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const FEEDS_ARTICLE_CARD_ENGAGEMENT_ITEM_CLASS =
  'box-border flex h-[29px] items-center gap-1 opacity-100';

const FEEDS_ARTICLE_SHELL_CLASS =
  'absolute left-[374px] z-[10] box-border h-[126px] w-[692px] opacity-100';

const FEEDS_ARTICLE_TITLE_CLASS =
  'absolute left-[374px] z-[11] box-border flex h-[28px] w-[524px] items-center text-[20px] font-normal leading-[15px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_ARTICLE_READ_TIME_CLASS =
  'absolute left-[375px] z-[11] box-border flex h-4 w-[137px] items-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-medium leading-[11.11px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_ARTICLE_META_DOT_CLASS =
  'absolute left-[469px] z-[11] box-border h-1 w-1 rounded-full bg-[#898585] opacity-100';

const FEEDS_ARTICLE_AUTHOR_CLASS =
  'absolute left-[484px] z-[11] box-border flex h-4 w-[124px] items-center text-[16px] font-medium leading-[11.11px] tracking-[0px] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_ARTICLE_ENGAGEMENT_CLASS =
  'absolute left-[374px] z-[11] box-border flex h-[29px] w-[200px] items-center gap-[16px] opacity-100';

const FEEDS_ARTICLE_THUMBNAIL_CLASS =
  'absolute left-[908px] z-[11] box-border h-[66px] w-[158px] overflow-hidden rounded-[10px] object-cover opacity-100';

const FEEDS_ARTICLE_DIVIDER_CLASS =
  'absolute left-[374px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const ARTICLE_ROW_OFFSET = 154;

const ARTICLE_LAYOUT = {
  shellTop: 379,
  titleTop: 379,
  readTimeTop: 418,
  metaDotTop: 424,
  authorTop: 418,
  engagementTop: 452,
  thumbnailTop: 380,
  dividerTop: 505,
} as const;

const FEED_ARTICLES = [
  {
    id: '1',
    title: '5 PM Interview mistakes (and how to avoid them)',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
  {
    id: '2',
    title: 'How I moved from Engineering to Product Management',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
  {
    id: '3',
    title: 'Roadmap to become a Senior PM in 2026',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
  {
    id: '4',
    title: '5 PM Interview mistakes (and how to avoid them)',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
  {
    id: '5',
    title: 'How to Crack Product Sense Interviews',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
  {
    id: '6',
    title: 'Building a Strong Case Study Portfolio',
    readTime: '10 min read',
    author: 'by Priya Kapoor',
  },
] as const;

function articleTop(base: number, index: number) {
  return base + index * ARTICLE_ROW_OFFSET;
}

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

const FEEDS_MAIN_CLASS =
  'absolute left-[374px] top-[379px] z-10 box-border flex h-[995px] w-[692px] flex-col gap-5 overflow-y-auto opacity-100';

const FEEDS_POST_CLASS = 'overflow-hidden';

const FEEDS_POST_AUTHOR_NAME_CLASS =
  'absolute left-[433px] top-[379px] z-[11] box-border flex h-[28px] w-[291px] items-center text-[20px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_AUTHOR_AVATAR_CLASS =
  'absolute left-[375px] top-[383px] z-[11] box-border h-[42px] w-[42px] overflow-hidden rounded-[51.7px] opacity-100';

const FEEDS_POST_AUTHOR_ROLE_CLASS =
  'absolute left-[433px] top-[407px] z-[11] box-border flex h-[22px] w-[185px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_AUTHOR_TIME_CLASS =
  'absolute left-[638px] top-[407px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_BODY_CLASS =
  'absolute left-[375px] top-[443px] z-[11] box-border h-[39px] w-[691px] text-[14px] font-light leading-[22px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_ENGAGEMENT_LIKES_CLASS =
  'absolute left-[374px] top-[488px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_POST_ENGAGEMENT_COMMENTS_CLASS =
  'absolute left-[433px] top-[488px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_POST_REPOST_ICON_CLASS =
  'absolute left-[492px] top-[497px] z-[11] box-border h-[13px] w-[13px] rotate-90 opacity-100';

const FEEDS_POST_ENGAGEMENT_REPOSTS_CLASS =
  'absolute left-[508px] top-[488px] z-[11] box-border flex h-[29px] items-center opacity-100';

const FEEDS_POST_DIVIDER_CLASS =
  'absolute left-[374px] top-[536px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const FEEDS_AKASH_POST_SHELL_CLASS =
  'absolute left-[374px] top-[542px] z-[11] box-border h-[149px] w-[692px] opacity-100';

const FEEDS_AKASH_AUTHOR_NAME_CLASS =
  'absolute left-[433px] top-[550px] z-[11] box-border flex h-[28px] w-[291px] items-center text-[20px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AKASH_AUTHOR_AVATAR_CLASS =
  'absolute left-[375px] top-[554px] z-[11] box-border h-[42px] w-[42px] overflow-hidden rounded-[51.7px] opacity-100';

const FEEDS_AKASH_AUTHOR_ROLE_CLASS =
  'absolute left-[433px] top-[578px] z-[11] box-border flex h-[22px] w-[185px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AKASH_AUTHOR_TIME_CLASS =
  'absolute left-[638px] top-[578px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AKASH_AUTHOR_SEPARATOR_DOT_CLASS =
  'absolute left-[624px] top-[589px] z-[11] box-border h-1 w-1 rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100';

const FEEDS_AKASH_POST_BODY_CLASS =
  'absolute left-[375px] top-[610px] z-[11] box-border flex h-[39px] w-[691px] items-center text-[14px] font-light leading-[22px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AKASH_POST_HASHTAGS_CLASS =
  'absolute left-[375px] top-[654px] z-[11] box-border flex h-[17px] w-[691px] items-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[14px] font-normal leading-[22px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AKASH_POST_ENGAGEMENT_LIKES_CLASS =
  'absolute left-[374px] top-[681px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AKASH_POST_ENGAGEMENT_COMMENTS_CLASS =
  'absolute left-[433px] top-[681px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AKASH_POST_ENGAGEMENT_SHARE_CLASS =
  'absolute left-[492px] top-[681px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AKASH_POST_ENGAGEMENT_REPOSTS_CLASS =
  'absolute left-[509px] top-[681px] z-[11] box-border flex h-[29px] w-[25px] items-center opacity-100';

const FEEDS_AKASH_POST_DIVIDER_CLASS =
  'absolute left-[374px] top-[718px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const FEEDS_POST_ARTICLE_TITLE_CLASS =
  'absolute left-[374px] top-[566px] z-[11] box-border flex h-[28px] w-[524px] items-center text-[20px] font-normal leading-[15px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_ARTICLE_THUMBNAIL_CLASS =
  'absolute left-[908px] top-[567px] z-[11] box-border h-[66px] w-[158px] overflow-hidden rounded-[10px] opacity-100 object-cover';

const FEEDS_POST_ARTICLE_READ_TIME_CLASS =
  'absolute left-[375px] top-[605px] z-[11] box-border flex h-4 w-[137px] items-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-medium leading-[11.11px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_POST_ARTICLE_META_DOT_CLASS =
  'absolute left-[469px] top-[611px] z-[11] box-border h-1 w-1 rounded-full bg-[#898585] opacity-100';

const FEEDS_POST_ARTICLE_AUTHOR_CLASS =
  'absolute left-[484px] top-[605px] z-[11] box-border flex h-4 w-[124px] items-center text-[16px] font-medium leading-[11.11px] tracking-[0] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';
const FEEDS_POST_ARTICLE_ENGAGEMENT_LIKES_CLASS =
  'absolute left-[374px] top-[639px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_POST_ARTICLE_ENGAGEMENT_COMMENTS_CLASS =
  'absolute left-[433px] top-[639px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_POST_ARTICLE_REPOST_ICON_CLASS =
  'absolute left-[492px] top-[648px] z-[11] box-border h-[13px] w-[13px] rotate-90 opacity-100';

const FEEDS_POST_ARTICLE_ENGAGEMENT_REPOSTS_CLASS =
  'absolute left-[508px] top-[639px] z-[11] box-border flex h-[29px] items-center opacity-100';

const FEEDS_POST_ARTICLE_DIVIDER_CLASS =
  'absolute left-[374px] top-[692px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const FEEDS_JIA_AUTHOR_NAME_CLASS =
  'absolute left-[433px] top-[723px] z-[11] box-border flex h-[28px] w-[291px] items-center text-[20px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_JIA_AUTHOR_AVATAR_CLASS =
  'absolute left-[375px] top-[727px] z-[11] box-border h-[42px] w-[42px] overflow-hidden rounded-[51.7px] opacity-100';

const FEEDS_JIA_AUTHOR_ROLE_CLASS =
  'absolute left-[433px] top-[751px] z-[11] box-border flex h-[22px] w-[185px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_JIA_AUTHOR_TIME_CLASS =
  'absolute left-[638px] top-[751px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_JIA_AUTHOR_SEPARATOR_DOT_CLASS =
  'absolute left-[624px] top-[762px] z-[11] box-border h-1 w-1 rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100';

const FEEDS_JIA_POST_BODY_CLASS =
  'absolute left-[375px] top-[787px] z-[11] box-border h-[39px] w-[691px] text-[14px] font-light leading-[22px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_JIA_POST_IMAGE_CLASS =
  'absolute left-[374px] top-[846px] z-[11] box-border h-[269px] w-[692px] overflow-hidden rounded-[30px] opacity-100 object-cover';

const FEEDS_JIA_POST_ENGAGEMENT_LIKES_CLASS =
  'absolute left-[374px] top-[1135px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_JIA_POST_ENGAGEMENT_COMMENTS_CLASS =
  'absolute left-[433px] top-[1135px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_JIA_POST_ENGAGEMENT_SHARE_CLASS =
  'absolute left-[492px] top-[1135px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_JIA_POST_ENGAGEMENT_REPOSTS_CLASS =
  'absolute left-[509px] top-[1135px] z-[11] box-border flex h-[29px] w-[25px] items-center opacity-100';

const FEEDS_ENGAGEMENT_REPOSTS_LABEL_CLASS =
  'box-border text-[14px] font-medium leading-[20px] tracking-[0] text-[#898585] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_JIA_POST_DIVIDER_CLASS =
  'absolute left-[374px] top-[1183px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

const FEEDS_AARAV_AUTHOR_NAME_CLASS =
  'absolute left-[433px] top-[1217px] z-[11] box-border flex h-[28px] w-[291px] items-center text-[20px] font-medium leading-[60px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AARAV_AUTHOR_AVATAR_CLASS =
  'absolute left-[375px] top-[1221px] z-[11] box-border h-[42px] w-[42px] overflow-hidden rounded-[51.7px] opacity-100';

const FEEDS_AARAV_AUTHOR_ROLE_CLASS =
  'absolute left-[433px] top-[1245px] z-[11] box-border flex h-[22px] w-[185px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AARAV_AUTHOR_TIME_CLASS =
  'absolute left-[638px] top-[1245px] z-[11] box-border flex h-[22px] w-[31px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AARAV_AUTHOR_SEPARATOR_DOT_CLASS =
  'absolute left-[624px] top-[1256px] z-[11] box-border h-1 w-1 rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100';

const FEEDS_AARAV_POST_BODY_CLASS =
  'absolute left-[375px] top-[1281px] z-[11] box-border h-[39px] w-[691px] text-[14px] font-light leading-[22px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const FEEDS_AARAV_POST_ENGAGEMENT_LIKES_CLASS =
  'absolute left-[374px] top-[1326px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AARAV_POST_ENGAGEMENT_COMMENTS_CLASS =
  'absolute left-[433px] top-[1326px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AARAV_POST_ENGAGEMENT_SHARE_CLASS =
  'absolute left-[492px] top-[1326px] z-[11] box-border flex h-[29px] w-[42px] items-center gap-1 opacity-100';

const FEEDS_AARAV_POST_ENGAGEMENT_REPOSTS_CLASS =
  'absolute left-[509px] top-[1326px] z-[11] box-border flex h-[29px] w-[25px] items-center opacity-100';

const FEEDS_AARAV_POST_DIVIDER_CLASS =
  'absolute left-[374px] top-[1374px] z-10 box-border h-0 w-[692px] border-t-[0.5px] border-solid border-[#454545] opacity-100';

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

const FEEDS_ICON_MASK_STYLE = {
  WebkitMaskSize: 'contain',
  maskSize: 'contain',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskPosition: 'center',
  maskPosition: 'center',
} as const;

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

function FeedsEngagementLikes({
  className,
  likes = '100',
}: {
  className: string;
  likes?: string;
}) {
  return (
    <button type="button" className={className}>
      <HeartIcon className="h-4 w-4 shrink-0" />
      <span className="font-outfit text-[14px] text-[#BCBCBC]">{likes}</span>
    </button>
  );
}

function FeedsEngagementComments({
  className,
  comments = '30',
}: {
  className: string;
  comments?: string;
}) {
  return (
    <button type="button" className={className}>
      <FeedsCommentIcon />
      <span className="font-outfit text-[14px] text-[#BCBCBC]">{comments}</span>
    </button>
  );
}

function FeedsEngagementShare({ className }: { className: string }) {
  return (
    <button type="button" className={className} aria-label="Share">
      <FeedsRepostIcon className="h-[13px] w-[13px] shrink-0 rotate-90" />
    </button>
  );
}

function EngagementBar({
  className,
  likes = '100',
  comments = '30',
  reposts = '10',
  hideLikes = false,
  hideComments = false,
  hideReposts = false,
}: {
  className?: string;
  likes?: string;
  comments?: string;
  reposts?: string;
  hideLikes?: boolean;
  hideComments?: boolean;
  hideReposts?: boolean;
}) {
  const barClassName =
    className ?? 'flex items-center gap-6 border-t border-[#1F2A33] px-5 py-3';

  return (
    <div className={barClassName}>
      {!hideLikes && (
        <button type="button" className="flex items-center gap-2 text-[14px] text-[#BCBCBC]">
          <HeartIcon />
          <span>{likes}</span>
        </button>
      )}
      {!hideComments && (
        <button type="button" className="flex items-center gap-2 text-[14px] text-[#BCBCBC]">
          <FeedsCommentIcon />
          <span>{comments}</span>
        </button>
      )}
      {!hideReposts && (
        <button type="button" className="flex items-center gap-2 text-[14px] text-[#BCBCBC]">
          <FeedsRepostIcon className="h-[13px] w-[13px] shrink-0 rotate-90" />
          <span>{reposts}</span>
        </button>
      )}
    </div>
  );
}

function TrendingArticleCard({ title, likes = '100', readTime = '5 min read' }: { title: string; likes?: string; readTime?: string }) {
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

function SavedArticleCard({ title, likes = '100', readTime = '5 min read' }: { title: string; likes?: string; readTime?: string }) {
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

function PostHeader({
  name,
  role,
  company,
  time,
  avatar,
  hideName = false,
  hideAvatar = false,
  hideRole = false,
  hideTime = false,
}: {
  name: string;
  role: string;
  company: string;
  time: string;
  avatar: string;
  hideName?: boolean;
  hideAvatar?: boolean;
  hideRole?: boolean;
  hideTime?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 px-5 pt-5">
      {!hideAvatar && <Avatar name={name} src={avatar} size="md" />}
      <div>
        {!hideName && <p className="font-outfit text-[15px] font-semibold text-white">{name}</p>}
        {!hideRole && (
          <p className="font-outfit text-[13px] text-[#8C8C8C]">
            {role}, {company}
          </p>
        )}
        {!hideTime && <p className="mt-0.5 font-outfit text-[12px] text-[#5B5B5B]">{time}</p>}
      </div>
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

export function FeedsPage({
  initialTab,
  showArticleInFeed = true,
}: {
  initialTab: FeedTab;
  showArticleInFeed?: boolean;
}) {
  const router = useRouter();
  const activeTab = initialTab;
  const articlesOnly = activeTab === 'Articles';

  const handleTabClick = (tab: FeedTab) => {
    router.push(FEED_TAB_HREFS[tab]);
  };

  return (
    <div className="relative min-h-[max(100vh,1600px)] w-full overflow-x-hidden bg-dash-header-bg">
      <DashboardTopBar />

      <header className={PAGE_HEADER_CLASS}>
        <h1 className={PAGE_TITLE_CLASS}>Feeds</h1>
        <p className={PAGE_BREADCRUMB_CLASS}>
          <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
            Home
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <span>Feeds</span>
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

      <section className={FEEDS_COMPOSER_CLASS}>
        <input
          type="text"
          placeholder="What's on your mind?"
          className={FEEDS_COMPOSER_INPUT_CLASS}
        />
        <button
          type="button"
          className={FEEDS_COMPOSER_CREATE_BUTTON_CLASS}
          onClick={() => router.push(articlesOnly ? '/create-article' : '/create-post')}
        >
          <span className={FEEDS_COMPOSER_CREATE_BUTTON_LABEL_CLASS}>Create</span>
          <svg viewBox="0 0 12 12" fill="none" className={FEEDS_COMPOSER_CREATE_BUTTON_ARROW_CLASS} aria-hidden>
            <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
      </section>

      <div className={FEEDS_TABS_CONTAINER_CLASS}>
        <div
          className={FEEDS_TABS_ACTIVE_BG_CLASS}
          style={{ left: `${FEED_TAB_ACTIVE_LEFTS[FEED_TABS.indexOf(activeTab)]}px` }}
          aria-hidden
        />
        {FEED_TABS.map((tab) => {
          const active = tab === activeTab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabClick(tab)}
              className={`relative z-[1] flex h-[28px] flex-1 items-center justify-center text-center text-[14px] font-normal leading-[28px] tracking-[0px] transition-colors [font-family:var(--font-outfit)] ${
                active ? 'text-[#1D1D1D]' : 'text-[#8C8C8C] hover:text-white'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      <div className={FEEDS_DIVIDER_CLASS} aria-hidden />

      {articlesOnly ? (
        <>
          {FEED_ARTICLES.map((article, index) => (
            <div key={article.id}>
              <div
                className={FEEDS_ARTICLE_SHELL_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.shellTop, index)}px` }}
                aria-hidden
              />
              <Link
                href="/feeds-details"
                className={FEEDS_ARTICLE_TITLE_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.titleTop, index)}px` }}
              >
                {article.title}
              </Link>
              <p
                className={FEEDS_ARTICLE_READ_TIME_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.readTimeTop, index)}px` }}
              >
                {article.readTime}
              </p>
              <div
                className={FEEDS_ARTICLE_META_DOT_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.metaDotTop, index)}px` }}
                aria-hidden
              />
              <p
                className={FEEDS_ARTICLE_AUTHOR_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.authorTop, index)}px` }}
              >
                {article.author}
              </p>
              <div
                className={FEEDS_ARTICLE_ENGAGEMENT_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.engagementTop, index)}px` }}
              >
                <FeedsEngagementLikes className={FEEDS_ARTICLE_CARD_ENGAGEMENT_ITEM_CLASS} />
                <FeedsEngagementComments className={FEEDS_ARTICLE_CARD_ENGAGEMENT_ITEM_CLASS} />
                <FeedsEngagementShare className={FEEDS_ARTICLE_CARD_ENGAGEMENT_ITEM_CLASS} />
                <span className="font-outfit text-[14px] text-[#BCBCBC]">10</span>
              </div>
              <Link
                href="/feeds-details"
                className={FEEDS_ARTICLE_THUMBNAIL_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.thumbnailTop, index)}px` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/feeds-article-thumbnail.png"
                  alt=""
                  className="h-full w-full object-cover"
                />
              </Link>
              <div
                className={FEEDS_ARTICLE_DIVIDER_CLASS}
                style={{ top: `${articleTop(ARTICLE_LAYOUT.dividerTop, index)}px` }}
                aria-hidden
              />
            </div>
          ))}
        </>
      ) : (
        <>
      <p className={FEEDS_POST_AUTHOR_NAME_CLASS}>Priya Kapoor</p>
      <div className={FEEDS_POST_AUTHOR_AVATAR_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/myra-smith-avatar.png"
          alt="Priya Kapoor"
          className="h-full w-full object-cover"
        />
      </div>
      <p className={FEEDS_POST_AUTHOR_ROLE_CLASS}>Product Designer, Swiggy</p>
      <p className={FEEDS_POST_AUTHOR_TIME_CLASS}>2 hr</p>
      <p className={FEEDS_POST_BODY_CLASS}>
        Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.
      </p>
      <FeedsEngagementLikes className={FEEDS_POST_ENGAGEMENT_LIKES_CLASS} />
      <FeedsEngagementComments className={FEEDS_POST_ENGAGEMENT_COMMENTS_CLASS} />
      <button type="button" className={FEEDS_POST_REPOST_ICON_CLASS} aria-label="Repost">
        <FeedsRepostIcon />
      </button>
      <button type="button" className={FEEDS_POST_ENGAGEMENT_REPOSTS_CLASS}>
        <span className="font-outfit text-[14px] text-[#BCBCBC]">10</span>
      </button>
      <div className={FEEDS_POST_DIVIDER_CLASS} aria-hidden />
      {!showArticleInFeed && (
        <>
          <div className={FEEDS_AKASH_POST_SHELL_CLASS} aria-hidden />
          <p className={FEEDS_AKASH_AUTHOR_NAME_CLASS}>Akash Roy</p>
          <div className={FEEDS_AKASH_AUTHOR_AVATAR_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/akash-rai-avatar.png"
              alt="Akash Roy"
              className="h-full w-full object-cover"
            />
          </div>
          <p className={FEEDS_AKASH_AUTHOR_ROLE_CLASS}>Product Designer, Swiggy</p>
          <div className={FEEDS_AKASH_AUTHOR_SEPARATOR_DOT_CLASS} aria-hidden />
          <p className={FEEDS_AKASH_AUTHOR_TIME_CLASS}>2 hr</p>
          <p className={FEEDS_AKASH_POST_BODY_CLASS}>
            What are the best PM books you&apos;ve read that changed your way of thinking completely?
          </p>
          <p className={FEEDS_AKASH_POST_HASHTAGS_CLASS}>#ProductDesign #AI/ML #DesignThinking</p>
          <FeedsEngagementLikes className={FEEDS_AKASH_POST_ENGAGEMENT_LIKES_CLASS} />
          <FeedsEngagementComments className={FEEDS_AKASH_POST_ENGAGEMENT_COMMENTS_CLASS} comments="30" />
          <FeedsEngagementShare className={FEEDS_AKASH_POST_ENGAGEMENT_SHARE_CLASS} />
          <button type="button" className={FEEDS_AKASH_POST_ENGAGEMENT_REPOSTS_CLASS}>
            <span className={FEEDS_ENGAGEMENT_REPOSTS_LABEL_CLASS}>10</span>
          </button>
          <div className={FEEDS_AKASH_POST_DIVIDER_CLASS} aria-hidden />
        </>
      )}
      {showArticleInFeed && (
        <>
          <p className={FEEDS_POST_ARTICLE_TITLE_CLASS}>Roadmap to become a Senior PM in 2026</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/feeds-article-thumbnail.png"
            alt=""
            className={FEEDS_POST_ARTICLE_THUMBNAIL_CLASS}
          />
          <p className={FEEDS_POST_ARTICLE_READ_TIME_CLASS}>10 min read</p>
          <div className={FEEDS_POST_ARTICLE_META_DOT_CLASS} aria-hidden />
          <p className={FEEDS_POST_ARTICLE_AUTHOR_CLASS}>by Priya Kapoor</p>
          <FeedsEngagementLikes className={FEEDS_POST_ARTICLE_ENGAGEMENT_LIKES_CLASS} />
          <FeedsEngagementComments className={FEEDS_POST_ARTICLE_ENGAGEMENT_COMMENTS_CLASS} />
          <button type="button" className={FEEDS_POST_ARTICLE_REPOST_ICON_CLASS} aria-label="Repost">
            <FeedsRepostIcon />
          </button>
          <button type="button" className={FEEDS_POST_ARTICLE_ENGAGEMENT_REPOSTS_CLASS}>
            <span className="font-outfit text-[14px] text-[#BCBCBC]">10</span>
          </button>
          <div className={FEEDS_POST_ARTICLE_DIVIDER_CLASS} aria-hidden />
        </>
      )}
      <p className={FEEDS_JIA_AUTHOR_NAME_CLASS}>Jia Sharma</p>
      <div className={FEEDS_JIA_AUTHOR_AVATAR_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/akash-rai-avatar.png"
          alt="Jia Sharma"
          className="h-full w-full object-cover"
        />
      </div>
      <p className={FEEDS_JIA_AUTHOR_ROLE_CLASS}>Product Designer, Swiggy</p>
      <div className={FEEDS_JIA_AUTHOR_SEPARATOR_DOT_CLASS} aria-hidden />
      <p className={FEEDS_JIA_AUTHOR_TIME_CLASS}>2 hr</p>
      <p className={FEEDS_JIA_POST_BODY_CLASS}>
        Just received an offer from RazorPay. This is such an amazing opportunity I am thrilled.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/jia-sharma-post.png"
        alt=""
        className={FEEDS_JIA_POST_IMAGE_CLASS}
      />
      <FeedsEngagementLikes className={FEEDS_JIA_POST_ENGAGEMENT_LIKES_CLASS} />
      <FeedsEngagementComments className={FEEDS_JIA_POST_ENGAGEMENT_COMMENTS_CLASS} comments="30" />
      <FeedsEngagementShare className={FEEDS_JIA_POST_ENGAGEMENT_SHARE_CLASS} />
      <button type="button" className={FEEDS_JIA_POST_ENGAGEMENT_REPOSTS_CLASS}>
        <span className={FEEDS_ENGAGEMENT_REPOSTS_LABEL_CLASS}>10</span>
      </button>
      <div className={FEEDS_JIA_POST_DIVIDER_CLASS} aria-hidden />
      <p className={FEEDS_AARAV_AUTHOR_NAME_CLASS}>Aarav Rai</p>
      <div className={FEEDS_AARAV_AUTHOR_AVATAR_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/aarav-rai-avatar.png"
          alt="Aarav Rai"
          className="h-full w-full object-cover"
        />
      </div>
      <p className={FEEDS_AARAV_AUTHOR_ROLE_CLASS}>Product Designer, Swiggy</p>
      <div className={FEEDS_AARAV_AUTHOR_SEPARATOR_DOT_CLASS} aria-hidden />
      <p className={FEEDS_AARAV_AUTHOR_TIME_CLASS}>2 hr</p>
      <p className={FEEDS_AARAV_POST_BODY_CLASS}>
        Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.
      </p>
      <FeedsEngagementLikes className={FEEDS_AARAV_POST_ENGAGEMENT_LIKES_CLASS} />
      <FeedsEngagementComments className={FEEDS_AARAV_POST_ENGAGEMENT_COMMENTS_CLASS} />
      <FeedsEngagementShare className={FEEDS_AARAV_POST_ENGAGEMENT_SHARE_CLASS} />
      <button type="button" className={FEEDS_AARAV_POST_ENGAGEMENT_REPOSTS_CLASS}>
        <span className={FEEDS_ENGAGEMENT_REPOSTS_LABEL_CLASS}>10</span>
      </button>
      <div className={FEEDS_AARAV_POST_DIVIDER_CLASS} aria-hidden />
        </>
      )}

      <main className={FEEDS_MAIN_CLASS}>
            <article className={FEEDS_POST_CLASS} aria-hidden />
      </main>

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
          {RISERS.map((person, index) => (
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
