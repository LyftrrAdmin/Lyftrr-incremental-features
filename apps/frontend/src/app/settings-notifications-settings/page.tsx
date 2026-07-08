'use client';

import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,1018px)] w-full overflow-x-hidden bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-[600] leading-[60px] tracking-[0] text-[#FFFFFF] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-[400] leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-[400] leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const NOTIFICATIONS_PANEL_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border h-[773px] w-[1026px] overflow-hidden rounded-[40px] opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const NOTIFICATIONS_PANEL_TITLE_CLASS =
  'box-border flex h-[28px] w-[181.06px] items-center text-[20px] font-[600] leading-[28px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const NOTIFICATIONS_TOGGLES_SHELL_CLASS =
  'box-border flex h-[158px] w-[956px] flex-col justify-between rounded-[10px] bg-[#0C1420] px-[12px] py-[20px] opacity-100';

const NOTIFICATION_ITEM_TITLE_CLASS =
  'box-border flex h-[18px] w-full max-w-full items-center text-[14px] font-[600] leading-[100%] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const NOTIFICATION_ITEM_BODY_CLASS =
  'box-border min-h-[19px] w-full max-w-full text-[14px] font-[300] leading-[19px] tracking-[0] text-[#7A748D] opacity-100 [font-family:var(--font-outfit)]';

const NOTIFICATION_ITEM_LINK_CLASS =
  'inline cursor-pointer border-0 bg-transparent p-0 font-[300] text-[#16F3A2] underline underline-offset-2 transition-opacity hover:opacity-80 [font-family:var(--font-outfit)]';

const NOTIFICATION_ITEM_TIME_CLASS =
  'box-border flex h-[15px] shrink-0 items-center text-[12px] font-[500] leading-[100%] tracking-[0] text-[#535354] opacity-100 [font-family:var(--font-outfit)]';

const NOTIFICATION_LIST_CLASS =
  'absolute left-[420px] top-[534px] z-10 box-border flex h-[443px] w-[919px] flex-col gap-[12px] overflow-hidden opacity-100';

const NOTIFICATION_ITEM_CLASS =
  'relative box-border min-h-[60px] w-[919px] shrink-0 opacity-100';

const NOTIFICATION_ITEM_AFTER_DIVIDER_CLASS =
  'relative box-border min-h-[60px] w-[919px] shrink-0 opacity-100';

const NOTIFICATION_ITEM_DIVIDER_CLASS =
  'box-border h-0 w-[919px] shrink-0 border-t border-solid border-[#323232] opacity-100';

const NOTIFICATION_ITEM_TIME_ROW_CLASS =
  'box-border -mt-1 flex w-full items-center justify-between opacity-100';

const NOTIFICATION_ITEM_CONTENT_CLASS =
  'box-border flex min-w-0 flex-col gap-[4px] opacity-100';

const NOTIFICATION_UNREAD_DOT_CLASS =
  'box-border block h-[8px] w-[8px] shrink-0 rounded-full bg-[#16F3A2] opacity-100';

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  time: string;
  unread?: boolean;
  link?: { label: string; href?: string; action?: 'session-cancelled' };
};

const MOCK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: '1',
    title: 'Booking Confirmed',
    body: 'Your session with Arun Kumar has been confirmed for July 20, 2:00 pm.',
    time: '15m ago',
    unread: true,
  },
  {
    id: '2',
    title: 'Reminder: Booking Upcoming',
    body: 'Your booking is scheduled for today, in next 2 hours',
    time: '1d ago',
  },
  {
    id: '3',
    title: 'Refund Initiation',
    body: 'Your refund of ₹1,799 has been initiated and will be reflected on your account within 3 business days',
    time: '2d ago',
  },
  {
    id: '4',
    title: 'Booking Cancelled!',
    body: 'Your session with Swati Sharma has been cancelled.',
    time: '2d ago',
    link: { label: 'Click here to view details', action: 'session-cancelled' },
  },
  {
    id: '5',
    title: 'Session Rescheduled!',
    body: 'Your session has been rescheduled for July 30, 3:00 pm.',
    time: '2d ago',
  },
];

const TOGGLE_TEXT_GROUP_CLASS =
  'box-border flex h-[40px] w-[868px] max-w-full flex-col justify-center gap-[6px] opacity-100';

const TOGGLE_LABEL_CLASS =
  'box-border flex h-[17px] w-full items-center text-[14px] font-[500] leading-[100%] tracking-[0] text-white opacity-100 [font-family:var(--font-urbanist)]';

const TOGGLE_DESCRIPTION_CLASS =
  'box-border flex h-[17px] w-full items-center text-[14px] font-[500] leading-[100%] tracking-[0] text-[#948DA7] opacity-100 [font-family:var(--font-urbanist)]';

const TOGGLE_SWITCH_TRACK_CLASS =
  'relative box-border h-[24px] w-[48px] shrink-0 rounded-full opacity-100 transition-colors';

const TOGGLE_SWITCH_KNOB_CLASS =
  'absolute top-[2px] box-border h-5 w-5 rounded-full bg-white shadow transition-transform';

function ToggleSwitch({
  enabled,
  onChange,
  label,
  description,
}: {
  enabled: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <div className="box-border flex w-full items-center justify-between opacity-100">
      <div className={TOGGLE_TEXT_GROUP_CLASS}>
        <p className={TOGGLE_LABEL_CLASS}>{label}</p>
        <p className={TOGGLE_DESCRIPTION_CLASS}>{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={label}
        onClick={() => onChange(!enabled)}
        className={[
          TOGGLE_SWITCH_TRACK_CLASS,
          enabled ? 'bg-[#00C896]' : 'bg-dash-track-bg',
        ].join(' ')}
      >
        <span
          className={[
            TOGGLE_SWITCH_KNOB_CLASS,
            enabled ? 'left-[26px]' : 'left-[2px]',
          ].join(' ')}
        />
      </button>
    </div>
  );
}

const NOTIFICATION_DELETE_BUTTON_CLASS =
  'shrink-0 translate-x-2 text-white/70 transition-colors hover:text-accent-red';

const NOTIFICATION_DELETE_ICON_CLASS =
  'box-border h-[22px] w-[22px] shrink-0 opacity-100';

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={NOTIFICATION_DELETE_ICON_CLASS}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}

const SESSION_CANCELLED_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-50 box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const SESSION_CANCELLED_PANEL_CLASS =
  'absolute left-[415px] top-[254px] z-[1] box-border h-[587px] w-[611px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_CANCELLED_TITLE_CLASS =
  'absolute left-[451px] top-[290.04px] z-[2] box-border flex h-[37.14px] w-[252px] items-center text-[24px] font-semibold leading-[20px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_SUBTITLE_CLASS =
  'absolute left-[451px] top-[322.81px] z-[2] box-border flex h-[37.14px] w-[516px] items-center text-[14px] font-normal leading-[20px] tracking-[0] text-[#8C8C8C] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_CONTENT_CLASS =
  'absolute left-[451px] top-[384px] z-[2] box-border flex h-[321px] w-[539px] flex-col gap-[30px] opacity-100';

const SESSION_CANCELLED_EXPLORE_BUTTON_CLASS =
  'absolute left-[451px] top-[738px] z-[2] box-border flex h-[48px] w-[539px] items-center justify-center rounded-[10px] bg-[#064655] opacity-100 transition-opacity hover:opacity-90';

const SESSION_CANCELLED_EXPLORE_LABEL_CLASS =
  'box-border flex h-[24px] w-[140px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_ACTION_CARD_CLASS =
  'box-border flex h-[170px] w-[257.5px] shrink-0 flex-col gap-[10px] rounded-[10px] bg-[#1D232B] pt-[18px] pr-[16px] pb-[18px] pl-[16px] opacity-100';

const SESSION_CANCELLED_ACTION_CARD_HIGHLIGHT_CLASS =
  'box-border flex h-[170px] w-[257.5px] shrink-0 flex-col gap-[10px] rounded-[10px] border border-solid border-[1px] border-transparent pt-[18px] pr-[16px] pb-[18px] pl-[16px] opacity-100 shadow-[0px_0px_15px_0px_#CECECE40] [background:linear-gradient(#1D232B,#1D232B)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const SESSION_CANCELLED_REFUND_HEADER_CLASS =
  'box-border flex h-[40px] w-[145px] items-center gap-[10px] opacity-100';

const SESSION_CANCELLED_REFUND_DESCRIPTION_CLASS =
  'box-border h-[30px] w-[225.5px] text-[12px] font-normal leading-[15px] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_REFUND_BUTTON_CLASS =
  'box-border inline-flex h-[44px] w-[225.5px] items-center justify-center gap-[8px] rounded-[10px] border-[0.5px] border-solid border-transparent pt-[12px] pr-[19.68px] pb-[12px] pl-[19.69px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const SESSION_CANCELLED_REFUND_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[111px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_SLOTS_HEADER_CLASS =
  'box-border flex h-[40px] w-[213px] items-center gap-[10px] opacity-100';

const SESSION_CANCELLED_SLOTS_TITLE_CLASS =
  'box-border flex h-[18px] w-[163px] items-center text-[14px] font-normal leading-[100%] tracking-[0] text-[#E5E5E5] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_SLOTS_DESCRIPTION_CLASS =
  'box-border h-[30px] w-[225.5px] text-[12px] font-normal leading-[15px] tracking-[0] text-[#888888] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_SESSION_TITLE_CLASS =
  'absolute left-[22.98px] top-[18px] box-border flex h-[25px] w-[280.99px] items-center text-[20px] font-medium leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SESSION_CANCELLED_SESSION_TAG_CLASS =
  'absolute left-[22.98px] top-[53px] box-border flex h-[25px] w-[109.68px] items-center justify-center rounded-[6px] bg-[#1B3843] font-outfit text-[12px] font-normal leading-[20px] text-[#2BCCC9] opacity-100';

const SESSION_CANCELLED_SESSION_TIME_CLASS =
  'absolute left-[22.98px] top-[89px] box-border flex h-[21px] w-[81.48px] items-center gap-1.5 opacity-100';

const SESSION_CANCELLED_SESSION_VIDEO_CLASS =
  'absolute left-[118.04px] top-[89px] box-border flex h-[21px] w-[154.6px] items-center gap-1.5 opacity-100';

const SESSION_CANCELLED_SESSION_PRICE_CLASS =
  'absolute left-[436.63px] top-[85px] box-border flex h-[21px] w-[79.39px] items-center text-[20px] font-normal leading-[20px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

function SessionCancelledModal({
  open,
  onClose,
  onInitiateRefund,
}: {
  open: boolean;
  onClose: () => void;
  onInitiateRefund: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={SESSION_CANCELLED_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-cancelled-modal-title"
      onClick={onClose}
    >
      <h2 id="session-cancelled-modal-title" className={SESSION_CANCELLED_TITLE_CLASS}>
        Session Cancelled
      </h2>
      <p className={SESSION_CANCELLED_SUBTITLE_CLASS}>This session has been called by the lifter</p>
      <div className={SESSION_CANCELLED_PANEL_CLASS} onClick={(event) => event.stopPropagation()} aria-hidden />
      <div className={SESSION_CANCELLED_CONTENT_CLASS} onClick={(event) => event.stopPropagation()}>
        <div className="relative h-[127px] w-[539px] shrink-0 overflow-hidden rounded-[20px] bg-[#181D25] opacity-100">
          <h3 className={SESSION_CANCELLED_SESSION_TITLE_CLASS}>SQLs for PMs Bootcamp</h3>
          <div className="absolute right-[22px] top-[18px] flex h-[28px] items-center gap-1 rounded-[6px] bg-[#1D232B] px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
            <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-[16px] font-normal leading-[20px] text-transparent [font-family:var(--font-outfit)]">
              4.8
            </span>
          </div>
          <span className={SESSION_CANCELLED_SESSION_TAG_CLASS}>Skill Building</span>
          <div className={SESSION_CANCELLED_SESSION_TIME_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] shrink-0 object-contain" aria-hidden />
            <span className="font-outfit text-[14px] font-normal leading-[20px] text-[#8C8C8C]">60 mins</span>
          </div>
          <div className={SESSION_CANCELLED_SESSION_VIDEO_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 shrink-0 object-contain" aria-hidden />
            <span className="font-outfit text-[14px] font-normal leading-[20px] text-[#8C8C8C]">Video Meet</span>
          </div>
          <p className={SESSION_CANCELLED_SESSION_PRICE_CLASS}>Rs. 1500</p>
        </div>

        <div className="flex h-[170px] w-[539px] gap-[24px] opacity-100">
          <div className={SESSION_CANCELLED_ACTION_CARD_CLASS}>
            <div className={SESSION_CANCELLED_REFUND_HEADER_CLASS}>
              <div className="relative h-10 w-10 shrink-0 rounded-full bg-[#1D3237]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/card-refund-icon.png"
                  alt=""
                  className="absolute left-[11px] top-[11px] h-[18px] w-[18px] object-contain opacity-100"
                  aria-hidden
                />
              </div>
              <p className="font-outfit text-[14px] font-normal leading-[100%] text-[#E5E5E5]">Receive Refund</p>
            </div>
            <p className={SESSION_CANCELLED_REFUND_DESCRIPTION_CLASS}>
              Get the complete amount refunded for this cancelled session
            </p>
            <button type="button" onClick={onInitiateRefund} className={SESSION_CANCELLED_REFUND_BUTTON_CLASS}>
              <span className={SESSION_CANCELLED_REFUND_BUTTON_LABEL_CLASS}>Refund Amount</span>
            </button>
          </div>

          <div className={SESSION_CANCELLED_ACTION_CARD_HIGHLIGHT_CLASS}>
            <div className={SESSION_CANCELLED_SLOTS_HEADER_CLASS}>
              <div className="relative h-10 w-10 shrink-0 rounded-full bg-[#1D3237]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/calendar-invite-icon.png"
                  alt=""
                  className="absolute left-[11px] top-[11px] h-[18px] w-[18px] object-contain opacity-100"
                  aria-hidden
                />
              </div>
              <p className={SESSION_CANCELLED_SLOTS_TITLE_CLASS}>View Other Available Slots</p>
            </div>
            <p className={SESSION_CANCELLED_SLOTS_DESCRIPTION_CLASS}>
              Pick New date &amp; time as per availability with the same lifter
            </p>
            <Link
              href="/sessions-upcoming?overlay=reschedule"
              onClick={onClose}
              className="inline-flex h-[44px] w-full items-center justify-center rounded-[10px] bg-[#064655] py-3 opacity-100 transition-opacity hover:opacity-90"
            >
              <span className="font-outfit text-[16px] font-normal leading-[24px] text-white">View Slots</span>
            </Link>
          </div>
        </div>
      </div>
      <Link
        href="/connect-lifter"
        onClick={onClose}
        className={SESSION_CANCELLED_EXPLORE_BUTTON_CLASS}
      >
        <span className={SESSION_CANCELLED_EXPLORE_LABEL_CLASS}>Explore other lifters</span>
      </Link>
    </div>
  );
}

const INITIATE_REFUND_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-[60] box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const INITIATE_REFUND_PANEL_CLASS =
  'absolute left-[501px] top-[430px] z-[1] box-border flex h-[235px] w-[438px] flex-col items-center rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] px-8 pb-8 pt-9 opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const INITIATE_REFUND_HEADER_CLASS =
  'box-border flex h-[82px] w-[359px] flex-col items-center gap-[20px] opacity-100';

const INITIATE_REFUND_TITLE_CLASS =
  'box-border flex h-[24px] w-[285px] items-center justify-center text-center text-[18px] font-medium leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const INITIATE_REFUND_SUBTITLE_CLASS =
  'box-border flex h-[48px] w-[245px] items-center justify-center text-center text-[16px] font-light leading-[24px] tracking-[0] text-[#BBBABD] opacity-100 [font-family:var(--font-outfit)]';

const INITIATE_REFUND_CANCEL_BUTTON_CLASS =
  'absolute left-[534px] top-[579px] z-[2] box-border inline-flex h-[44px] w-[169px] items-center justify-center gap-[8px] rounded-[10px] border-[0.5px] border-solid border-transparent pt-[12px] pr-[19.68px] pb-[12px] pl-[19.69px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const INITIATE_REFUND_CANCEL_LABEL_CLASS =
  'box-border flex h-[24px] w-[49px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const INITIATE_REFUND_CONFIRM_BUTTON_CLASS =
  'absolute left-[720px] top-[579px] z-[2] box-border inline-flex h-[44px] w-[194px] items-center justify-center gap-[8px] rounded-[10px] bg-[#064655] pt-[12px] pr-[19.68px] pb-[12px] pl-[19.69px] opacity-100 transition-opacity hover:opacity-90';

const INITIATE_REFUND_CONFIRM_LABEL_CLASS =
  'box-border flex h-[24px] w-[131px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const INITIATE_REFUND_CLOSE_BUTTON_CLASS =
  'absolute right-5 top-5 box-border flex h-[22px] w-[22px] items-center justify-center text-[#8C8C8C] opacity-100 transition-colors hover:text-white';

function InitiateRefundModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className={INITIATE_REFUND_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="initiate-refund-modal-title"
      onClick={onClose}
    >
      <div className={INITIATE_REFUND_PANEL_CLASS} onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className={INITIATE_REFUND_CLOSE_BUTTON_CLASS}>
          <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <div className={INITIATE_REFUND_HEADER_CLASS}>
          <h2 id="initiate-refund-modal-title" className={INITIATE_REFUND_TITLE_CLASS}>
            Initiate Refund
          </h2>
          <p className={INITIATE_REFUND_SUBTITLE_CLASS}>Your refund will be initiated within 24 hours</p>
        </div>
      </div>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        className={INITIATE_REFUND_CANCEL_BUTTON_CLASS}
      >
        <span className={INITIATE_REFUND_CANCEL_LABEL_CLASS}>Cancel</span>
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onConfirm();
        }}
        className={INITIATE_REFUND_CONFIRM_BUTTON_CLASS}
      >
        <span className={INITIATE_REFUND_CONFIRM_LABEL_CLASS}>Yes, initiate refund</span>
      </button>
    </div>
  );
}

const REFUND_INITIATED_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-[60] box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const REFUND_INITIATED_PANEL_CLASS =
  'absolute left-[501px] top-[430px] z-[1] box-border h-[271px] w-[438px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const REFUND_INITIATED_CONTENT_CLASS =
  'absolute left-[534px] top-[580px] z-[2] box-border flex h-[208px] w-[362px] flex-col items-center gap-[8px] opacity-100';

const REFUND_INITIATED_TITLE_CLASS =
  'box-border flex h-[24px] w-[301px] items-center justify-center text-center text-[18px] font-semibold leading-[24px] tracking-[0] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const REFUND_INITIATED_SUBTITLE_CLASS =
  'box-border flex h-[48px] w-[362px] items-center justify-center text-center text-[14px] font-light leading-[24px] tracking-[0] text-[#8A8A8A] opacity-100 [font-family:var(--font-outfit)]';

function RefundInitiatedModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className={REFUND_INITIATED_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="refund-initiated-modal-title"
      onClick={onClose}
    >
      <div className={REFUND_INITIATED_PANEL_CLASS} onClick={(event) => event.stopPropagation()} aria-hidden />
      <div className={REFUND_INITIATED_CONTENT_CLASS} onClick={(event) => event.stopPropagation()}>
        <h2 id="refund-initiated-modal-title" className={REFUND_INITIATED_TITLE_CLASS}>
          Refund Initiated!
        </h2>
        <p className={REFUND_INITIATED_SUBTITLE_CLASS}>
          Your refund has been initiated and will be credited to your source account within 7 business days
        </p>
      </div>
    </div>
  );
}

export default function SettingsNotificationsSettingsPage() {
  const [pushEnabled, setPushEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [notifications, setNotifications] = useState(MOCK_NOTIFICATIONS);
  const [sessionCancelledOpen, setSessionCancelledOpen] = useState(false);
  const [initiateRefundOpen, setInitiateRefundOpen] = useState(false);
  const [refundInitiatedOpen, setRefundInitiatedOpen] = useState(false);

  function removeNotification(id: string) {
    setNotifications((items) => items.filter((item) => item.id !== id));
  }

  return (
    <div className={PAGE_CLASS}>
      <DashboardTopBar />

      <h1 className={PAGE_HEADER_TITLE_CLASS}>My Account</h1>

      <header className={PAGE_HEADER_CLASS}>
        <p className={PAGE_HEADER_BREADCRUMB_CLASS}>
          <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
            Home
          </Link>
          <span>&gt;&gt;</span>
          <span>Settings</span>
        </p>
      </header>

      <p className={PAGE_HEADER_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career.
      </p>

      <AccountSettingsSidebar />

      <section className={NOTIFICATIONS_PANEL_CLASS}>
            <h2 className={`${NOTIFICATIONS_PANEL_TITLE_CLASS} absolute left-[35px] top-[32px]`}>Notifications</h2>

            <div className={`${NOTIFICATIONS_TOGGLES_SHELL_CLASS} absolute left-[35px] top-[92px]`}>
              <ToggleSwitch
                label="Push Notifications"
                description="Receive app notifications"
                enabled={pushEnabled}
                onChange={setPushEnabled}
              />
              <ToggleSwitch
                label="Email Notifications"
                description="Receive email notifications"
                enabled={emailEnabled}
                onChange={setEmailEnabled}
              />
            </div>
      </section>

      <ul className={NOTIFICATION_LIST_CLASS}>
              {notifications.map((item, index) => (
                <Fragment key={item.id}>
                <li className={index > 0 ? NOTIFICATION_ITEM_AFTER_DIVIDER_CLASS : NOTIFICATION_ITEM_CLASS}>
                  {item.unread && (
                    <span className={`${NOTIFICATION_UNREAD_DOT_CLASS} absolute right-0 top-0`} aria-label="Unread" />
                  )}

                  <div className={`${NOTIFICATION_ITEM_CONTENT_CLASS} pr-2`}>
                    <p className={NOTIFICATION_ITEM_TITLE_CLASS}>{item.title}</p>
                    <p className={NOTIFICATION_ITEM_BODY_CLASS}>
                      {item.body}
                      {item.link && (
                        <>
                          {' '}
                          {item.link.action === 'session-cancelled' ? (
                            <button
                              type="button"
                              onClick={() => setSessionCancelledOpen(true)}
                              className={NOTIFICATION_ITEM_LINK_CLASS}
                            >
                              {item.link.label}
                            </button>
                          ) : (
                            <Link href={item.link.href ?? '#'} className={NOTIFICATION_ITEM_LINK_CLASS}>
                              {item.link.label}
                            </Link>
                          )}
                        </>
                      )}
                    </p>
                    <div className={NOTIFICATION_ITEM_TIME_ROW_CLASS}>
                      <span className={NOTIFICATION_ITEM_TIME_CLASS}>{item.time}</span>
                      <button
                        type="button"
                        onClick={() => removeNotification(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className={NOTIFICATION_DELETE_BUTTON_CLASS}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>
                </li>
                <li aria-hidden className="list-none">
                  <div className={NOTIFICATION_ITEM_DIVIDER_CLASS} />
                </li>
                </Fragment>
              ))}
      </ul>

      <SessionCancelledModal
        open={sessionCancelledOpen}
        onClose={() => setSessionCancelledOpen(false)}
        onInitiateRefund={() => {
          setSessionCancelledOpen(false);
          setInitiateRefundOpen(true);
        }}
      />
      <InitiateRefundModal
        open={initiateRefundOpen}
        onClose={() => setInitiateRefundOpen(false)}
        onConfirm={() => {
          setInitiateRefundOpen(false);
          setRefundInitiatedOpen(true);
        }}
      />
      <RefundInitiatedModal open={refundInitiatedOpen} onClose={() => setRefundInitiatedOpen(false)} />
    </div>
  );
}
