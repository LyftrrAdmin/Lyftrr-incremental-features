'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,1600px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_BAND_CLASS =
  'sticky top-[73px] z-30 relative box-border h-[93px] w-full bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[53px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[53px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[93px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PERSONAL_CARD_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border h-[671px] w-[1026px] overflow-hidden rounded-[40px] px-10 py-8 opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const PROFILE_AVATAR_WRAPPER_CLASS =
  'absolute left-[410px] top-[268px] z-[11] box-border h-[167px] w-[167px] opacity-100';

const PROFILE_AVATAR_CLASS =
  'box-border h-[167px] w-[167px] overflow-hidden rounded-[100px] opacity-100 object-cover';

const PROFILE_CAMERA_BG_CLASS =
  'absolute left-[525px] top-[401px] z-[12] box-border h-[36px] w-[36px] rounded-full bg-[#12171E] opacity-100';

const PROFILE_CAMERA_BUTTON_CLASS =
  'absolute left-[535px] top-[411px] z-[13] box-border h-[15px] w-[15px] opacity-100';

const PROFILE_CAMERA_ICON_CLASS =
  'box-border h-[15px] w-[15px] opacity-100 object-contain';

const PROFESSIONAL_CARD_CLASS =
  'absolute left-[374px] top-[954px] z-10 box-border h-[620px] w-[1026px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] px-10 py-8 opacity-100';

const FIELD_WRAPPER_CLASS = 'relative box-border h-[71px] w-[355px] opacity-100';

const FIRST_NAME_FIELD_CLASS =
  'absolute left-[617px] top-[277px] z-[11] box-border h-[71px] w-[355px] opacity-100';

const LAST_NAME_FIELD_CLASS =
  'absolute left-[999px] top-[277px] z-[11] box-border h-[71px] w-[355px] opacity-100';

const DESIGNATION_FIELD_CLASS =
  'absolute left-[617px] top-[371px] z-[11] box-border h-[71px] w-[355px] opacity-100';

const COMPANY_FIELD_CLASS =
  'absolute left-[999px] top-[371px] z-[11] box-border h-[71px] w-[355px] opacity-100';

const FIELD_WRAPPER_WITH_TAGS_CLASS = 'relative box-border w-[355px] opacity-100';

const FIELD_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] items-center whitespace-nowrap text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const INDUSTRY_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[49px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const INDUSTRY_FIELD_CLASS =
  'relative box-border h-[71px] w-[297px] opacity-100';

const INDUSTRY_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[297px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const EXPERIENCE_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[66px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const EXPERIENCE_FIELD_CLASS =
  'relative box-border h-[71px] w-[297px] opacity-100';

const EXPERIENCE_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[297px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const TARGET_ROLE_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[68px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const TARGET_ROLE_FIELD_CLASS =
  'relative box-border h-[71px] w-[297px] opacity-100';

const TARGET_ROLE_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[297px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const CAREER_GOAL_FIELD_CLASS =
  'relative box-border h-[158px] w-[939px] opacity-100';

const CAREER_GOAL_TEXTAREA_CLASS =
  'absolute left-0 top-[21px] box-border h-[137px] w-[939px] resize-none rounded-[12px] bg-[#354749] opacity-100 outline-none focus:outline-none [font-family:var(--font-outfit)]';

const CAREER_GOAL_TEXT_CLASS =
  'box-border min-h-[40px] text-[16px] font-normal leading-[100%] tracking-[0px] text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[30px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const SKILLS_FIELD_CLASS =
  'relative box-border h-[71px] w-[939px] opacity-100';

const SKILLS_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[939px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] placeholder:text-[#93A9A2] focus:outline-none';

const SKILLS_FIELD_WITH_TAGS_CLASS = 'relative box-border w-[939px] opacity-100';

const SKILL_TAG_PRODUCT_STRATEGY_BG_CLASS =
  'absolute left-[415px] top-[1362px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const SKILL_TAG_PRODUCT_STRATEGY_LABEL_CLASS =
  'absolute left-[420px] top-[1364px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const SKILL_TAG_USER_RESEARCH_BG_CLASS =
  'absolute left-[541px] top-[1362px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const SKILL_TAG_USER_RESEARCH_LABEL_CLASS =
  'absolute left-[546px] top-[1364px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const SKILL_TAG_AGILE_SCRUM_BG_CLASS =
  'absolute left-[667px] top-[1362px] z-[12] box-border h-[25px] w-[86px] rounded-[6px] bg-[#1D232B] opacity-100';

const SKILL_TAG_AGILE_SCRUM_LABEL_CLASS =
  'absolute left-[672px] top-[1364px] z-[13] box-border flex h-[21px] w-[75px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const SKILL_TAG_SQL_LEARNING_BG_CLASS =
  'absolute left-[772px] top-[1362px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const SKILL_TAG_SQL_LEARNING_LABEL_CLASS =
  'absolute left-[777px] top-[1364px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const SKILL_TAG_DATA_ANALYSIS_BG_CLASS =
  'absolute left-[898px] top-[1362px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const SKILL_TAG_DATA_ANALYSIS_LABEL_CLASS =
  'absolute left-[903px] top-[1364px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const SKILL_TAG_PRODUCT_STRATEGY_REMOVE_BUTTON_CLASS =
  'absolute left-[512px] top-[1354px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const SKILL_TAG_USER_RESEARCH_REMOVE_BUTTON_CLASS =
  'absolute left-[638px] top-[1354px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const SKILL_TAG_AGILE_SCRUM_REMOVE_BUTTON_CLASS =
  'absolute left-[743px] top-[1354px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const SKILL_TAG_SQL_LEARNING_REMOVE_BUTTON_CLASS =
  'absolute left-[869px] top-[1354px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const SKILL_TAG_DATA_ANALYSIS_REMOVE_BUTTON_CLASS =
  'absolute left-[995px] top-[1354px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const FIRST_NAME_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[65px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const LAST_NAME_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[64px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const ABOUT_ME_LABEL_CLASS =
  'absolute left-[4px] top-[-0.5px] z-10 box-border flex h-[13px] w-[57px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const ABOUT_ME_FIELD_CLASS =
  'absolute left-[617px] top-[465px] z-[11] box-border h-[158px] w-[737px] opacity-100';

const ABOUT_ME_TEXT_CLASS =
  'text-[16px] font-normal leading-[100%] tracking-[0px] text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const ABOUT_ME_TEXTAREA_CLASS =
  'absolute left-0 top-[21px] box-border h-[137px] w-[737px] resize-none rounded-[12px] bg-[#354749] opacity-100 outline-none focus:outline-none [font-family:var(--font-outfit)]';

const DOB_GENDER_ROW_CLASS =
  'absolute left-[617px] top-[646px] z-[11] box-border flex h-[71px] w-[737px] gap-[27px] opacity-100';

const DOB_CALENDAR_ICON_CLASS =
  'pointer-events-none absolute left-[320px] top-[37px] z-10 box-border h-[19px] w-[19px] opacity-100 object-contain';

const LANGUAGES_FIELD_CLASS =
  'absolute left-[617px] top-[740px] z-[11] box-border h-[119px] w-[737px] opacity-100';

const LANGUAGES_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[737px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] placeholder:text-[#93A9A2] focus:outline-none';

const INITIAL_LANGUAGES = ['English', 'Hindi', 'Telugu'] as const;

const LANGUAGE_TAG_ENGLISH_BG_CLASS =
  'absolute left-[617px] top-[834px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const LANGUAGE_TAG_HINDI_BG_CLASS =
  'absolute left-[743px] top-[834px] z-[12] box-border h-[25px] w-[107px] rounded-[6px] bg-[#1D232B] opacity-100';

const LANGUAGE_TAG_TELUGU_BG_CLASS =
  'absolute left-[869px] top-[834px] z-[12] box-border h-[25px] w-[86px] rounded-[6px] bg-[#1D232B] opacity-100';

const LANGUAGE_TAG_ENGLISH_LABEL_CLASS =
  'absolute left-[622px] top-[836px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const LANGUAGE_TAG_ENGLISH_REMOVE_BUTTON_CLASS =
  'absolute left-[714px] top-[826px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const LANGUAGE_TAG_HINDI_REMOVE_BUTTON_CLASS =
  'absolute left-[839px] top-[826px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const LANGUAGE_TAG_TELUGU_REMOVE_BUTTON_CLASS =
  'absolute left-[944px] top-[826px] z-[14] box-border h-[17px] w-[17px] opacity-100 transition-opacity hover:opacity-90';

const LANGUAGE_TAG_REMOVE_ICON_CLASS =
  'box-border h-[17px] w-[17px] object-contain opacity-100';

const LANGUAGE_TAG_HINDI_LABEL_CLASS =
  'absolute left-[748px] top-[836px] z-[13] box-border flex h-[21px] w-[96px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const LANGUAGE_TAG_TELUGU_LABEL_CLASS =
  'absolute left-[874px] top-[836px] z-[13] box-border flex h-[21px] w-[76px] items-center justify-center text-center bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[12px] font-normal leading-[20px] tracking-[0px] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const LANGUAGE_TAG_CONFIG: ReadonlyArray<{
  label: (typeof INITIAL_LANGUAGES)[number];
  bgClass: string;
  labelClass: string;
  removeButtonClass?: string;
  removeUsesIcon?: boolean;
}> = [
  {
    label: 'English',
    bgClass: LANGUAGE_TAG_ENGLISH_BG_CLASS,
    labelClass: LANGUAGE_TAG_ENGLISH_LABEL_CLASS,
    removeButtonClass: LANGUAGE_TAG_ENGLISH_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'Hindi',
    bgClass: LANGUAGE_TAG_HINDI_BG_CLASS,
    labelClass: LANGUAGE_TAG_HINDI_LABEL_CLASS,
    removeButtonClass: LANGUAGE_TAG_HINDI_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'Telugu',
    bgClass: LANGUAGE_TAG_TELUGU_BG_CLASS,
    labelClass: LANGUAGE_TAG_TELUGU_LABEL_CLASS,
    removeButtonClass: LANGUAGE_TAG_TELUGU_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
];

const FIELD_INPUT_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[355px] rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const GENDER_SELECT_WRAPPER_CLASS =
  'absolute left-0 top-[21px] box-border h-[50px] w-[355px] opacity-100';

const GENDER_SELECT_CLASS =
  'box-border h-[50px] w-[355px] cursor-pointer appearance-none rounded-[12px] bg-[#354749] px-4 py-[15px] pr-10 text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const GENDER_SELECT_ARROW_CLASS =
  'pointer-events-none absolute right-4 top-1/2 box-border h-4 w-4 -translate-y-1/2 text-[#93A9A2] opacity-100';

const FIELD_TEXTAREA_CLASS =
  'absolute left-0 top-[21px] box-border w-[355px] resize-none rounded-[12px] bg-[#354749] px-4 py-[15px] text-[16px] font-normal leading-[100%] tracking-[0] text-[#93A9A2] opacity-100 outline-none [font-family:var(--font-outfit)] focus:outline-none';

const TAG_CLASS =
  'inline-flex items-center gap-2 rounded-[6px] border border-solid border-[#0B9BC1] bg-[#1D232B] px-3 py-1 text-[12px] font-normal text-[#16F3A2] [font-family:var(--font-outfit)]';

const SAVE_BUTTON_CLASS =
  'absolute left-[1106px] top-[1482px] z-[14] box-border flex h-[44px] w-[248px] items-center justify-center gap-[8px] rounded-[10px] bg-[#064655] pt-[12px] pr-[19.68px] pb-[12px] pl-[19.69px] opacity-100 transition-opacity hover:opacity-90';

const SAVE_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[101px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const INITIAL_SKILLS = [
  'Product Strategy',
  'User Research',
  'Agile/Scrum',
  'SQL (Learning)',
  'Data Analysis',
] as const;

const SKILL_TAG_CONFIG: ReadonlyArray<{
  label: (typeof INITIAL_SKILLS)[number];
  bgClass: string;
  labelClass: string;
  removeButtonClass: string;
  removeUsesIcon: boolean;
}> = [
  {
    label: 'Product Strategy',
    bgClass: SKILL_TAG_PRODUCT_STRATEGY_BG_CLASS,
    labelClass: SKILL_TAG_PRODUCT_STRATEGY_LABEL_CLASS,
    removeButtonClass: SKILL_TAG_PRODUCT_STRATEGY_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'User Research',
    bgClass: SKILL_TAG_USER_RESEARCH_BG_CLASS,
    labelClass: SKILL_TAG_USER_RESEARCH_LABEL_CLASS,
    removeButtonClass: SKILL_TAG_USER_RESEARCH_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'Agile/Scrum',
    bgClass: SKILL_TAG_AGILE_SCRUM_BG_CLASS,
    labelClass: SKILL_TAG_AGILE_SCRUM_LABEL_CLASS,
    removeButtonClass: SKILL_TAG_AGILE_SCRUM_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'SQL (Learning)',
    bgClass: SKILL_TAG_SQL_LEARNING_BG_CLASS,
    labelClass: SKILL_TAG_SQL_LEARNING_LABEL_CLASS,
    removeButtonClass: SKILL_TAG_SQL_LEARNING_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
  {
    label: 'Data Analysis',
    bgClass: SKILL_TAG_DATA_ANALYSIS_BG_CLASS,
    labelClass: SKILL_TAG_DATA_ANALYSIS_LABEL_CLASS,
    removeButtonClass: SKILL_TAG_DATA_ANALYSIS_REMOVE_BUTTON_CLASS,
    removeUsesIcon: true,
  },
];

const CONFIGURED_SKILL_LABELS = new Set(SKILL_TAG_CONFIG.map(({ label }) => label));

function LanguageRemovableTag({
  bgClass,
  labelClass,
  label,
  onRemove,
  removeButtonClass,
  removeUsesIcon = false,
}: {
  bgClass: string;
  labelClass: string;
  label: string;
  onRemove: () => void;
  removeButtonClass?: string;
  removeUsesIcon?: boolean;
}) {
  return (
    <>
      <div className={bgClass} aria-hidden />
      {removeButtonClass ? (
        <>
          <span className={labelClass}>{label}</span>
          <button type="button" onClick={onRemove} className={removeButtonClass} aria-label={`Remove ${label}`}>
            {removeUsesIcon ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src="/images/profile-language-remove-icon.png"
                alt=""
                className={LANGUAGE_TAG_REMOVE_ICON_CLASS}
                aria-hidden
              />
            ) : (
              '×'
            )}
          </button>
        </>
      ) : (
        <span className={labelClass}>
          {label}
          <button
            type="button"
            onClick={onRemove}
            className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent opacity-80 transition-opacity hover:opacity-100"
            aria-label={`Remove ${label}`}
          >
            ×
          </button>
        </span>
      )}
    </>
  );
}

function RemovableTag({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className={TAG_CLASS}>
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="text-[#16F3A2]/80 transition-colors hover:text-[#16F3A2]"
        aria-label={`Remove ${label}`}
      >
        ×
      </button>
    </span>
  );
}

export default function SettingsProfileEditPage() {
  const router = useRouter();
  const [skills, setSkills] = useState<string[]>([...INITIAL_SKILLS]);
  const [languages, setLanguages] = useState<string[]>([...INITIAL_LANGUAGES]);

  return (
    <div className={PAGE_CLASS}>
      <DashboardTopBar />

      <div className={PAGE_HEADER_BAND_CLASS}>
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
      </div>

      <AccountSettingsSidebar />

      <div className={PROFILE_AVATAR_WRAPPER_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/myra-smith-avatar.png"
          alt="Priya Kapoor"
          className={PROFILE_AVATAR_CLASS}
        />
      </div>

      <div className={PROFILE_CAMERA_BG_CLASS} aria-hidden />

      <button type="button" className={PROFILE_CAMERA_BUTTON_CLASS} aria-label="Change profile photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/profile-camera-icon.png" alt="" className={PROFILE_CAMERA_ICON_CLASS} aria-hidden />
      </button>

      <section className={PERSONAL_CARD_CLASS} aria-label="Personal information" />

      <div className={FIRST_NAME_FIELD_CLASS}>
        <label className={FIRST_NAME_LABEL_CLASS} htmlFor="first-name">
          First Name
        </label>
        <input id="first-name" className={FIELD_INPUT_CLASS} defaultValue="Priya" />
      </div>

      <div className={LAST_NAME_FIELD_CLASS}>
        <label className={LAST_NAME_LABEL_CLASS} htmlFor="last-name">
          Last Name
        </label>
        <input id="last-name" className={FIELD_INPUT_CLASS} defaultValue="Kapoor" />
      </div>

      <div className={DESIGNATION_FIELD_CLASS}>
        <label className={FIELD_LABEL_CLASS} htmlFor="designation">
          Designation
        </label>
        <input id="designation" className={FIELD_INPUT_CLASS} defaultValue="Lead Designer" />
      </div>

      <div className={COMPANY_FIELD_CLASS}>
        <label className={FIELD_LABEL_CLASS} htmlFor="company">
          Company
        </label>
        <input id="company" className={FIELD_INPUT_CLASS} defaultValue="Swiggy" />
      </div>

      <div className={ABOUT_ME_FIELD_CLASS}>
        <label className={ABOUT_ME_LABEL_CLASS} htmlFor="about-me">
          About Me
        </label>
        <textarea
          id="about-me"
          className={`${ABOUT_ME_TEXTAREA_CLASS} ${ABOUT_ME_TEXT_CLASS} px-[16px] py-[15px]`}
          defaultValue="3 year lead designer building food delivery experiences. Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession."
        />
      </div>

      <div className={DOB_GENDER_ROW_CLASS}>
        <div className={FIELD_WRAPPER_CLASS}>
          <label className={FIELD_LABEL_CLASS} htmlFor="dob">
            DOB
          </label>
          <input id="dob" className={FIELD_INPUT_CLASS} defaultValue="10/12/2000" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/profile-dob-calendar-icon.png" alt="" className={DOB_CALENDAR_ICON_CLASS} aria-hidden />
        </div>
        <div className={FIELD_WRAPPER_CLASS}>
          <label className={FIELD_LABEL_CLASS} htmlFor="gender">
            Gender
          </label>
          <div className={GENDER_SELECT_WRAPPER_CLASS}>
            <select id="gender" className={GENDER_SELECT_CLASS} defaultValue="Female">
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden className={GENDER_SELECT_ARROW_CLASS}>
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>

      <div className={LANGUAGES_FIELD_CLASS}>
        <label className={FIELD_LABEL_CLASS} htmlFor="languages">
          Languages I speak
        </label>
        <input id="languages" className={LANGUAGES_INPUT_CLASS} placeholder="Add New" />
      </div>

      {LANGUAGE_TAG_CONFIG.filter(({ label }) => languages.includes(label)).map(
        ({ label, bgClass, labelClass, removeButtonClass, removeUsesIcon }) => (
          <LanguageRemovableTag
            key={label}
            bgClass={bgClass}
            labelClass={labelClass}
            label={label}
            removeButtonClass={removeButtonClass}
            removeUsesIcon={removeUsesIcon}
            onRemove={() => setLanguages((items) => items.filter((item) => item !== label))}
          />
        ),
      )}

      {SKILL_TAG_CONFIG.filter(({ label }) => skills.includes(label)).map(
        ({ label, bgClass, labelClass, removeButtonClass, removeUsesIcon }) => (
          <LanguageRemovableTag
            key={label}
            bgClass={bgClass}
            labelClass={labelClass}
            label={label}
            removeButtonClass={removeButtonClass}
            removeUsesIcon={removeUsesIcon}
            onRemove={() => setSkills((items) => items.filter((item) => item !== label))}
          />
        ),
      )}

      <section className={PROFESSIONAL_CARD_CLASS} aria-label="Professional information">
        <div className="grid grid-cols-3 gap-5">
          <div className={INDUSTRY_FIELD_CLASS}>
            <label className={INDUSTRY_LABEL_CLASS} htmlFor="industry">
              Industry
            </label>
            <input id="industry" className={INDUSTRY_INPUT_CLASS} defaultValue="Design" />
          </div>
          <div className={EXPERIENCE_FIELD_CLASS}>
            <label className={EXPERIENCE_LABEL_CLASS} htmlFor="experience">
              Experience
            </label>
            <input id="experience" className={EXPERIENCE_INPUT_CLASS} defaultValue="3 Years" />
          </div>
          <div className={TARGET_ROLE_FIELD_CLASS}>
            <label className={TARGET_ROLE_LABEL_CLASS} htmlFor="target-role">
              Target Role
            </label>
            <input id="target-role" className={TARGET_ROLE_INPUT_CLASS} defaultValue="Product Manager" />
          </div>
        </div>

        <div className={`${CAREER_GOAL_FIELD_CLASS} mt-6`}>
          <label className={FIELD_LABEL_CLASS} htmlFor="career-goal">
            Career Goal
          </label>
          <textarea
            id="career-goal"
            rows={4}
            className={`${CAREER_GOAL_TEXTAREA_CLASS} ${CAREER_GOAL_TEXT_CLASS} px-[16px] py-[15px]`}
            defaultValue="3 year lead designer building food delivery experiences. Transitioning from feature execution to strategic product leadership. Passionate about data driven decisions and user obsession."
          />
        </div>

        <div className={`${SKILLS_FIELD_WITH_TAGS_CLASS} mt-6`}>
          <div className={SKILLS_FIELD_CLASS}>
            <label className={SKILLS_LABEL_CLASS} htmlFor="skills">
              Skills
            </label>
            <input id="skills" className={SKILLS_INPUT_CLASS} placeholder="Add New" />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {skills
              .filter((skill) => !CONFIGURED_SKILL_LABELS.has(skill as (typeof INITIAL_SKILLS)[number]))
              .map((skill) => (
              <RemovableTag
                key={skill}
                label={skill}
                onRemove={() => setSkills((items) => items.filter((item) => item !== skill))}
              />
            ))}
          </div>
        </div>
      </section>

      <button type="button" className={SAVE_BUTTON_CLASS} onClick={() => router.push('/settings-profile')}>
        <span className={SAVE_BUTTON_TEXT_CLASS}>Save Changes</span>
      </button>
    </div>
  );
}
