'use client';

import Link from 'next/link';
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

const CONFIRMED_HERO_BG_CLASS =
  'absolute left-0 top-[73px] z-0 box-border h-[296px] w-[1440px] rotate-180 bg-[#061517] opacity-100';

const CONFIRMED_CHECK_CIRCLE_CLASS =
  'absolute left-[41px] top-[173px] z-10 box-border h-[63px] w-[63px] object-contain opacity-100';

const CONFIRMED_TITLE_CLASS =
  'absolute left-[124px] top-[176px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-[#5C8F57] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SUBTITLE_CLASS =
  'absolute left-[124px] top-[216px] z-10 box-border flex h-[20px] w-[624px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#5C8F57] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_BOOKING_CARD_CLASS =
  'absolute left-[40px] top-[310px] z-10 box-border h-[931px] w-[591px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CONFIRMED_BOOKING_TITLE_CLASS =
  'absolute left-[75.41px] top-[343px] z-[11] box-border flex h-[34px] w-[442.8763732910156px] items-center gap-2 text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_BOOKING_ID_CLASS =
  'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const CONFIRMED_BOOKING_SUBTITLE_CLASS =
  'absolute left-[74.4px] top-[379px] z-[11] box-border flex h-[34px] w-[447.9205322265625px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_OFFERING_CARD_CLASS =
  'absolute left-[74px] top-[450px] z-[11] box-border h-[127px] w-[516px] rounded-[20px] p-[1px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 shadow-[0px_0px_15px_0px_#CECECE40]';

const CONFIRMED_OFFERING_CARD_INNER_CLASS =
  'relative box-border flex h-full w-full flex-col rounded-[19px] bg-[#181D25] pb-3 pl-[22px] pr-4 pt-[18px] opacity-100';

const CONFIRMED_OFFERING_TITLE_CLASS =
  'box-border flex h-[25px] w-[269px] shrink-0 items-center text-[20px] font-medium leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_OFFERING_RATING_CLASS =
  'absolute left-[422px] top-[18px] box-border flex h-[28px] w-[71px] items-center justify-center gap-1 rounded-[6px] bg-[#1D232B] opacity-100';

const CONFIRMED_SKILL_BUILDING_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[105px] shrink-0 rounded-[6px] bg-[#1B3843] opacity-100';

const CONFIRMED_SKILL_BUILDING_TAG_TEXT_CLASS =
  'absolute left-[7px] top-[2px] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#2BCCC9] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_OFFERING_CLOCK_ICON_CLASS =
  'box-border h-[13px] w-[13px] shrink-0 object-contain opacity-100';

const CONFIRMED_OFFERING_PRICE_CLASS =
  'absolute left-[418px] top-[85px] z-[1] box-border flex h-[21px] w-[76px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SUMMARY_CARD_CLASS =
  'absolute left-[74px] top-[607px] z-[11] box-border h-[350px] w-[516px] rounded-[15px] bg-[#181D25] opacity-100';

const CONFIRMED_SUMMARY_TITLE_CLASS =
  'absolute left-[20px] top-[23px] box-border flex h-[20px] w-[69px] items-center text-[16px] font-medium leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_DOWNLOAD_INVOICE_CLASS =
  'absolute left-[312px] top-[17px] box-border inline-flex h-[34px] w-[187px] items-center justify-center gap-2 rounded-[12px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const CONFIRMED_DOWNLOAD_INVOICE_TEXT_CLASS =
  'box-border flex h-[24px] w-[126px] shrink-0 items-center justify-center text-center align-middle text-[16px] font-[400] not-italic leading-[24px] tracking-[0] text-[#FDFFFF] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_DOWNLOAD_ICON_WRAPPER_CLASS =
  'relative box-border h-[19.00634765625px] w-[19.00634765625px] shrink-0 opacity-100';

const CONFIRMED_DOWNLOAD_ICON_CLASS =
  'absolute left-[3.17px] top-[3.17px] box-border h-[12.666670799255371px] w-[12.66667652130127px] object-contain opacity-100 brightness-0 invert';

const CONFIRMED_SUMMARY_DIVIDER_CLASS =
  'absolute left-[20px] top-[66px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const CONFIRMED_SESSION_LABEL_CLASS =
  'absolute left-[20px] top-[78px] box-border flex h-[18px] w-[153px] items-center text-[14px] font-normal leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_TYPE_CLASS =
  'absolute left-[20px] top-[101px] box-border flex h-[15px] w-[143px] items-center text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_DATETIME_CLASS =
  'absolute left-[329px] top-[101px] box-border flex h-[15px] w-[172px] items-center text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_FEE_DIVIDER_CLASS =
  'absolute left-[20px] top-[135px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const CONFIRMED_FEE_ROWS_CLASS =
  'absolute left-[20px] top-[155px] box-border flex h-[70px] w-[479px] flex-col gap-[11px] opacity-100';

const CONFIRMED_FEE_ROW_CLASS = 'flex w-full items-center justify-between';

const CONFIRMED_FEE_ITEMS = [
  { label: 'Session Fee', value: '₹2,500' },
  { label: 'Platform Fee', value: '₹125' },
  { label: 'GST (18%)', value: '₹477' },
] as const;

const CONFIRMED_TOTAL_DIVIDER_CLASS =
  'absolute left-[20px] top-[242px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const CONFIRMED_TOTAL_LABEL_CLASS =
  'absolute left-[20px] top-[268px] box-border flex h-[19px] w-[36px] items-center text-[15px] font-bold leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_TOTAL_AMOUNT_CLASS =
  'absolute left-[428px] top-[264px] box-border flex h-[25px] w-[70px] items-center justify-end text-[20px] font-medium leading-[100%] tracking-[0] opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const CONFIRMED_CANCELLATION_POLICY_CARD_CLASS =
  'absolute left-[74px] top-[994px] z-[12] box-border h-[187px] w-[516px] overflow-hidden rounded-[15px] bg-[#181D25] opacity-100';

const CONFIRMED_CANCELLATION_POLICY_HEADER_CLASS =
  'absolute left-[20px] top-[20px] z-[1] flex items-center gap-2';

const CONFIRMED_CANCELLATION_POLICY_ICON_WRAPPER_CLASS =
  'relative box-border h-[24px] w-[24px] shrink-0 opacity-100';

const CONFIRMED_CANCELLATION_POLICY_ICON_INNER_CLASS =
  'box-border h-full w-full object-contain opacity-100 brightness-0 invert';

const CONFIRMED_CANCELLATION_POLICY_CLASS =
  'box-border flex h-[20px] w-[135px] items-center text-left text-[16px] font-medium leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_CANCELLATION_POLICY_BODY_CLASS =
  'absolute left-[20px] top-[59px] z-[1] box-border h-[105px] w-[476px] list-disc space-y-0 pl-[18px] text-[12px] font-normal leading-[21px] tracking-[0] text-[#888888] opacity-100 marker:text-[#888888] [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_CARD_CLASS =
  'absolute left-[672px] top-[310px] z-10 box-border h-[690px] w-[728px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CONFIRMED_SESSION_TITLE_CLASS =
  'absolute left-[716.01px] top-[343px] z-[11] box-border flex h-[34px] w-[442.8763732910156px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_SUBTITLE_CLASS =
  'absolute left-[715px] top-[379px] z-[11] box-border flex h-[34px] w-[447.9205322265625px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_INSTRUCTION_ICON_POSITIONED_CLASS =
  'absolute z-[12] box-border flex h-[54.43017578125px] w-[54.43017578125px] items-center justify-center rounded-full bg-[#1D3237] opacity-100';

const CONFIRMED_CALENDAR_INVITE_ICON_CLASS =
  'absolute left-[731.64px] top-[468.64px] z-[13] box-border h-[24px] w-[24px] object-contain opacity-100';

const CONFIRMED_CALENDAR_INVITE_TITLE_CLASS =
  'absolute left-[785px] top-[456px] z-[12] box-border flex h-[22px] w-[237px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_CALENDAR_INVITE_DESCRIPTION_CLASS =
  'absolute left-[785px] top-[489px] z-[12] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_REMINDER_ICON_CLASS =
  'absolute left-[731.64px] top-[568.64px] z-[13] box-border h-[24px] w-[24px] object-contain opacity-100';

const CONFIRMED_SESSION_REMINDER_TITLE_CLASS =
  'absolute left-[785px] top-[556px] z-[12] box-border flex h-[22px] w-[273px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_SESSION_REMINDER_DESCRIPTION_CLASS =
  'absolute left-[785px] top-[589px] z-[12] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_ESCROW_PAYMENT_TITLE_CLASS =
  'absolute left-[785px] top-[656px] z-[12] box-border flex h-[22px] w-[273px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_ESCROW_PAYMENT_DESCRIPTION_CLASS =
  'absolute left-[785px] top-[689px] z-[12] box-border flex h-[19px] w-[395px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_JOIN_BOX_CLASS =
  'absolute left-[715px] top-[756px] z-[11] box-border h-[100px] w-[653px] rounded-[20px] bg-[#181D25] opacity-100';

const CONFIRMED_JOIN_TEXT_CLASS =
  'absolute left-[738px] top-[780px] z-[12] box-border flex h-[21px] w-[242px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_JOIN_SUBTEXT_CLASS =
  'absolute left-[738px] top-[807px] z-[12] box-border flex h-[25px] w-[269px] items-center text-[20px] font-medium leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_JOIN_BUTTON_CLASS =
  'absolute left-[1159px] top-[783px] z-[12] box-border inline-flex h-[48px] w-[184px] cursor-not-allowed items-center justify-center gap-2 rounded-[10px] bg-[#35393F] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100';

const CONFIRMED_JOIN_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[86px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_JOIN_CAMERA_ICON_CLASS =
  'box-border h-[18px] w-[18px] shrink-0 bg-[#8C8C8C] opacity-100 [mask-image:url(/images/video-camera-icon.png)] [mask-size:contain] [mask-repeat:no-repeat] [mask-position:center] [-webkit-mask-image:url(/images/video-camera-icon.png)] [-webkit-mask-size:contain] [-webkit-mask-repeat:no-repeat] [-webkit-mask-position:center]';

const CONFIRMED_KEEP_EXPLORING_CLASS =
  'absolute left-[716px] top-[896px] z-[11] box-border inline-flex h-[48px] w-[313px] rounded-[10px] p-px bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 transition-opacity hover:opacity-90';

const CONFIRMED_KEEP_EXPLORING_INNER_CLASS =
  'box-border flex h-full w-full items-center justify-center rounded-[9px] bg-[#232C3A] opacity-100';

const CONFIRMED_KEEP_EXPLORING_TEXT_CLASS =
  'box-border flex h-[24px] w-[108px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const CONFIRMED_VIEW_SESSIONS_CLASS =
  'absolute left-[1049px] top-[896px] z-[11] box-border inline-flex h-[48px] w-[313px] items-center justify-center rounded-[10px] bg-[#064655] opacity-100 transition-opacity hover:opacity-90';

const CONFIRMED_VIEW_SESSIONS_TEXT_CLASS =
  'box-border flex h-[24px] w-[123px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const BOOKING_ID = '#BKLF928392';
const TOTAL_AMOUNT = 1500;

const SESSION_INSTRUCTIONS = [
  {
    title: 'Calendar Invite Sent',
    description: 'A calendar invite has been sent on your email.',
    icon: 'calendar',
    iconTop: 453,
    iconLeft: 716,
  },
  {
    title: 'Session Reminder Scheduled',
    description: 'We will remind you 30 minutes before the session.',
    icon: 'reminder',
    iconTop: 553,
    iconLeft: 716,
  },
  {
    title: 'Escrow Payment Secured',
    description: 'Your payment is held securely in Escrow.',
    icon: 'lock',
    iconTop: 653,
    iconLeft: 716,
  },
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
      pathname.startsWith('/book-session') ||
      pathname.startsWith('/booking-confirmed')
    );
  }
  return pathname.startsWith(href);
}

function LyftrrLogo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
  );
}

function BookingConfirmedCheckIcon() {
  return (
    <svg
      className={CONFIRMED_CHECK_CIRCLE_CLASS}
      width="63"
      height="63"
      viewBox="0 0 63 63"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <circle cx="31.5" cy="31.5" r="31.5" fill="#48D45A" />
      <path
        d="M17 31.5L27 41.5L46 22"
        stroke="#000000"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <span className={CONFIRMED_DOWNLOAD_ICON_WRAPPER_CLASS} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/download-invoice-icon.png" alt="" className={CONFIRMED_DOWNLOAD_ICON_CLASS} />
    </span>
  );
}

function CancellationPolicyIcon() {
  return (
    <span className={CONFIRMED_CANCELLATION_POLICY_ICON_WRAPPER_CLASS} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/cancellation-policy-icon.png" alt="" className={CONFIRMED_CANCELLATION_POLICY_ICON_INNER_CLASS} />
    </span>
  );
}

function CalendarInviteIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/calendar-invite-icon.png" alt="" className={CONFIRMED_CALENDAR_INVITE_ICON_CLASS} aria-hidden />
  );
}

function SessionReminderIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/session-reminder-icon.png" alt="" className={CONFIRMED_SESSION_REMINDER_ICON_CLASS} aria-hidden />
  );
}

function InstructionIcon({ type }: { type: (typeof SESSION_INSTRUCTIONS)[number]['icon'] }) {
  if (type === 'calendar' || type === 'reminder') {
    return null;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/trust-lock-icon.png" alt="" className="h-5 w-4 object-contain" aria-hidden />
  );
}

export default function BookingConfirmedPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Alan Smith';

  return (
    <div className="relative mx-auto min-h-[1280px] w-full max-w-[1502px] overflow-x-clip pb-16">
      <header className="sticky top-0 z-40 relative -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
        <div className="relative flex h-full w-full items-center justify-between px-6 lg:px-10">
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
            <button type="button" aria-label="Notifications" className={HEADER_NOTIFICATION_BUTTON_CLASS}>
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
                <path d="M1 1L4 3L7 1" stroke="#FFFFFF" strokeWidth={1.33} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      <section className={CONFIRMED_HERO_BG_CLASS} aria-hidden />

      <section className={CONFIRMED_BOOKING_CARD_CLASS} aria-hidden />

      <BookingConfirmedCheckIcon />

      <h1 className={CONFIRMED_TITLE_CLASS}>Booking Confirmed!</h1>

      <p className={CONFIRMED_SUBTITLE_CLASS}>
        Thanks for choosing us! You will receive a confirmation on your email shortly.
      </p>

      <h2 className={CONFIRMED_BOOKING_TITLE_CLASS}>
        Booking Details <span className="text-[#5B5B5B]">|</span>{' '}
        <span className={CONFIRMED_BOOKING_ID_CLASS}>{BOOKING_ID}</span>
      </h2>

      <p className={CONFIRMED_BOOKING_SUBTITLE_CLASS}>Here are the details of your booking</p>

      <div className={CONFIRMED_OFFERING_CARD_CLASS}>
        <div className={CONFIRMED_OFFERING_CARD_INNER_CLASS}>
          <h3 className={CONFIRMED_OFFERING_TITLE_CLASS}>SQLs for PMs Bootcamp</h3>
          <div className={CONFIRMED_OFFERING_RATING_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] shrink-0 object-contain" aria-hidden />
            <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-normal leading-[20px] text-transparent [font-family:var(--font-outfit)]">
              4.8
            </span>
          </div>
          <span className={CONFIRMED_SKILL_BUILDING_TAG_BG_CLASS}>
            <span className={CONFIRMED_SKILL_BUILDING_TAG_TEXT_CLASS}>Skill Building</span>
          </span>
          <div className="relative mt-[15px] flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/clock-icon.png" alt="" className={CONFIRMED_OFFERING_CLOCK_ICON_CLASS} aria-hidden />
              <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">
                60 mins
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/video-camera-icon.png" alt="" className="h-[16px] w-[16px] shrink-0 object-contain" aria-hidden />
              <span className="text-[14px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">
                Video Meet
              </span>
            </div>
          </div>
          <p className={CONFIRMED_OFFERING_PRICE_CLASS}>Rs. 1500</p>
        </div>
      </div>

      <div className={CONFIRMED_SUMMARY_CARD_CLASS}>
        <p className={CONFIRMED_SUMMARY_TITLE_CLASS}>Summary</p>
        <button type="button" className={CONFIRMED_DOWNLOAD_INVOICE_CLASS}>
          <DownloadIcon />
          <span className={CONFIRMED_DOWNLOAD_INVOICE_TEXT_CLASS}>Download Invoice</span>
        </button>
        <div className={CONFIRMED_SUMMARY_DIVIDER_CLASS} aria-hidden />
        <p className={CONFIRMED_SESSION_LABEL_CLASS}>Session with Arun Kumar</p>
        <p className={CONFIRMED_SESSION_TYPE_CLASS}>1:1 Career Strategy Session</p>
        <p className={CONFIRMED_SESSION_DATETIME_CLASS}>30 April 2026, 2:00 PM&nbsp;&nbsp;·&nbsp;&nbsp;60 min</p>
        <div className={CONFIRMED_FEE_DIVIDER_CLASS} aria-hidden />
        <div className={CONFIRMED_FEE_ROWS_CLASS}>
          {CONFIRMED_FEE_ITEMS.map((row) => (
            <div key={row.label} className={CONFIRMED_FEE_ROW_CLASS}>
              <span className="text-[14px] font-normal text-[#8E8E8E] [font-family:var(--font-outfit)]">{row.label}</span>
              <span className="text-[14px] font-normal text-[#DDDDDD] [font-family:var(--font-outfit)]">{row.value}</span>
            </div>
          ))}
        </div>
        <div className={CONFIRMED_TOTAL_DIVIDER_CLASS} aria-hidden />
        <p className={CONFIRMED_TOTAL_LABEL_CLASS}>Total</p>
        <p className={CONFIRMED_TOTAL_AMOUNT_CLASS}>Rs.{TOTAL_AMOUNT}</p>
      </div>

      <div className={CONFIRMED_CANCELLATION_POLICY_CARD_CLASS}>
        <div className={CONFIRMED_CANCELLATION_POLICY_HEADER_CLASS}>
          <CancellationPolicyIcon />
          <button type="button" className={`${CONFIRMED_CANCELLATION_POLICY_CLASS} transition-opacity hover:opacity-80`}>
            Cancellation Policy
          </button>
        </div>
        <ul className={CONFIRMED_CANCELLATION_POLICY_BODY_CLASS}>
          <li>
            Sessions may be cancelled up to 24 hours before the scheduled start time for a full refund or free
            rescheduling.
          </li>
          <li>Cancellations made within 24 hours of the session are non-refundable.</li>
          <li>
            Missed sessions (no-shows) are considered completed and cannot be refunded or rescheduled.
          </li>
        </ul>
      </div>

      <h2 className={CONFIRMED_SESSION_TITLE_CLASS}>Session Details</h2>
      <p className={CONFIRMED_SESSION_SUBTITLE_CLASS}>Please read these instructions carefully.</p>

      {SESSION_INSTRUCTIONS.map(
        (item) =>
          'iconTop' in item && item.iconTop != null && 'iconLeft' in item && item.iconLeft != null ? (
            <div
              key={`${item.title}-icon`}
              className={CONFIRMED_INSTRUCTION_ICON_POSITIONED_CLASS}
              style={{ top: item.iconTop, left: item.iconLeft }}
            >
              <InstructionIcon type={item.icon} />
            </div>
          ) : null,
      )}

      <CalendarInviteIcon />
      <SessionReminderIcon />

      <p className={CONFIRMED_CALENDAR_INVITE_TITLE_CLASS}>Calendar Invite Sent</p>
      <p className={CONFIRMED_CALENDAR_INVITE_DESCRIPTION_CLASS}>
        A calendar invite has been sent on your email.
      </p>

      <p className={CONFIRMED_SESSION_REMINDER_TITLE_CLASS}>Session Reminder Scheduled</p>
      <p className={CONFIRMED_SESSION_REMINDER_DESCRIPTION_CLASS}>
        We will remind you 30 minutes before the session.
      </p>

      <p className={CONFIRMED_ESCROW_PAYMENT_TITLE_CLASS}>Escrow Payment Secured</p>
      <p className={CONFIRMED_ESCROW_PAYMENT_DESCRIPTION_CLASS}>
        Your payment is held securely in Escrow.
      </p>

      <section className={CONFIRMED_JOIN_BOX_CLASS} aria-hidden />

      <p className={CONFIRMED_JOIN_TEXT_CLASS}>Join Session will be available</p>
      <p className={CONFIRMED_JOIN_SUBTEXT_CLASS}>30 minutes before start time</p>

      <button type="button" disabled className={CONFIRMED_JOIN_BUTTON_CLASS}>
        <span className={CONFIRMED_JOIN_CAMERA_ICON_CLASS} aria-hidden />
        <span className={CONFIRMED_JOIN_BUTTON_TEXT_CLASS}>Join Session</span>
      </button>

      <Link href="/connect-lifter" className={CONFIRMED_KEEP_EXPLORING_CLASS}>
        <span className={CONFIRMED_KEEP_EXPLORING_INNER_CLASS}>
          <span className={CONFIRMED_KEEP_EXPLORING_TEXT_CLASS}>Keep Exploring</span>
        </span>
      </Link>

      <Link href="/sessions-upcoming" className={CONFIRMED_VIEW_SESSIONS_CLASS}>
        <span className={CONFIRMED_VIEW_SESSIONS_TEXT_CLASS}>View My Sessions</span>
      </Link>

      <section className={CONFIRMED_SESSION_CARD_CLASS} aria-hidden />
    </div>
  );
}
