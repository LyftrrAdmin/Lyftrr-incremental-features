'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,995px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const SUPPORT_PANEL_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border h-[519px] w-[1026px] overflow-hidden rounded-[40px] opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const SUPPORT_PANEL_GRADIENT_CLASS =
  'pointer-events-none absolute left-0 top-[1px] z-0 box-border h-[518px] w-[814px] rounded-bl-[40px] rounded-tl-[40px] opacity-100 [background:linear-gradient(270.67deg,rgba(12,16,23,0)_0.83%,rgba(12,16,23,0.7)_63.49%)]';

const SUPPORT_PANEL_TITLE_CLASS =
  'absolute left-[418px] top-[288px] z-[11] box-border flex h-[34px] w-[453px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const SUPPORT_PANEL_SUBTITLE_CLASS =
  'absolute left-[418px] top-[322px] z-[11] box-border flex h-[20px] w-[639px] items-center text-[16px] font-normal leading-[20px] tracking-[0px] text-[#8E8E8E] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_CONCERN_BUTTON_CLASS =
  'absolute left-[1173px] top-[280px] z-[11] box-border flex h-[37px] w-[200px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const RAISE_CONCERN_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[114px] items-center justify-center whitespace-nowrap text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const TICKET_LIST_CLASS =
  'absolute left-[418px] top-[372px] z-[11] box-border flex w-[963px] flex-col gap-[16px] opacity-100';

const TICKET_CARD_CLASS =
  'box-border flex h-[101px] w-[963px] items-center justify-between rounded-[10px] bg-[#12171E] px-[12px] py-[16px] opacity-100';

const TICKET_INFO_CLASS = 'box-border flex min-w-0 flex-1 flex-col gap-[6px] opacity-100';

const TICKET_TITLE_CLASS =
  'box-border flex h-5 w-[856.5800170898438px] items-center whitespace-nowrap text-[16px] font-medium leading-none tracking-[0] text-[#F5F7FA] opacity-100 [font-family:var(--font-outfit)]';

const TICKET_DESCRIPTION_CLASS =
  'box-border flex h-[18px] w-[856.5800170898438px] items-center overflow-hidden text-[14px] font-normal leading-none tracking-[0] text-[#89939E] opacity-100 [font-family:var(--font-outfit)]';

const TICKET_DATE_CLASS =
  'box-border flex h-[15px] w-[69px] items-center justify-end text-right text-[12px] font-medium leading-none tracking-[0px] text-[#717171] opacity-100 [font-family:var(--font-outfit)]';

const STATUS_RESOLVED_BADGE_CLASS =
  'relative top-[-20px] box-border inline-flex h-[23px] w-[82.41999816894531px] shrink-0 items-center justify-center gap-1 rounded-full bg-[#3CC02F1A] px-[12px] py-[4px] opacity-100';

const STATUS_IN_PROGRESS_BADGE_CLASS =
  'relative top-[-20px] box-border inline-flex h-[23px] w-[94px] shrink-0 items-center justify-center rounded-full bg-[#CAC0001A] px-[12px] py-[4px] opacity-100';

const STATUS_RESOLVED_LABEL_CLASS =
  'box-border flex h-5 w-[56px] items-center justify-center text-center text-[14px] font-medium leading-[140%] tracking-[0] text-[#06CA58] opacity-100 [font-family:var(--font-outfit)]';

const STATUS_IN_PROGRESS_LABEL_CLASS =
  'box-border flex h-5 w-[70px] items-center justify-center text-center text-[14px] font-medium leading-[140%] tracking-[0] text-[#CAC000] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-50 box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const RAISE_PANEL_CLASS =
  'absolute left-[415px] top-[188px] z-[1] box-border h-[543px] w-[611px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const RAISE_TITLE_CLASS =
  'absolute left-[451px] top-[228px] z-[2] box-border flex h-5 w-[155px] items-center text-[24px] font-semibold leading-[20px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_FIELDS_CLASS = 'box-border flex w-full flex-col gap-[20px] opacity-100';

const RAISE_FIELD_CLASS = 'box-border flex w-full flex-col gap-[8px] opacity-100';

const RAISE_FIELD_LABEL_CLASS =
  'relative top-[-0.5px] box-border flex h-[13px] w-[130px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_TITLE_FIELD_LABEL_CLASS =
  'relative top-[-0.5px] box-border flex h-[13px] w-[27px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_DESCRIPTION_FIELD_LABEL_CLASS =
  'relative top-[-0.5px] box-border flex h-[13px] w-[69px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_INPUT_CLASS =
  'box-border h-[50px] w-[539px] rounded-[12px] border-0 bg-[#354749] px-[16px] text-[16px] font-normal leading-[20px] tracking-[0px] text-[#D6D6D6] outline-none placeholder:text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_TEXTAREA_CLASS =
  'box-border h-[94px] w-[539px] resize-none rounded-[12px] border-0 bg-[#354749] px-[16px] py-[14px] text-[16px] font-normal leading-[20px] tracking-[0px] text-[#D6D6D6] outline-none placeholder:text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_ATTACHMENT_SHELL_CLASS =
  'box-border flex h-[50px] w-[539px] cursor-pointer items-center justify-between rounded-[12px] border-0 bg-[#354749] px-[16px] py-[18px] opacity-100 transition-opacity hover:opacity-90';

const RAISE_ATTACHMENT_LABEL_CLASS =
  'box-border flex min-w-0 flex-1 items-center overflow-hidden text-[16px] font-normal leading-[20px] tracking-[0px] text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_ATTACHMENT_VALUE_CLASS =
  'box-border flex min-w-0 flex-1 items-center overflow-hidden text-[16px] font-normal leading-[20px] tracking-[0px] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const RAISE_CANCEL_BUTTON_CLASS =
  'absolute left-[451px] top-[613px] z-[2] box-border inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] border border-solid border-transparent py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#35393F,#35393F)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const RAISE_CANCEL_LABEL_CLASS =
  'box-border flex items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const RAISE_SUBMIT_BUTTON_CLASS =
  'absolute left-[731.81px] top-[613px] z-[2] box-border inline-flex h-[44px] w-[258.19171142578125px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const RAISE_SUBMIT_LABEL_CLASS =
  'box-border flex items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const CONCERN_RAISED_OVERLAY_CLASS =
  'absolute inset-0 top-0 z-[60] box-border min-h-full w-full bg-[#00000080] backdrop-blur-[4px] [-webkit-backdrop-filter:blur(4px)]';

const CONCERN_RAISED_PANEL_CLASS =
  'absolute left-[501px] top-[324px] z-[1] box-border h-[271px] w-[438px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CONCERN_RAISED_CONTENT_CLASS =
  'absolute left-[534px] top-[468px] z-[2] box-border flex w-[362px] flex-col items-center gap-[12px] opacity-100';

const CONCERN_RAISED_TITLE_CLASS =
  'box-border flex h-[24px] w-[301px] items-center justify-center text-center text-[18px] font-semibold leading-[24px] tracking-[0px] text-[#DDDDDD] opacity-100 [font-family:var(--font-outfit)]';

const CONCERN_RAISED_SUBTITLE_CLASS =
  'box-border flex h-[48px] w-[362px] items-center justify-center text-center text-[14px] font-light leading-[24px] tracking-[0px] text-[#8A8A8A] opacity-100 [font-family:var(--font-outfit)]';

type TicketStatus = 'Resolved' | 'In Progress';

type SupportTicket = {
  id: string;
  title: string;
  description: string;
  date: string;
  status: TicketStatus;
};

const SUPPORT_TICKETS: SupportTicket[] = [
  {
    id: '1',
    title: 'Issue with Login',
    description: 'I am unable to login to my account',
    date: 'Mar 12, 2026',
    status: 'Resolved',
  },
  {
    id: '2',
    title: 'Refund not received',
    description: "My refund was supposed to be credited 2 days ago but I still haven't received it",
    date: 'Mar 12, 2026',
    status: 'In Progress',
  },
  {
    id: '3',
    title: 'Unable to book session',
    description: 'My payment to book session keeps failing again and again',
    date: 'Mar 12, 2026',
    status: 'Resolved',
  },
];

function RaiseConcernModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [attachmentName, setAttachmentName] = useState('');

  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
    setTitle('');
    setDescription('');
    setAttachmentName('');
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={RAISE_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="raise-concern-modal-title"
      onClick={onClose}
    >
      <div className={RAISE_PANEL_CLASS} onClick={(event) => event.stopPropagation()} aria-hidden />
      <h2
        id="raise-concern-modal-title"
        className={RAISE_TITLE_CLASS}
        onClick={(event) => event.stopPropagation()}
      >
        Raise Concern
      </h2>

      <div
        className="absolute left-[451px] top-[280px] z-[2] box-border flex w-[539px] flex-col gap-[28px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={RAISE_FIELDS_CLASS}>
          <label className={RAISE_FIELD_CLASS}>
            <span className={RAISE_TITLE_FIELD_LABEL_CLASS}>Title</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Enter Title"
              className={RAISE_INPUT_CLASS}
            />
          </label>

          <label className={RAISE_FIELD_CLASS}>
            <span className={RAISE_DESCRIPTION_FIELD_LABEL_CLASS}>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Enter detailed information or description"
              className={RAISE_TEXTAREA_CLASS}
            />
          </label>

          <div className={RAISE_FIELD_CLASS}>
            <span className={RAISE_FIELD_LABEL_CLASS}>Attachment (optional)</span>
            <button
              type="button"
              className={RAISE_ATTACHMENT_SHELL_CLASS}
              onClick={() => fileInputRef.current?.click()}
            >
              <span className={attachmentName ? RAISE_ATTACHMENT_VALUE_CLASS : RAISE_ATTACHMENT_LABEL_CLASS}>
                {attachmentName || 'Select'}
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/raise-concern-link-icon.png"
                alt=""
                className="box-border h-5 w-5 shrink-0 object-contain opacity-100"
                aria-hidden
              />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                setAttachmentName(file?.name ?? '');
              }}
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        className={RAISE_CANCEL_BUTTON_CLASS}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <span className={RAISE_CANCEL_LABEL_CLASS}>Cancel</span>
      </button>
      <button
        type="button"
        className={RAISE_SUBMIT_BUTTON_CLASS}
        onClick={(event) => {
          event.stopPropagation();
          onSubmit();
        }}
      >
        <span className={RAISE_SUBMIT_LABEL_CLASS}>Submit</span>
      </button>
    </div>
  );
}

function ConcernRaisedModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={CONCERN_RAISED_OVERLAY_CLASS}
      role="dialog"
      aria-modal="true"
      aria-labelledby="concern-raised-modal-title"
      onClick={onClose}
    >
      <div className={CONCERN_RAISED_PANEL_CLASS} onClick={(event) => event.stopPropagation()} aria-hidden />
      <div className={CONCERN_RAISED_CONTENT_CLASS} onClick={(event) => event.stopPropagation()}>
        <h2 id="concern-raised-modal-title" className={CONCERN_RAISED_TITLE_CLASS}>
          Concern Raised
        </h2>
        <p className={CONCERN_RAISED_SUBTITLE_CLASS}>
          Your concern has been raised. You will be receiving an update on the same on your email in the
          next 48 hours
        </p>
      </div>
    </div>
  );
}

export default function SettingsSupportPage() {
  const [raiseConcernOpen, setRaiseConcernOpen] = useState(false);
  const [concernRaisedOpen, setConcernRaisedOpen] = useState(false);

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

      <section className={SUPPORT_PANEL_CLASS} aria-label="Support">
        <div className={SUPPORT_PANEL_GRADIENT_CLASS} aria-hidden />
      </section>
      <h2 className={SUPPORT_PANEL_TITLE_CLASS}>Support</h2>
      <p className={SUPPORT_PANEL_SUBTITLE_CLASS}>Need a hand? Share your concern or ask us a question.</p>

      <button
        type="button"
        className={RAISE_CONCERN_BUTTON_CLASS}
        onClick={() => setRaiseConcernOpen(true)}
      >
        <span className={RAISE_CONCERN_BUTTON_LABEL_CLASS}>+ Raise Concern</span>
      </button>

      <ul className={TICKET_LIST_CLASS}>
        {SUPPORT_TICKETS.map((ticket) => (
          <li key={ticket.id} className={TICKET_CARD_CLASS}>
            <div className={TICKET_INFO_CLASS}>
              <p className={TICKET_TITLE_CLASS}>{ticket.title}</p>
              <p className={TICKET_DESCRIPTION_CLASS}>{ticket.description}</p>
              <p className={TICKET_DATE_CLASS}>{ticket.date}</p>
            </div>
            <span
              className={
                ticket.status === 'Resolved'
                  ? STATUS_RESOLVED_BADGE_CLASS
                  : STATUS_IN_PROGRESS_BADGE_CLASS
              }
            >
              <span
                className={
                  ticket.status === 'Resolved'
                    ? STATUS_RESOLVED_LABEL_CLASS
                    : STATUS_IN_PROGRESS_LABEL_CLASS
                }
              >
                {ticket.status}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <RaiseConcernModal
        open={raiseConcernOpen}
        onClose={() => setRaiseConcernOpen(false)}
        onSubmit={() => {
          setRaiseConcernOpen(false);
          setConcernRaisedOpen(true);
        }}
      />
      <ConcernRaisedModal open={concernRaisedOpen} onClose={() => setConcernRaisedOpen(false)} />
    </div>
  );
}
