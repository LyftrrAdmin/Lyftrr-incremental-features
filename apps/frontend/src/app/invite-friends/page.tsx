'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const REFERRAL_CODE = 'AlanSmith500';
const REFERRAL_LINK = 'http://lyftrr.appinvite/Alan Smith';

const PAGE_CLASS = 'relative min-h-[max(100vh,1450px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const INVITE_PANEL_CLASS =
  'absolute left-[389px] top-[245px] z-[11] box-border h-[519px] w-[1026px] overflow-hidden rounded-[40px] px-[40px] py-[36px] opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const INVITE_PANEL_GRADIENT_CLASS =
  'pointer-events-none absolute left-0 top-[1px] z-0 box-border h-[518px] w-[814px] rounded-bl-[40px] rounded-tl-[40px] opacity-100 [background:linear-gradient(270.67deg,rgba(12,16,23,0)_0.83%,rgba(12,16,23,0.7)_63.49%)]';

const SECTION_TITLE_CLASS =
  'box-border flex h-[34px] w-[453px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SECTION_SUBTITLE_CLASS =
  'absolute left-0 top-[34px] box-border flex h-[34px] w-[453px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const FIELD_LABEL_CLASS =
  'absolute left-0 top-0 box-border flex h-4 w-[959px] items-center text-[16px] font-medium leading-4 tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const REFERRAL_CODE_FIELD_CLASS =
  'absolute left-0 top-[36px] box-border flex h-[58px] w-[959px] items-center justify-end rounded-[11px] bg-[#354749] px-[16px] opacity-100 shadow-[0px_4px_20px_0px_#0000000F]';

const LINK_FIELD_CLASS =
  'box-border flex h-[58px] w-[959px] items-center justify-between rounded-[11px] bg-[#354749] px-[16px] opacity-100 shadow-[0px_4px_20px_0px_#0000000F]';

const CODE_VALUE_CLASS =
  'absolute left-[27.36px] top-[56px] z-[1] box-border flex h-[19px] w-[202px] items-center uppercase bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[15px] font-extrabold leading-none tracking-[51%] text-transparent opacity-100 [font-family:var(--font-outfit)]';

const LINK_VALUE_CLASS =
  'box-border truncate text-[16px] font-normal leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const DIVIDER_CLASS =
  'box-border relative my-[8px] flex h-5 w-full items-center justify-center gap-[16px] opacity-100';

const DIVIDER_LINE_CLASS =
  'box-border h-0 w-[113px] border-t border-solid border-[#FFFFFF33] opacity-100';

const DIVIDER_TEXT_CLASS =
  'relative z-[1] box-border flex h-4 w-[122px] shrink-0 items-center justify-center text-center text-[16px] font-medium leading-4 tracking-[0] text-[#D6D6D666] opacity-100 [font-family:var(--font-outfit)]';

const SHARE_LABEL_CLASS =
  'box-border mb-[12px] flex h-4 w-[959px] items-center text-[16px] font-medium leading-4 tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const SHARE_ROW_CLASS =
  'box-border flex h-[44px] w-[959px] items-center gap-[20px] opacity-100';

const SHARE_BUTTON_CLASS =
  'box-border inline-flex h-[44px] w-[224.75px] shrink-0 items-center justify-center gap-[10px] rounded-[6px] bg-[#1D232B] opacity-100 transition-opacity hover:opacity-90';

const SHARE_BUTTON_LABEL_CLASS =
  'box-border flex h-[15px] items-center whitespace-nowrap text-[12px] font-normal leading-none tracking-[0px] text-[#ABBED1] opacity-100 [font-family:var(--font-outfit)]';

const SHARE_BUTTON_LABEL_WIDTHS = {
  WhatsApp: 'w-[58px]',
  Instagram: '',
  LinkedIn: '',
  'Twitter/X': '',
} as const;

const QR_PANEL_CLASS =
  'absolute left-[389px] top-[788px] z-[11] box-border flex h-[259px] w-[1026px] items-center gap-[28px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] px-[32px] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const QR_FRAME_CLASS =
  'box-border h-[142px] w-[142px] shrink-0 overflow-hidden rounded-[10px] object-cover opacity-100';

const QR_COPY_TITLE_CLASS =
  'box-border flex h-[34px] w-[453px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const QR_COPY_SUBTITLE_CLASS =
  'absolute left-0 top-[34px] box-border flex h-[34px] w-[453px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const DOWNLOAD_QR_BUTTON_CLASS =
  'ml-auto box-border inline-flex h-[44px] w-max shrink-0 items-center justify-center gap-[6px] rounded-[10px] border border-solid border-transparent py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#35393F,#35393F)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const DOWNLOAD_QR_LABEL_CLASS =
  'box-border flex h-6 w-[100px] shrink-0 items-center justify-center whitespace-nowrap text-center text-[16px] font-normal leading-6 tracking-[0px] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const EARN_PANEL_CLASS =
  'absolute left-[389px] top-[1071px] z-[11] box-border flex h-[233px] w-[1026px] flex-col items-center rounded-[40px] bg-[#11161D] px-[40px] py-[32px] opacity-100';

const EARN_TITLE_CLASS =
  'absolute left-[690px] top-[1106px] z-[12] box-border flex h-[34px] w-[334.11114501953125px] items-center justify-center text-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const EARN_COLUMN_CLASS =
  'relative box-border flex w-[336.9258117675781px] flex-col items-center text-center opacity-100';

const EARN_COLUMN_SUBSCRIBE_CLASS =
  'relative left-[54px] box-border flex w-[336.9258117675781px] flex-col items-center text-center opacity-100';

const EARN_COLUMNS_CLASS =
  'absolute left-[73.07px] top-[112px] z-[1] box-border flex w-[870.1453857421875px] items-start gap-[75px] opacity-100';

const EARN_HEADING_ROW_JOIN_CLASS =
  'box-border relative left-[-78px] flex h-[44px] w-full items-center justify-center gap-[10px] opacity-100';

const EARN_ICON_SHELL_CLASS =
  'relative box-border flex h-[43.994140625px] w-[44.646873474121094px] shrink-0 items-center justify-center rounded-full bg-[#1B2731] opacity-100';

const EARN_JOIN_ICON_CLASS =
  'absolute left-[11.93px] top-[11px] box-border h-[21px] w-[21px] object-contain opacity-100';

const EARN_HEADING_JOIN_CLASS =
  'relative top-[-8px] box-border flex h-[22px] shrink-0 items-center whitespace-nowrap text-[20px] font-medium leading-none tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const EARN_BODY_JOIN_CLASS =
  'box-border relative left-[45px] mt-[2px] flex h-[23px] w-[336.9258117675781px] items-center justify-center text-center text-[16px] font-light leading-none tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const EARN_BODY_SUBSCRIBE_CLASS =
  'box-border relative left-[-18px] mt-[2px] flex h-[23px] w-[336.9258117675781px] items-center justify-center text-center text-[16px] font-light leading-none tracking-[0px] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const EARN_TEXT_BLOCK_JOIN_CLASS =
  'relative top-[-18px] box-border flex w-full flex-col items-center opacity-100';

const REWARD_BADGE_JOIN_CLASS =
  'relative left-[-65px] box-border mt-[12px] inline-flex h-[29px] w-[73px] items-center justify-center rounded-[6px] bg-[#1D232B] opacity-100';

const REWARD_BADGE_SUBSCRIBE_CLASS =
  'relative left-[-95px] box-border mt-[12px] inline-flex h-[29px] w-[73px] items-center justify-center rounded-[6px] bg-[#1D232B] opacity-100';

const REWARD_BADGE_LABEL_CLASS =
  'absolute left-4 top-[5px] box-border flex h-5 w-[41px] items-center justify-center text-center text-[18px] font-semibold leading-5 tracking-[0px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const SHARE_CHANNELS = [
  { label: 'WhatsApp', icon: 'whatsapp' },
  { label: 'Instagram', icon: 'instagram' },
  { label: 'LinkedIn', icon: 'linkedin' },
  { label: 'Twitter/X', icon: 'twitter' },
] as const;

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden>
      <rect x="7" y="7" width="9" height="9" rx="1.5" stroke="white" strokeWidth="1.4" />
      <path
        d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7"
        stroke="white"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function ShareIcon({ type }: { type: (typeof SHARE_CHANNELS)[number]['icon'] }) {
  if (type === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path
          fill="#4CAF50"
          d="M12.04 2C6.58 2 2.15 6.4 2.15 11.82c0 1.96.52 3.8 1.44 5.4L2 22l4.95-1.52a9.9 9.9 0 0 0 5.09 1.4h.01c5.46 0 9.89-4.4 9.89-9.82S17.5 2 12.04 2Z"
        />
        <path
          fill="#FAFAFA"
          d="M17.8 15.98c-.24.67-1.4 1.23-1.93 1.31-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.6-2.9-1.25-4.79-4.17-4.93-4.36-.14-.2-1.16-1.54-1.16-2.94 0-1.4.73-2.09 1-2.37.26-.28.57-.35.76-.35h.55c.18 0 .41-.06.64.49.24.57.82 2 .89 2.14.07.14.12.3.02.49-.1.2-.15.32-.3.49-.14.17-.3.38-.43.51-.14.14-.29.29-.12.56.16.28.73 1.2 1.56 1.94 1.08.96 1.98 1.26 2.26 1.4.28.14.44.12.6-.07.17-.2.7-.81.89-1.09.18-.28.37-.23.62-.14.26.1 1.62.76 1.9.9.28.14.46.2.53.32.07.11.07.66-.17 1.33Z"
        />
      </svg>
    );
  }

  if (type === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden>
        <rect x="3" y="3" width="18" height="18" rx="5" stroke="#E1306C" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="4" stroke="#E1306C" strokeWidth="1.6" />
        <circle cx="17.5" cy="6.5" r="1" fill="#E1306C" />
      </svg>
    );
  }

  if (type === 'linkedin') {
    return (
      <svg viewBox="0 0 22 22" className="h-[22px] w-[22px]" aria-hidden>
        <rect width="22" height="22" rx="3" fill="#0077B5" />
        <path
          fill="#FFFFFF"
          d="M6.4 8.2H3.9V18h2.5V8.2ZM5.15 7.1a1.45 1.45 0 1 0 0-2.9 1.45 1.45 0 0 0 0 2.9ZM18.1 18h-2.5v-4.4c0-1.05-.02-2.4-1.46-2.4-1.46 0-1.69 1.14-1.69 2.32V18H10V8.2h2.4v1.23h.03c.33-.63 1.15-1.3 2.37-1.3 2.54 0 3.01 1.67 3.01 3.85V18Z"
        />
      </svg>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/share-twitter-x-icon.png"
      alt=""
      className="box-border h-[22px] w-[22px] object-contain opacity-100"
      aria-hidden
    />
  );
}

function FriendsJoinIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/invite-friends-join-icon.png"
      alt=""
      className={EARN_JOIN_ICON_CLASS}
      aria-hidden
    />
  );
}

function FriendsSubscribeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden>
      <path
        d="M5 16.5 7.2 8.8 10.2 12l1.8-5.5L14 12l3-3.2 2 7.7H5Z"
        stroke="#16F3A2"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M5 18.5h14" stroke="#16F3A2" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // no-op if clipboard is unavailable
  }
}

export default function InviteFriendsPage() {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const handleCopy = async (type: 'code' | 'link', value: string) => {
    await copyText(value);
    setCopied(type);
    window.setTimeout(() => setCopied(null), 1500);
  };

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
          <Link href="/refer-and-earn" className="transition-colors hover:text-white">
            Refer & Earn
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <span>Invite Friends</span>
        </p>
      </header>

      <p className={PAGE_HEADER_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career.
      </p>

      <AccountSettingsSidebar />

      <section className={INVITE_PANEL_CLASS} aria-label="Invite friends">
        <div className={INVITE_PANEL_GRADIENT_CLASS} aria-hidden />
        <div className="relative z-[1] box-border flex h-full w-full flex-col gap-[28px]">
          <div className="relative box-border h-[68px] w-[453px]">
            <h2 className={SECTION_TITLE_CLASS}>Invite Friends to LYFTRR</h2>
            <p className={SECTION_SUBTITLE_CLASS}>Invite friends & earn reward together</p>
          </div>

          <div className="relative box-border h-[94px] w-[959px]">
            <p className={FIELD_LABEL_CLASS}>Your Referral Code</p>
            <div className={REFERRAL_CODE_FIELD_CLASS}>
              <button
                type="button"
                className="box-border inline-flex h-8 w-8 items-center justify-center opacity-100 transition-opacity hover:opacity-80"
                aria-label={copied === 'code' ? 'Copied referral code' : 'Copy referral code'}
                onClick={() => handleCopy('code', REFERRAL_CODE.toUpperCase())}
              >
                <CopyIcon />
              </button>
            </div>
            <span className={CODE_VALUE_CLASS}>{REFERRAL_CODE}</span>
          </div>

          <div className={DIVIDER_CLASS}>
            <span className={DIVIDER_LINE_CLASS} aria-hidden />
            <span className={DIVIDER_TEXT_CLASS}>or share your link</span>
            <span className={DIVIDER_LINE_CLASS} aria-hidden />
          </div>

          <div className={LINK_FIELD_CLASS}>
            <span className={LINK_VALUE_CLASS}>{REFERRAL_LINK}</span>
            <button
              type="button"
              className="box-border inline-flex h-8 w-8 shrink-0 items-center justify-center opacity-100 transition-opacity hover:opacity-80"
              aria-label={copied === 'link' ? 'Copied referral link' : 'Copy referral link'}
              onClick={() => handleCopy('link', REFERRAL_LINK)}
            >
              <CopyIcon />
            </button>
          </div>

          <div>
            <p className={SHARE_LABEL_CLASS}>Share Via</p>
            <div className={SHARE_ROW_CLASS}>
              {SHARE_CHANNELS.map((channel) => (
                <button key={channel.label} type="button" className={SHARE_BUTTON_CLASS}>
                  <ShareIcon type={channel.icon} />
                  <span
                    className={`${SHARE_BUTTON_LABEL_CLASS} ${SHARE_BUTTON_LABEL_WIDTHS[channel.label]}`}
                  >
                    {channel.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={QR_PANEL_CLASS} aria-label="QR code">
        <div className={QR_FRAME_CLASS}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/invite-referral-qr.png"
            alt="Referral QR code"
            className="h-full w-full rounded-[10px] object-cover"
          />
        </div>
        <div className="relative box-border h-[68px] w-[453px] min-w-0 flex-1">
          <p className={QR_COPY_TITLE_CLASS}>Scan to join with your code</p>
          <p className={QR_COPY_SUBTITLE_CLASS}>Great for Sharing in Person & meetups</p>
        </div>
        <a
          href="/images/invite-referral-qr.png"
          download="lyftrr-referral-qr.png"
          className={DOWNLOAD_QR_BUTTON_CLASS}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/download-qr-icon.png"
            alt=""
            className="box-border h-[18px] w-[18px] shrink-0 object-contain opacity-100"
            aria-hidden
          />
          <span className={DOWNLOAD_QR_LABEL_CLASS}>Download QR</span>
        </a>
      </section>

      <section className={EARN_PANEL_CLASS} aria-label="How you earn">
        <div className={EARN_COLUMNS_CLASS}>
          <div className={EARN_COLUMN_CLASS}>
            <div className={EARN_HEADING_ROW_JOIN_CLASS}>
              <div className={EARN_ICON_SHELL_CLASS}>
                <FriendsJoinIcon />
              </div>
              <p className={EARN_HEADING_JOIN_CLASS}>Friends Join</p>
            </div>
            <div className={EARN_TEXT_BLOCK_JOIN_CLASS}>
              <p className={EARN_BODY_JOIN_CLASS}>They signup using your referral link or code.</p>
              <span className={REWARD_BADGE_JOIN_CLASS}>
                <span className={REWARD_BADGE_LABEL_CLASS}>₹100</span>
              </span>
            </div>
          </div>
          <div className={EARN_COLUMN_SUBSCRIBE_CLASS}>
            <div className={EARN_HEADING_ROW_JOIN_CLASS}>
              <div className={EARN_ICON_SHELL_CLASS}>
                <FriendsSubscribeIcon />
              </div>
              <p className={EARN_HEADING_JOIN_CLASS}>Friends Subscribes</p>
            </div>
            <div className={EARN_TEXT_BLOCK_JOIN_CLASS}>
              <p className={EARN_BODY_SUBSCRIBE_CLASS}>They subscribe to any paid plan.</p>
              <span className={REWARD_BADGE_SUBSCRIBE_CLASS}>
                <span className={REWARD_BADGE_LABEL_CLASS}>₹500</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <h3 className={EARN_TITLE_CLASS}>How you Earn</h3>
    </div>
  );
}
