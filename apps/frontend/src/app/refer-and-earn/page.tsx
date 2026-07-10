'use client';

import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,1400px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const MAIN_PANEL_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border w-[1026px] opacity-100';

const SECTION_TITLE_CLASS =
  'box-border flex h-[34px] w-[453px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SECTION_SUBTITLE_CLASS =
  'absolute left-0 top-[34px] box-border flex h-[34px] w-[453px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const REFERRED_USERS_TITLE_CLASS =
  'absolute left-[430px] top-[968px] z-[12] box-border flex h-[34px] w-[439px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const REWARD_PROGRESS_TITLE_CLASS =
  'absolute left-[430px] top-[566px] z-[12] box-border flex h-[13px] w-[151px] items-center text-[20px] font-medium leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const INVITE_BUTTON_CLASS =
  'box-border inline-flex h-[37px] w-[200px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const INVITE_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[107px] items-center justify-center whitespace-nowrap text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const STAT_CARD_CLASS =
  'absolute z-[11] box-border flex h-[135px] w-[230px] flex-col justify-between rounded-[30px] border-[0.5px] border-solid border-[#4F4F4F] px-[18px] py-[16px] opacity-100 shadow-[0px_0px_15px_0px_#00000014] [background:linear-gradient(90deg,#30414E_0%,#121C24_100%)]';

const STAT_CARD_POSITIONS = [
  'left-[389px] top-[345px]',
  'left-[650px] top-[345px]',
  'left-[911px] top-[345px]',
  'left-[1172px] top-[345px]',
] as const;

const STAT_ICON_TEXT_ROW_CLASS =
  'box-border flex h-[50.6513671875px] w-[158.6513671875px] items-center gap-[10px] opacity-100';

const STAT_LABEL_CLASS =
  'box-border flex h-[15px] items-center whitespace-nowrap text-[16px] font-medium leading-[14.31px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const STAT_VALUE_CLASS =
  'box-border flex h-10 items-center whitespace-nowrap text-[32px] font-medium leading-none tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const STAT_ICON_SHELL_CLASS =
  'box-border flex h-[50.6513671875px] w-[50.6513671875px] shrink-0 items-center justify-center rounded-full bg-[#1B2731] opacity-100';

const PROGRESS_PANEL_CLASS =
  'absolute left-[389px] top-[518px] z-[11] box-border h-[382px] w-[1026px] overflow-hidden rounded-[40px] bg-[#1D232B] px-[40px] py-[32px] opacity-100';

const PROGRESS_PANEL_GRADIENT_CLASS =
  'pointer-events-none absolute left-0 top-[1px] z-0 box-border h-[381px] w-[814px] rounded-bl-[40px] rounded-tl-[40px] opacity-100 [background:linear-gradient(270.67deg,rgba(12,16,23,0)_0.83%,rgba(12,16,23,0.7)_63.49%)]';

const PROGRESS_BADGE_CLASS =
  'absolute left-[1221px] top-[554px] z-[12] box-border inline-flex h-[37px] w-[151px] items-center justify-center gap-[8px] rounded-[10px] border border-solid border-[#222B33] bg-[#172D3B] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100';

const PROGRESS_BADGE_LABEL_CLASS =
  'box-border flex h-[24px] w-[107px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const PROGRESS_STATUS_CLASS =
  'absolute left-[433px] top-[776px] z-[12] box-border flex h-[84px] w-[930px] flex-col justify-center gap-[6px] rounded-[10px] bg-[#141C2A] p-[20px] opacity-100';

const PROGRESS_STATUS_TITLE_CLASS =
  'box-border flex h-5 w-[890px] items-center text-[16px] font-semibold leading-none tracking-[0] text-[#B7B7B7] opacity-100 [font-family:var(--font-outfit)]';

const PROGRESS_STATUS_SUBTITLE_CLASS =
  'box-border flex h-[18px] w-[890px] items-center text-[14px] font-light leading-none tracking-[0] text-[#989696] opacity-100 [font-family:var(--font-outfit)]';

const MILESTONE_ITEM_CLASS =
  'absolute z-[12] box-border flex h-[77px] w-[63.23013687133789px] flex-col items-center gap-[12px] opacity-100';

const MILESTONE_ICON_UNLOCKED_CLASS =
  'box-border flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full shadow-[0_0_18px_#16F3A259] [background:linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]';

const MILESTONE_ICON_LOCKED_CLASS =
  'box-border flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full border border-solid border-[#4A5565] bg-[#1B2731]';

const MILESTONE_AMOUNT_CLASS =
  'box-border flex h-[14px] items-center justify-center whitespace-nowrap text-[16px] font-medium leading-none tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const MILESTONE_CONNECTOR_CLASS =
  'absolute top-[677px] z-[12] box-border h-[2px] w-[136.78355407714844px] opacity-100 [background:linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]';

const MILESTONE_CONNECTORS = [
  'left-[503.55px]',
  'left-[720.34px]',
  'left-[938.42px]',
  'left-[1157.79px]',
] as const;

const USERS_PANEL_CLASS =
  'absolute left-[389px] top-[935px] z-[11] box-border h-[351px] w-[1026px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const USER_ROW_CLASS =
  'absolute z-[12] box-border flex h-[53px] w-[957px] items-center justify-between opacity-100';

const USER_AVATAR_CLASS =
  'box-border h-[44px] w-[44px] shrink-0 rounded-full object-cover opacity-100';

const USER_NAME_CLASS =
  'box-border text-[16px] font-medium leading-[22px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const USER_EMAIL_CLASS =
  'box-border text-[13px] font-normal leading-[18px] tracking-[0] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const STATUS_SUBSCRIBED_CLASS =
  'relative box-border inline-flex h-[25px] w-[107px] shrink-0 rounded-[6px] bg-[#1D232B] opacity-100';

const STATUS_SUBSCRIBED_LABEL_CLASS =
  'absolute left-[5px] top-[2px] box-border flex h-[21px] w-[96px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-[0px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const STATUS_SIGNED_UP_CLASS =
  'relative box-border inline-flex h-[25px] w-[107px] shrink-0 rounded-[6px] bg-[#1D232B] opacity-100';

const STATUS_SIGNED_UP_LABEL_CLASS =
  'absolute left-[5px] top-[2px] box-border flex h-[21px] w-[96px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-[0px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const STATUS_INVITED_CLASS =
  'relative box-border inline-flex h-[25px] w-[107px] shrink-0 rounded-[6px] bg-[#1D232B] opacity-100';

const STATUS_INVITED_LABEL_CLASS =
  'absolute left-[5px] top-[2px] box-border flex h-[21px] w-[96px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-[0px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const USER_AMOUNT_CLASS =
  'relative box-border flex h-5 w-[39px] shrink-0 items-center justify-end text-right text-[16px] font-medium leading-5 tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const USER_AMOUNT_DASH_CLASS =
  'absolute left-4 top-0 box-border flex h-5 w-2 items-center text-[16px] font-normal leading-5 tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const USER_STATUS_AMOUNT_GROUP_CLASS =
  'box-border flex h-[25px] w-[168px] shrink-0 items-center justify-between opacity-100';

const USER_ROW_DIVIDER_CLASS =
  'box-border h-0 w-5 shrink-0 rotate-[-90deg] border-t-[0.5px] border-solid border-[#494949] opacity-100';

const STATS = [
  { label: 'Invited Friend', value: '12', icon: 'invite' },
  { label: 'SignUps', value: '04', icon: 'signup' },
  { label: 'Subscribed', value: '04', icon: 'subscribed' },
  { label: 'Earned', value: '₹2000', icon: 'earned' },
] as const;

const MILESTONES = [
  {
    amount: '₹500',
    unlocked: true,
    position: 'left-[430px] top-[660px]',
  },
  {
    amount: '₹1000',
    unlocked: true,
    position: 'left-[640.34px] top-[660px]',
  },
  {
    amount: '₹1500',
    unlocked: true,
    position: 'left-[866.16px] top-[660px]',
  },
  {
    amount: '₹2000',
    unlocked: true,
    position: 'left-[1084.24px] top-[660px]',
  },
  {
    amount: '₹2500',
    unlocked: false,
    position: 'left-[1294.58px] top-[660px]',
  },
] as const;

const REFERRED_USERS = [
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Subscribed' as const,
    amount: '₹500',
    position: 'left-[430px] top-[1032px]',
  },
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Signed Up' as const,
    amount: '₹500',
    position: 'left-[430px] top-[1111px]',
  },
  {
    name: 'Arun Kumar',
    email: 'arunkumar@gmail.com',
    status: 'Invited' as const,
    amount: '-',
    position: 'left-[430px] top-[1190px]',
  },
] as const;

function StatIcon({ type }: { type: (typeof STATS)[number]['icon'] }) {
  if (type === 'invite') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/refer-invite-friend-icon.png"
        alt=""
        className="box-border h-6 w-6 object-contain opacity-100"
        aria-hidden
      />
    );
  }

  if (type === 'signup') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/refer-signup-icon.png"
        alt=""
        className="box-border h-6 w-6 object-contain opacity-100"
        aria-hidden
      />
    );
  }

  if (type === 'subscribed') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/refer-subscribed-icon.png"
        alt=""
        className="box-border h-6 w-6 object-contain opacity-100"
        aria-hidden
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/refer-earned-icon.png"
      alt=""
      className="box-border h-6 w-6 object-contain opacity-100"
      aria-hidden
    />
  );
}

function StatusBadge({ status }: { status: (typeof REFERRED_USERS)[number]['status'] }) {
  if (status === 'Subscribed') {
    return (
      <span className={STATUS_SUBSCRIBED_CLASS}>
        <span className={STATUS_SUBSCRIBED_LABEL_CLASS}>{status}</span>
      </span>
    );
  }
  if (status === 'Signed Up') {
    return (
      <span className={STATUS_SIGNED_UP_CLASS}>
        <span className={STATUS_SIGNED_UP_LABEL_CLASS}>{status}</span>
      </span>
    );
  }
  return (
    <span className={STATUS_INVITED_CLASS}>
      <span className={STATUS_INVITED_LABEL_CLASS}>{status}</span>
    </span>
  );
}

export default function ReferAndEarnPage() {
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

      {STATS.map((stat, index) => (
        <article
          key={stat.label}
          className={`${STAT_CARD_CLASS} ${STAT_CARD_POSITIONS[index]}`}
        >
          <div className={STAT_ICON_TEXT_ROW_CLASS}>
            <div className={STAT_ICON_SHELL_CLASS}>
              <StatIcon type={stat.icon} />
            </div>
            <p className={STAT_LABEL_CLASS}>{stat.label}</p>
          </div>
          <p className={STAT_VALUE_CLASS}>{stat.value}</p>
        </article>
      ))}

      <section className={PROGRESS_PANEL_CLASS} aria-label="Reward progress">
        <div className={PROGRESS_PANEL_GRADIENT_CLASS} aria-hidden />
      </section>

      <h3 className={REWARD_PROGRESS_TITLE_CLASS}>Reward Progress</h3>
      <span className={PROGRESS_BADGE_CLASS}>
        <span className={PROGRESS_BADGE_LABEL_CLASS}>4/5 Subscribed</span>
      </span>

      {MILESTONE_CONNECTORS.map((leftClass) => (
        <div key={leftClass} className={`${MILESTONE_CONNECTOR_CLASS} ${leftClass}`} aria-hidden />
      ))}

      {MILESTONES.map((milestone) => (
        <div
          key={milestone.amount}
          className={`${MILESTONE_ITEM_CLASS} ${milestone.position}`}
        >
          {milestone.unlocked ? (
            <div className={MILESTONE_ICON_UNLOCKED_CLASS} aria-hidden>
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none">
                <path
                  d="M4.5 10.5 8.2 14.2 15.5 5.8"
                  stroke="white"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          ) : (
            <div className={MILESTONE_ICON_LOCKED_CLASS} aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/profile-metric-padlock-icon.png"
                alt=""
                className="h-5 w-5 object-contain brightness-0 invert"
              />
            </div>
          )}
          <span className={MILESTONE_AMOUNT_CLASS}>{milestone.amount}</span>
        </div>
      ))}

      <p className={PROGRESS_STATUS_CLASS}>
        <span className={PROGRESS_STATUS_TITLE_CLASS}>You have earned ₹2,000</span>
        <span className={PROGRESS_STATUS_SUBTITLE_CLASS}>
          1 more successfull Subscription to unlock ₹2,500 bonus
        </span>
      </p>

      <section className={MAIN_PANEL_CLASS} aria-label="Refer and earn">
        <div className="box-border flex items-start justify-between">
          <div className="relative box-border h-[68px] w-[453px]">
            <h2 className={SECTION_TITLE_CLASS}>Refer & Earn</h2>
            <p className={SECTION_SUBTITLE_CLASS}>Invite friends & earn reward together.</p>
          </div>
          <Link href="/invite-friends" className={INVITE_BUTTON_CLASS}>
            <span className={INVITE_BUTTON_LABEL_CLASS}>+ Invite Friends</span>
          </Link>
        </div>
      </section>

      <section className={USERS_PANEL_CLASS} aria-label="Referred users" />

      <h3 className={REFERRED_USERS_TITLE_CLASS}>Referred Users</h3>

      {REFERRED_USERS.filter((user) => user.position).map((user, index) => (
        <div
          key={`${user.status}-${index}`}
          className={`${USER_ROW_CLASS} ${user.position}`}
        >
          <div className="box-border flex min-w-0 flex-1 items-center gap-[14px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/arun-kumar-avatar.png"
              alt=""
              className={USER_AVATAR_CLASS}
            />
            <div className="box-border min-w-0">
              <p className={USER_NAME_CLASS}>{user.name}</p>
              <p className={USER_EMAIL_CLASS}>{user.email}</p>
            </div>
          </div>
          <div className={USER_STATUS_AMOUNT_GROUP_CLASS}>
            <StatusBadge status={user.status} />
            <div className={USER_ROW_DIVIDER_CLASS} aria-hidden />
            <span className={USER_AMOUNT_CLASS}>
              {user.amount === '-' ? (
                <span className={USER_AMOUNT_DASH_CLASS}>-</span>
              ) : (
                user.amount
              )}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
