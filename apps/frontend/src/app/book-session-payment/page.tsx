'use client';

import Link from 'next/link';
import { useState } from 'react';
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

const PAYMENT_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_PAGE_BREADCRUMB_CLASS =
  'absolute left-[897px] top-[137px] z-10 box-border flex h-[20px] w-[503px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_BOOKING_SUMMARY_CARD_CLASS =
  'absolute left-[41px] top-[228px] z-10 box-border h-[657px] w-[584px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const PAYMENT_BOOKING_SUMMARY_TITLE_CLASS =
  'absolute left-[76.41px] top-[261px] z-[11] box-border flex h-[34px] w-[442.8763732910156px] items-center text-[24px] font-semibold leading-[20px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_BOOKING_SUMMARY_SUBTITLE_CLASS =
  'absolute left-[75.4px] top-[297px] z-[11] box-border flex h-[34px] w-[447.9205322265625px] items-center text-[16px] font-normal leading-[20px] tracking-normal text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_BOOKING_SUMMARY_OFFERING_CARD_CLASS =
  'absolute left-[75px] top-[368px] z-[11] box-border h-[127px] w-[516px] rounded-[20px] p-[1px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 shadow-[0px_0px_15px_0px_#CECECE40]';

const PAYMENT_BOOKING_SUMMARY_OFFERING_CARD_INNER_CLASS =
  'relative box-border flex h-full w-full flex-col rounded-[19px] bg-[#181D25] pb-3 pl-[22px] pr-4 pt-[18px] opacity-100';

const PAYMENT_BOOKING_SUMMARY_OFFERING_TITLE_CLASS =
  'box-border flex h-[25px] w-[269px] shrink-0 items-center text-[20px] font-medium leading-[24px] tracking-normal text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_BOOKING_SUMMARY_OFFERING_RATING_CLASS =
  'absolute left-[422px] top-[18px] box-border flex h-[28px] w-[71px] items-center justify-center gap-1 rounded-[6px] bg-[#1D232B] opacity-100';

const PAYMENT_BOOKING_SUMMARY_SKILL_BUILDING_TAG_BG_CLASS =
  'relative mt-[10px] box-border h-[25px] w-[105px] shrink-0 rounded-[6px] bg-[#1B3843] opacity-100';

const PAYMENT_BOOKING_SUMMARY_SKILL_BUILDING_TAG_TEXT_CLASS =
  'absolute left-[7px] top-[2px] box-border flex h-[21px] w-[92px] items-center justify-center text-center text-[12px] font-normal leading-[20px] tracking-normal text-[#2BCCC9] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_BOOKING_SUMMARY_OFFERING_CLOCK_ICON_CLASS =
  'box-border h-[13px] w-[13px] shrink-0 object-contain opacity-100';

const PAYMENT_BOOKING_SUMMARY_OFFERING_PRICE_CLASS =
  'absolute left-[418px] top-[85px] z-[1] box-border flex h-[21px] w-[76px] items-center text-[20px] font-normal leading-[20px] tracking-normal text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_CARD_CLASS =
  'absolute left-[75px] top-[525px] z-[11] box-border h-[334px] w-[516px] rounded-[15px] bg-[#181D25] opacity-100';

const PAYMENT_ORDER_SUMMARY_SECTION_CLASS = 'relative box-border h-full w-full';

const PAYMENT_ORDER_SUMMARY_TITLE_CLASS =
  'absolute left-[20px] top-[20px] box-border flex h-[20px] w-[116px] items-center text-[16px] font-[500] leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_DIVIDER_CLASS =
  'absolute left-[20px] top-[51px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const PAYMENT_ORDER_SUMMARY_SESSION_LABEL_CLASS =
  'absolute left-[20px] top-[63px] box-border flex h-[18px] w-[153px] items-center text-[14px] font-normal leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_SESSION_TYPE_CLASS =
  'absolute left-[20px] top-[86px] box-border flex h-[15px] w-[143px] items-center text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_SESSION_DATETIME_CLASS =
  'absolute left-[329px] top-[86px] box-border flex h-[15px] w-[172px] items-center text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_FEE_DIVIDER_CLASS =
  'absolute left-[20px] top-[120px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const PAYMENT_ORDER_SUMMARY_FEE_ROWS_CLASS =
  'absolute left-[20px] top-[138px] box-border flex h-[70px] w-[479px] flex-col gap-[11px] opacity-100';

const PAYMENT_ORDER_SUMMARY_FEE_ROW_CLASS = 'flex w-full items-center justify-between';

const PAYMENT_ORDER_SUMMARY_FEE_ITEMS = [
  { label: 'Session Fee', value: '₹2,500' },
  { label: 'Platform Fee', value: '₹125' },
  { label: 'GST (18%)', value: '₹477' },
] as const;

const PAYMENT_ORDER_SUMMARY_TOTAL_DIVIDER_CLASS =
  'absolute left-[20px] top-[233px] box-border h-px w-[480px] bg-[#3A3A3D] opacity-100';

const PAYMENT_ORDER_SUMMARY_TOTAL_LABEL_CLASS =
  'absolute left-[20px] top-[251px] box-border flex h-[19px] w-[36px] items-center text-[15px] font-bold leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_ORDER_SUMMARY_TOTAL_AMOUNT_CLASS =
  'absolute left-[428px] top-[247px] box-border flex h-[25px] w-[70px] items-center justify-end text-[20px] font-[500] leading-[100%] tracking-[0] opacity-100 [font-family:var(--font-outfit)] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent';

const PAYMENT_ORDER_SUMMARY_ESCROW_CLASS =
  'absolute left-[20px] top-[279px] box-border flex h-[14px] w-max items-center whitespace-nowrap text-[11px] font-normal leading-[100%] tracking-[0] text-[#22C55E] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_CARD_CLASS =
  'absolute left-[679px] top-[228px] z-10 box-border h-[657px] w-[720px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const PAYMENT_METHOD_TITLE_CLASS =
  'absolute left-[714.41px] top-[261px] z-[11] box-border flex h-[34px] w-[442.8763732910156px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_SUBTITLE_CLASS =
  'absolute left-[713.4px] top-[297px] z-[11] box-border flex h-[34px] w-[447.9205322265625px] items-center text-[16px] font-normal leading-[20px] tracking-[0] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_OPTIONS_PANEL_CLASS =
  'absolute left-[713px] top-[348px] z-[11] box-border h-[446px] w-[652px] rounded-[10px] bg-[#181D25] p-[20px] opacity-100';

const PAYMENT_METHOD_OPTIONS_LIST_CLASS =
  'box-border flex h-[318px] w-[612px] flex-col gap-[24px] opacity-100';

const PAYMENT_METHOD_OPTION_GRADIENT_BORDER_CLASS =
  'box-border h-[56px] w-[612px] rounded-[10px] p-px bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100';

const PAYMENT_METHOD_OPTION_BOX_CLASS =
  'box-border h-[56px] w-[612px] rounded-[10px] bg-[#1D232B] opacity-100';

const PAYMENT_METHOD_OPTION_INNER_CLASS =
  'box-border h-full w-full rounded-[9px] bg-[#1D232B] p-4 text-left';

const PAYMENT_METHOD_UPI_ID_LABEL_CLASS =
  'box-border flex h-[13px] w-[37px] shrink-0 items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_UPI_ID_BOX_CLASS =
  'box-border flex w-[612px] shrink-0 flex-col gap-2';

const PAYMENT_METHOD_UPI_ID_INPUT_WRAPPER_CLASS =
  'box-border flex h-[58px] w-full items-center rounded-[8px] bg-[#354749] px-4 opacity-100';

const PAYMENT_METHOD_UPI_ID_VALUE_CLASS =
  'w-full border-none bg-transparent text-[14px] font-normal leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 outline-none [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_UPI_OPTION_INNER_CLASS =
  'relative box-border h-full w-full rounded-[9px] bg-[#1D232B] p-4 text-left';

const PAYMENT_METHOD_UPI_OPTION_INDICATOR_CLASS =
  'absolute left-[16px] top-[18px] box-border h-[20px] w-[20px] rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 shadow-[0px_4px_20px_0px_#0000000F]';

const PAYMENT_METHOD_UPI_OPTION_INNER_DOT_CLASS =
  'absolute left-[19px] top-[21px] box-border h-[14px] w-[14px] rounded-[10px] bg-[#FFFFFF] opacity-100';

const PAYMENT_METHOD_OPTION_INDICATOR_UNSELECTED_CLASS =
  'absolute left-[16px] top-[18px] box-border h-[20px] w-[20px] rounded-[10px] bg-[#FFFFFF1A] opacity-100';

const PAYMENT_METHOD_UPI_OPTION_ROW_CLASS =
  'box-border flex w-full items-center gap-3 pl-[44px]';

const PAYMENT_METHOD_UPI_ID_PREFIX_CLASS =
  'box-border flex h-[18px] w-[23px] shrink-0 items-center text-[14px] font-semibold leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_UPI_APPS_CLASS =
  'text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888] [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_SECTION_CLASS =
  'absolute left-[41px] top-[925px] z-10 box-border h-[330px] w-[1358px] rounded-[40px] border border-solid border-[#FFFFFF1A] opacity-100';

const PAYMENT_TRUST_SECTION_INNER_CLASS =
  'relative h-full w-full overflow-hidden rounded-[40px] bg-[#11161D]';

const PAYMENT_TRUST_SECTION_BG_IMAGE_CLASS =
  'pointer-events-none absolute left-1/2 top-0 h-[145%] w-full origin-top object-cover object-top [transform:translateX(-50%)_perspective(520px)_rotateX(52deg)]';

const PAYMENT_TRUST_TITLE_CLASS =
  'absolute left-[499px] top-[963px] z-[11] box-border flex h-[34px] w-[442.2250671386719px] items-center justify-center text-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_FULL_REFUND_TITLE_CLASS =
  'absolute left-[242.91px] top-[1050px] z-[11] box-border flex h-[22px] w-[379.1828308105469px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_FULL_REFUND_DESCRIPTION_CLASS =
  'absolute left-[239px] top-[1075px] z-[11] box-border flex h-[23px] w-[480px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_CANCEL_ANYTIME_TITLE_CLASS =
  'absolute left-[864.82px] top-[1050px] z-[11] box-border flex h-[22px] w-[379.1828308105469px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_CANCEL_ANYTIME_DESCRIPTION_CLASS =
  'absolute left-[861.19px] top-[1075px] z-[11] box-border flex h-[23px] w-[483.5608215332031px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_FULL_REFUND_ICON_CLASS =
  'absolute left-[178px] top-[1052px] z-[11] box-border flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#1D3237] opacity-100';

const PAYMENT_TRUST_CLOCK_RING_CLASS =
  'box-border h-[18.002397537231445px] w-[18.002397537231445px] shrink-0 rounded-full p-[2px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100';

const PAYMENT_TRUST_CLOCK_INNER_CLASS =
  'box-border flex h-full w-full items-center justify-center rounded-full bg-[#1D3237]';

const PAYMENT_TRUST_CLOCK_HANDS_CLASS =
  'h-[10px] w-[10px] text-[#2BCCC9]';

const PAYMENT_TRUST_CANCEL_ANYTIME_ICON_CLASS =
  'absolute left-[794px] top-[1050px] z-[11] box-border flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#1D3237] opacity-100';

const PAYMENT_TRUST_CANCEL_ICON_CLASS =
  'box-border h-[17.997394561767578px] w-[17.997394561767578px] shrink-0 object-contain opacity-100';

const PAYMENT_TRUST_SECURE_PAYMENTS_TITLE_CLASS =
  'absolute left-[242.91px] top-[1146px] z-[11] box-border flex h-[22px] w-[379.1828308105469px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_SECURE_PAYMENTS_DESCRIPTION_CLASS =
  'absolute left-[239.28px] top-[1171px] z-[11] box-border flex h-[23px] w-[471.4718017578125px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_NO_HIDDEN_CHANGES_TITLE_CLASS =
  'absolute left-[864.82px] top-[1146px] z-[11] box-border flex h-[22px] w-[379.1828308105469px] items-center text-[20px] font-medium leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_NO_HIDDEN_CHANGES_DESCRIPTION_CLASS =
  'absolute left-[861.19px] top-[1171px] z-[11] box-border flex h-[23px] w-[445.9505310058594px] items-center text-[16px] font-light leading-[20px] tracking-[0] text-[#B8B5B5] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TRUST_SECURE_PAYMENTS_ICON_CLASS =
  'absolute left-[178px] top-[1148px] z-[11] box-border flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#1D3237] opacity-100';

const PAYMENT_TRUST_NO_HIDDEN_CHANGES_ICON_CLASS =
  'absolute left-[794px] top-[1146px] z-[11] box-border flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#1D3237] opacity-100';

const PAYMENT_TRUST_VERIFIED_ICON_CLASS =
  'box-border h-[20.000930786132812px] w-[20.008813858032227px] shrink-0 object-contain opacity-100';

const PAYMENT_TRUST_LOCK_ICON_CLASS =
  'box-border h-[21.00279426574707px] w-[16.00213050842285px] shrink-0 object-contain opacity-100';

const PAYMENT_PAY_BUTTON_CLASS =
  'absolute left-[20px] top-[378px] z-[12] box-border inline-flex h-[48px] w-[612px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-3 pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const PAYMENT_PAY_BUTTON_TEXT_CLASS =
  'box-border flex h-[24px] w-[154px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

type PaymentMethod = 'upi' | 'card' | 'netbanking';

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
    <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
  );
}

function FullRefundClockIcon() {
  return (
    <div className={PAYMENT_TRUST_CLOCK_RING_CLASS} aria-hidden>
      <div className={PAYMENT_TRUST_CLOCK_INNER_CLASS}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={PAYMENT_TRUST_CLOCK_HANDS_CLASS}>
          <path strokeLinecap="round" d="M12 8v4l2.5 2.5" />
        </svg>
      </div>
    </div>
  );
}

function TrustCancelIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/trust-cancel-icon.png" alt="" className={PAYMENT_TRUST_CANCEL_ICON_CLASS} aria-hidden />
  );
}

function TrustCheckIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/trust-verified-icon.png" alt="" className={PAYMENT_TRUST_VERIFIED_ICON_CLASS} aria-hidden />
  );
}

function TrustLockIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/trust-lock-icon.png" alt="" className={PAYMENT_TRUST_LOCK_ICON_CLASS} aria-hidden />
  );
}

function PaymentOptionSelectedIndicator() {
  return (
    <>
      <span className={PAYMENT_METHOD_UPI_OPTION_INDICATOR_CLASS} aria-hidden />
      <span className={PAYMENT_METHOD_UPI_OPTION_INNER_DOT_CLASS} aria-hidden />
    </>
  );
}

function PaymentOptionIndicator({ selected }: { selected: boolean }) {
  if (selected) {
    return <PaymentOptionSelectedIndicator />;
  }

  return <span className={PAYMENT_METHOD_OPTION_INDICATOR_UNSELECTED_CLASS} aria-hidden />;
}

export default function BookSessionPaymentPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'Alan Smith';
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [upiId, setUpiId] = useState('priya@okaxis');

  const totalAmount = 1500;

  return (
    <div className="relative mx-auto min-h-[1317px] w-full max-w-[1502px] overflow-x-clip pb-16">
      <header className="sticky top-0 z-40 -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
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

      <h1 className={PAYMENT_PAGE_TITLE_CLASS}>Book a Session</h1>
      <nav aria-label="Breadcrumb" className={PAYMENT_PAGE_BREADCRUMB_CLASS}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/connect-lifter" className="hover:opacity-80">
          Connect
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/lifter-details" className="hover:opacity-80">
          Lifters Detail
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <Link href="/book-session" className="hover:opacity-80">
          Book Session
        </Link>
      </nav>

      <h2 className={PAYMENT_BOOKING_SUMMARY_TITLE_CLASS}>Booking Summary</h2>
      <p className={PAYMENT_BOOKING_SUMMARY_SUBTITLE_CLASS}>
        Go through the details before making payment
      </p>

      <div className={PAYMENT_BOOKING_SUMMARY_OFFERING_CARD_CLASS}>
        <div className={PAYMENT_BOOKING_SUMMARY_OFFERING_CARD_INNER_CLASS}>
          <h3 className={PAYMENT_BOOKING_SUMMARY_OFFERING_TITLE_CLASS}>SQLs for PMs Bootcamp</h3>
          <div className={PAYMENT_BOOKING_SUMMARY_OFFERING_RATING_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] shrink-0 object-contain" aria-hidden />
            <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-normal leading-[20px] text-transparent [font-family:var(--font-outfit)]">
              4.8
            </span>
          </div>
          <span className={PAYMENT_BOOKING_SUMMARY_SKILL_BUILDING_TAG_BG_CLASS}>
            <span className={PAYMENT_BOOKING_SUMMARY_SKILL_BUILDING_TAG_TEXT_CLASS}>Skill Building</span>
          </span>
          <div className="relative mt-[15px] flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/clock-icon.png" alt="" className={PAYMENT_BOOKING_SUMMARY_OFFERING_CLOCK_ICON_CLASS} aria-hidden />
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
          <p className={PAYMENT_BOOKING_SUMMARY_OFFERING_PRICE_CLASS}>Rs. 1500</p>
        </div>
      </div>

      <section className={PAYMENT_BOOKING_SUMMARY_CARD_CLASS} aria-hidden />

      <div className={PAYMENT_ORDER_SUMMARY_CARD_CLASS}>
        <div className={PAYMENT_ORDER_SUMMARY_SECTION_CLASS}>
          <p className={PAYMENT_ORDER_SUMMARY_TITLE_CLASS}>Order Summary</p>
          <div className={PAYMENT_ORDER_SUMMARY_DIVIDER_CLASS} aria-hidden />
          <p className={PAYMENT_ORDER_SUMMARY_SESSION_LABEL_CLASS}>Session with Arun Kumar</p>
          <p className={PAYMENT_ORDER_SUMMARY_SESSION_TYPE_CLASS}>1:1 Career Strategy Session</p>
          <p className={PAYMENT_ORDER_SUMMARY_SESSION_DATETIME_CLASS}>30 April 2026, 2:00 PM · 60 min</p>
          <div className={PAYMENT_ORDER_SUMMARY_FEE_DIVIDER_CLASS} aria-hidden />
          <div className={PAYMENT_ORDER_SUMMARY_FEE_ROWS_CLASS}>
            {PAYMENT_ORDER_SUMMARY_FEE_ITEMS.map((row) => (
              <div key={row.label} className={PAYMENT_ORDER_SUMMARY_FEE_ROW_CLASS}>
                <span className="text-[14px] font-normal text-[#8E8E8E] [font-family:var(--font-outfit)]">{row.label}</span>
                <span className="text-[14px] font-normal text-[#DDDDDD] [font-family:var(--font-outfit)]">{row.value}</span>
              </div>
            ))}
          </div>
          <div className={PAYMENT_ORDER_SUMMARY_TOTAL_DIVIDER_CLASS} aria-hidden />
          <p className={PAYMENT_ORDER_SUMMARY_TOTAL_LABEL_CLASS}>Total</p>
          <p className={PAYMENT_ORDER_SUMMARY_TOTAL_AMOUNT_CLASS}>Rs.{totalAmount}</p>
          <p className={PAYMENT_ORDER_SUMMARY_ESCROW_CLASS}>🔒&nbsp;&nbsp;Escrow: funds held securely, released after session</p>
        </div>
      </div>

      <h2 className={PAYMENT_METHOD_TITLE_CLASS}>Payment Method</h2>
      <p className={PAYMENT_METHOD_SUBTITLE_CLASS}>Select the payment method</p>

      <div className={PAYMENT_METHOD_OPTIONS_PANEL_CLASS}>
        <div className={PAYMENT_METHOD_OPTIONS_LIST_CLASS}>
          <div
            className={
              paymentMethod === 'upi'
                ? PAYMENT_METHOD_OPTION_GRADIENT_BORDER_CLASS
                : PAYMENT_METHOD_OPTION_BOX_CLASS
            }
          >
            <button
              type="button"
              onClick={() => setPaymentMethod('upi')}
              className={PAYMENT_METHOD_UPI_OPTION_INNER_CLASS}
            >
              <PaymentOptionIndicator selected={paymentMethod === 'upi'} />
              <div className={PAYMENT_METHOD_UPI_OPTION_ROW_CLASS}>
                <span className={PAYMENT_METHOD_UPI_ID_PREFIX_CLASS}>UPI</span>
                <span className={PAYMENT_METHOD_UPI_APPS_CLASS}>(PhonePe, GPay, Paytm, BHIM)</span>
              </div>
            </button>
          </div>

          {paymentMethod === 'upi' ? (
            <div className={PAYMENT_METHOD_UPI_ID_BOX_CLASS}>
              <label className={PAYMENT_METHOD_UPI_ID_LABEL_CLASS}>UPI ID</label>
              <div className={PAYMENT_METHOD_UPI_ID_INPUT_WRAPPER_CLASS}>
                <input
                  type="text"
                  value={upiId}
                  onChange={(event) => setUpiId(event.target.value)}
                  className={PAYMENT_METHOD_UPI_ID_VALUE_CLASS}
                />
              </div>
            </div>
          ) : null}

          <div
            className={
              paymentMethod === 'card'
                ? PAYMENT_METHOD_OPTION_GRADIENT_BORDER_CLASS
                : PAYMENT_METHOD_OPTION_BOX_CLASS
            }
          >
            <button
              type="button"
              onClick={() => setPaymentMethod('card')}
              className={PAYMENT_METHOD_UPI_OPTION_INNER_CLASS}
            >
              <PaymentOptionIndicator selected={paymentMethod === 'card'} />
              <div className={PAYMENT_METHOD_UPI_OPTION_ROW_CLASS}>
                <span className="text-[16px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Credit/Debit Card
                </span>
              </div>
            </button>
          </div>

          <div
            className={
              paymentMethod === 'netbanking'
                ? PAYMENT_METHOD_OPTION_GRADIENT_BORDER_CLASS
                : PAYMENT_METHOD_OPTION_BOX_CLASS
            }
          >
            <button
              type="button"
              onClick={() => setPaymentMethod('netbanking')}
              className={PAYMENT_METHOD_UPI_OPTION_INNER_CLASS}
            >
              <PaymentOptionIndicator selected={paymentMethod === 'netbanking'} />
              <div className={PAYMENT_METHOD_UPI_OPTION_ROW_CLASS}>
                <span className="text-[16px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">Net Banking</span>
              </div>
            </button>
          </div>
        </div>

        <button type="button" className={PAYMENT_PAY_BUTTON_CLASS}>
          <span className={PAYMENT_PAY_BUTTON_TEXT_CLASS}>Pay Rs. {totalAmount} Securely</span>
        </button>
      </div>

      <section className={PAYMENT_METHOD_CARD_CLASS} aria-hidden />

      <h2 className={PAYMENT_TRUST_TITLE_CLASS}>Safe. Secure. Hassle Free.</h2>
      <h3 className={PAYMENT_TRUST_FULL_REFUND_TITLE_CLASS}>Full Refund</h3>
      <p className={PAYMENT_TRUST_FULL_REFUND_DESCRIPTION_CLASS}>
        Get a full refund on cancellation made 3 days before the session
      </p>
      <div className={PAYMENT_TRUST_FULL_REFUND_ICON_CLASS}>
        <FullRefundClockIcon />
      </div>
      <h3 className={PAYMENT_TRUST_CANCEL_ANYTIME_TITLE_CLASS}>Cancel Anytime</h3>
      <p className={PAYMENT_TRUST_CANCEL_ANYTIME_DESCRIPTION_CLASS}>
        You can cancel or change your plan at any time.
      </p>
      <div className={PAYMENT_TRUST_CANCEL_ANYTIME_ICON_CLASS}>
        <TrustCancelIcon />
      </div>
      <h3 className={PAYMENT_TRUST_SECURE_PAYMENTS_TITLE_CLASS}>Secure Payments</h3>
      <p className={PAYMENT_TRUST_SECURE_PAYMENTS_DESCRIPTION_CLASS}>
        Your payment information is encrypted and safe.
      </p>
      <div className={PAYMENT_TRUST_SECURE_PAYMENTS_ICON_CLASS}>
        <TrustLockIcon />
      </div>
      <h3 className={PAYMENT_TRUST_NO_HIDDEN_CHANGES_TITLE_CLASS}>No Hidden Changes</h3>
      <p className={PAYMENT_TRUST_NO_HIDDEN_CHANGES_DESCRIPTION_CLASS}>
        Transparent pricing. No surprises.
      </p>
      <div className={PAYMENT_TRUST_NO_HIDDEN_CHANGES_ICON_CLASS}>
        <TrustCheckIcon />
      </div>

      <section className={PAYMENT_TRUST_SECTION_CLASS} aria-hidden>
        <div className={PAYMENT_TRUST_SECTION_INNER_CLASS} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/career-journey-grid.png"
            alt=""
            className={PAYMENT_TRUST_SECTION_BG_IMAGE_CLASS}
            aria-hidden
          />
        </div>
      </section>
    </div>
  );
}
