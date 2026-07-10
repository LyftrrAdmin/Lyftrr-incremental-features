'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,1433px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_HEADER_CARD_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border h-[323px] w-[1026px] overflow-hidden rounded-[40px] opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const PROFILE_AVATAR_CLASS =
  'absolute left-[439px] top-[268px] z-[11] box-border h-[270px] w-[270px] overflow-hidden rounded-[53.56px] opacity-100 object-cover';

const PROFILE_STATS_SHELL_CLASS =
  'absolute left-[764px] top-[268px] z-[11] box-border h-[275px] w-[609px] rounded-[40px] bg-[#00000026] opacity-40';

const PROFILE_NAME_CLASS =
  'absolute left-[804px] top-[312px] z-[12] box-border flex h-[22px] w-[194px] items-center text-[30px] font-medium leading-[20px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_LEVEL_BADGE_CLASS =
  'absolute left-[992px] top-[310px] z-[12] box-border h-[30px] w-[109px] rounded-[7.2px] bg-[#261D48] opacity-100';

const PROFILE_LEVEL_BADGE_LABEL_CLASS =
  'absolute left-[998px] top-[312px] z-[13] box-border flex h-[26px] w-[97px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#E5BEFB] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_ROLE_CLASS =
  'absolute left-[804px] top-[345px] z-[12] box-border flex h-[22px] w-[109px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#868686] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_SWIGGY_LOGO_CLASS =
  'absolute left-[913px] top-[346px] z-[12] box-border h-[20.98px] w-[72px] bg-transparent opacity-100 object-contain';

const PROFILE_EDIT_BUTTON_CLASS =
  'absolute left-[1246px] top-[304px] z-[12] box-border flex h-[37px] w-[96px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100';

const PROFILE_EDIT_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[29px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_EDIT_ICON_CLASS =
  'box-border h-[16.81640625px] w-[16.81640625px] shrink-0 opacity-100 object-contain';

const PROFILE_TECHNOLOGY_TAG_BG_CLASS =
  'absolute left-[804px] top-[381px] z-[12] box-border h-[30px] w-[109px] rounded-[7.2px] bg-[#1D232B] opacity-100';

const PROFILE_TECHNOLOGY_TAG_LABEL_CLASS =
  'absolute left-[810px] top-[383px] z-[13] box-border flex h-[26px] w-[97px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[14px] font-normal leading-[24px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_PRODUCT_STRATEGY_TAG_BG_CLASS =
  'absolute left-[923px] top-[381px] z-[12] box-border h-[30px] w-[141px] rounded-[7.2px] bg-[#1D232B] opacity-100';

const PROFILE_PRODUCT_STRATEGY_TAG_LABEL_CLASS =
  'absolute left-[929px] top-[383px] z-[13] box-border flex h-[26px] w-[130px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[14px] font-normal leading-[24px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_HEADER_DIVIDER_CLASS =
  'absolute left-[804px] top-[434px] z-[12] box-border h-0 w-[550px] border-t border-solid border-[#494949] border-t-[0.5px] opacity-100';

const PROFILE_CAREER_STAT_ICON_BG_CLASS =
  'absolute top-[463px] z-[12] box-border h-[32.994140625px] w-[32.994140625px] rounded-full bg-[#1D3237] opacity-100';

const PROFILE_CAREER_STAT_ICON_BG_1_CLASS = `${PROFILE_CAREER_STAT_ICON_BG_CLASS} left-[804px]`;
const PROFILE_CAREER_STAT_ICON_BG_2_CLASS = `${PROFILE_CAREER_STAT_ICON_BG_CLASS} left-[987px]`;
const PROFILE_CAREER_STAT_ICON_BG_3_CLASS = `${PROFILE_CAREER_STAT_ICON_BG_CLASS} left-[1170px]`;

const PROFILE_CAREER_STAGE_ICON_CLASS =
  'absolute left-[812px] top-[471px] z-[14] box-border h-4 w-4 opacity-100 object-contain';

const PROFILE_CAREER_STAGE_VALUE_CLASS =
  'absolute left-[845.71px] top-[458px] z-[14] box-border flex h-[22px] w-[97.29296875px] items-center text-[16px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_CAREER_STAGE_LABEL_CLASS =
  'absolute left-[846px] top-[477px] z-[14] box-border flex h-[23px] w-[118px] items-center text-[14px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_EXPERIENCE_ICON_CLASS =
  'absolute left-[994.5px] top-[470.5px] z-[14] box-border h-[17.99920082092285px] w-[17.99920082092285px] opacity-100 object-contain';

const PROFILE_EXPERIENCE_VALUE_CLASS =
  'absolute left-[1028.71px] top-[458px] z-[14] box-border flex h-[22px] w-[97.29296875px] items-center text-[16px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_EXPERIENCE_LABEL_CLASS =
  'absolute left-[1029px] top-[477px] z-[14] box-border flex h-[23px] w-[118px] items-center text-[14px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_MENTOR_SESSIONS_ICON_CLASS =
  'absolute left-[1178px] top-[471px] z-[14] box-border h-[17px] w-[17px] opacity-100 object-contain';

const PROFILE_MENTOR_SESSIONS_VALUE_CLASS =
  'absolute left-[1211.71px] top-[458px] z-[14] box-border flex h-[22px] w-[97.29296875px] items-center text-[16px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_MENTOR_SESSIONS_LABEL_CLASS =
  'absolute left-[1212px] top-[477px] z-[14] box-border flex h-[23px] w-[118px] items-center text-[14px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_DETAILS_CARD_CLASS =
  'absolute left-[374px] top-[620px] z-10 box-border h-[452px] w-[1026px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const PROFILE_ABOUT_ME_TITLE_CLASS =
  'absolute left-[415px] top-[653px] z-[11] box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_ABOUT_ME_BODY_CLASS =
  'absolute left-[415px] top-[688px] z-[11] box-border h-[38px] w-[950px] text-[14px] font-normal leading-[19px] tracking-[0] text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_CAREER_GOAL_TITLE_CLASS =
  'absolute left-[415px] top-[750px] z-[11] box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_CAREER_GOAL_BODY_CLASS =
  'absolute left-[415px] top-[785px] z-[11] box-border h-[38px] w-[950px] text-[14px] font-normal leading-[19px] tracking-[0] text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_SKILLS_TITLE_CLASS =
  'absolute left-[415px] top-[847px] z-[11] box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_SKILL_TAG_BG_CLASS =
  'absolute top-[893px] z-[11] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const PROFILE_SKILL_TAG_LABEL_CLASS =
  'absolute top-[895px] z-[12] box-border flex h-[21px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[12px] font-normal leading-[20px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_SKILL_TAG_BG_CLASSES = [
  `${PROFILE_SKILL_TAG_BG_CLASS} left-[415px]`,
  `${PROFILE_SKILL_TAG_BG_CLASS} left-[533px]`,
  `${PROFILE_SKILL_TAG_BG_CLASS} left-[651px]`,
  `${PROFILE_SKILL_TAG_BG_CLASS} left-[769px]`,
  `${PROFILE_SKILL_TAG_BG_CLASS} left-[887px]`,
] as const;

const PROFILE_SKILL_TAG_LABELS = [
  { label: 'Product Strategy', left: 420, width: 96 },
  { label: 'User Research', left: 538, width: 96 },
  { label: 'Agile/Scrum', left: 656, width: 96 },
  { label: 'SQL (Learning)', left: 774, width: 96 },
  { label: 'Data Analysis', left: 892, width: 96 },
] as const;

const PROFILE_LANGUAGES_TITLE_CLASS =
  'absolute left-[415px] top-[942px] z-[11] box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_LANGUAGE_ENGLISH_BG_CLASS =
  'absolute left-[415px] top-[988px] z-[11] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const PROFILE_LANGUAGE_HINDI_BG_CLASS =
  'absolute left-[533px] top-[988px] z-[11] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const PROFILE_LANGUAGE_TELUGU_BG_CLASS =
  'absolute left-[651px] top-[988px] z-[11] box-border h-[25px] w-[86px] rounded-[6px] bg-[#1D232B] opacity-100';

const PROFILE_LANGUAGE_TAG_LABEL_CLASS =
  'absolute top-[990px] z-[12] box-border flex h-[21px] items-center justify-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-center text-[12px] font-normal leading-[20px] tracking-[0] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_LANGUAGE_TAG_LABELS = [
  { label: 'English', left: 420, width: 96 },
  { label: 'Hindi', left: 538, width: 96 },
  { label: 'Telugu', left: 656, width: 76 },
] as const;

const PROFILE_METRICS_ROW_CLASS =
  'absolute left-[374px] top-[1124px] z-10 box-border flex h-[173px] w-[1026px] gap-[42px] opacity-100';

const PROFILE_METRIC_CARD_CLASS =
  'relative box-border h-[173px] w-[314px] shrink-0 overflow-hidden rounded-[21.47px] border-[0.36px] border-solid border-[#1E2227] bg-[#11161D] opacity-100 shadow-[0px_0px_10.74px_0px_#00000014]';

const PROFILE_METRIC_ICON_BG_CLASS =
  'absolute left-[16px] top-[26px] z-[1] box-border h-[50.6513671875px] w-[50.6513671875px] rounded-full bg-[#261D48] opacity-100';

const PROFILE_METRIC_ICON_CLASS =
  'absolute left-[29.57px] top-[39.57px] z-[2] box-border h-[22.61221694946289px] w-[22.61221694946289px] opacity-100 object-contain';

const PROFILE_METRIC_VALUE_CLASS =
  'absolute left-[21.84px] top-[96px] z-[3] box-border flex h-4 w-[259.39129638671875px] items-center text-[16px] font-medium leading-[14.31px] tracking-[0] text-[#16F3A2] opacity-100 [font-family:var(--font-outfit)]';

const PROFILE_METRIC_COPY_BLOCK_CLASS =
  'absolute left-[21.84px] top-[112px] z-[3] box-border flex h-[38px] w-[279.86956787109375px] items-center whitespace-nowrap opacity-100';

const PROFILE_METRIC_TITLE_CLASS =
  'text-[16px] font-normal leading-[19px] tracking-[0] text-[#DDDDDD] [font-family:var(--font-outfit)]';

const PROFILE_METRIC_SUBTITLE_CLASS =
  'text-[14px] font-normal leading-[19px] tracking-[0] text-[#7F7F7F] [font-family:var(--font-outfit)]';

function MetricCard({
  value,
  title,
  subtitle,
}: {
  value: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className={PROFILE_METRIC_CARD_CLASS}>
      <div className={PROFILE_METRIC_ICON_BG_CLASS} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/profile-metric-padlock-icon.png"
        alt=""
        className={PROFILE_METRIC_ICON_CLASS}
        aria-hidden
      />
      <p className={PROFILE_METRIC_VALUE_CLASS}>{value}</p>
      <div className={PROFILE_METRIC_COPY_BLOCK_CLASS}>
        <p className="m-0 flex items-center">
          <span className={PROFILE_METRIC_TITLE_CLASS}>{title}</span>
          <span className={`${PROFILE_METRIC_SUBTITLE_CLASS} ml-1`}>{subtitle}</span>
        </p>
      </div>
    </div>
  );
}

export default function SettingsProfilePage() {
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

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/myra-smith-avatar.png"
        alt="Priya Kapoor"
        className={PROFILE_AVATAR_CLASS}
      />

      <div className={PROFILE_STATS_SHELL_CLASS} aria-hidden />

      <h2 className={PROFILE_NAME_CLASS}>Priya Kapoor</h2>

      <div className={PROFILE_LEVEL_BADGE_CLASS} aria-hidden />
      <span className={PROFILE_LEVEL_BADGE_LABEL_CLASS}>Level 2 Riser</span>

      <p className={PROFILE_ROLE_CLASS}>Lead Designer,</p>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/swiggy-logo.png" alt="Swiggy" className={PROFILE_SWIGGY_LOGO_CLASS} />

      <Link href="/settings-profile/edit" className={PROFILE_EDIT_BUTTON_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/edit-icon.png" alt="" className={PROFILE_EDIT_ICON_CLASS} aria-hidden />
        <span className={PROFILE_EDIT_BUTTON_LABEL_CLASS}>Edit</span>
      </Link>

      <div className={PROFILE_TECHNOLOGY_TAG_BG_CLASS} aria-hidden />
      <span className={PROFILE_TECHNOLOGY_TAG_LABEL_CLASS}>Technology</span>

      <div className={PROFILE_PRODUCT_STRATEGY_TAG_BG_CLASS} aria-hidden />
      <span className={PROFILE_PRODUCT_STRATEGY_TAG_LABEL_CLASS}>Product Strategy</span>

      <div className={PROFILE_HEADER_DIVIDER_CLASS} aria-hidden />

      <div className={PROFILE_CAREER_STAT_ICON_BG_1_CLASS} aria-hidden />
      <div className={PROFILE_CAREER_STAT_ICON_BG_2_CLASS} aria-hidden />
      <div className={PROFILE_CAREER_STAT_ICON_BG_3_CLASS} aria-hidden />

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/profile-career-stage-icon.png"
        alt=""
        className={PROFILE_CAREER_STAGE_ICON_CLASS}
        aria-hidden
      />

      <p className={PROFILE_CAREER_STAGE_VALUE_CLASS}>Mid Level</p>
      <p className={PROFILE_CAREER_STAGE_LABEL_CLASS}>Career Stage</p>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/profile-experience-icon.png"
        alt=""
        className={PROFILE_EXPERIENCE_ICON_CLASS}
        aria-hidden
      />

      <p className={PROFILE_EXPERIENCE_VALUE_CLASS}>3 Years</p>
      <p className={PROFILE_EXPERIENCE_LABEL_CLASS}>Experience</p>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/profile-mentor-sessions-icon.png"
        alt=""
        className={PROFILE_MENTOR_SESSIONS_ICON_CLASS}
        aria-hidden
      />

      <p className={PROFILE_MENTOR_SESSIONS_VALUE_CLASS}>4</p>
      <p className={PROFILE_MENTOR_SESSIONS_LABEL_CLASS}>Mentor Sessions</p>

      <section className={PROFILE_HEADER_CARD_CLASS} aria-hidden />

      <h3 className={PROFILE_ABOUT_ME_TITLE_CLASS}>About Me</h3>

      <p className={PROFILE_ABOUT_ME_BODY_CLASS}>
        3 year lead designer building food delivery experiences. Transitioning from feature execution to strategic
        product leadership. Passionate about data driven decisions and user obsession.
      </p>

      <h3 className={PROFILE_CAREER_GOAL_TITLE_CLASS}>Career Goal</h3>

      <p className={PROFILE_CAREER_GOAL_BODY_CLASS}>
        Become a senior PM at a top-tier tech company within 18 months, leading a team of 3+ PMs
      </p>

      <h3 className={PROFILE_SKILLS_TITLE_CLASS}>Skills</h3>

      {PROFILE_SKILL_TAG_BG_CLASSES.map((className) => (
        <div key={className} className={className} aria-hidden />
      ))}

      {PROFILE_SKILL_TAG_LABELS.map(({ label, left, width }) => (
        <span
          key={label}
          className={PROFILE_SKILL_TAG_LABEL_CLASS}
          style={{ left: `${left}px`, width: `${width}px` }}
        >
          {label}
        </span>
      ))}

      <h3 className={PROFILE_LANGUAGES_TITLE_CLASS}>Languages I speak</h3>

      <div className={PROFILE_LANGUAGE_ENGLISH_BG_CLASS} aria-hidden />
      <div className={PROFILE_LANGUAGE_HINDI_BG_CLASS} aria-hidden />
      <div className={PROFILE_LANGUAGE_TELUGU_BG_CLASS} aria-hidden />

      {PROFILE_LANGUAGE_TAG_LABELS.map(({ label, left, width }) => (
        <span
          key={label}
          className={PROFILE_LANGUAGE_TAG_LABEL_CLASS}
          style={{ left: `${left}px`, width: `${width}px` }}
        >
          {label}
        </span>
      ))}

      <section className={PROFILE_DETAILS_CARD_CLASS} aria-hidden />

      <div className={PROFILE_METRICS_ROW_CLASS}>
        <MetricCard
          value="1.2L"
          title="ROI (Public)"
          subtitle="tracked via career milestones"
        />
        <MetricCard
          value="42%"
          title="Trajectory"
          subtitle="Overall Completion"
        />
        <MetricCard
          value="12"
          title="Milestones"
          subtitle="achieved so far"
        />
      </div>
    </div>
  );
}
