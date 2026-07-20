'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const RAISE_INPUT_CLASS =
  'h-[50px] w-full rounded-[12px] border-0 bg-auth-input px-4 font-outfit text-[16px] text-dash-label-text outline-none placeholder:text-auth-placeholder';

const RAISE_FIELD_LABEL_CLASS = 'mb-2 block font-outfit text-[13px] font-semibold text-dash-label-text';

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

function StatusBadge({ status }: { status: TicketStatus }) {
  const isResolved = status === 'Resolved';
  return (
    <span
      className="inline-flex h-[23px] shrink-0 items-center justify-center rounded-full px-3 font-outfit text-sm font-medium"
      style={{
        backgroundColor: isResolved ? 'rgba(6,202,88,0.1)' : 'rgba(202,192,0,0.1)',
        color: isResolved ? 'var(--color-dash-status-resolved)' : 'var(--color-dash-status-in-progress)',
      }}
    >
      {status}
    </span>
  );
}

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
  const [prevOpen, setPrevOpen] = useState(open);

  // Reset the form when `open` flips to true — done during render (not an effect)
  // so it doesn't trigger a cascading setState-in-effect render.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTitle('');
      setDescription('');
      setAttachmentName('');
    }
  }

  useEffect(() => {
    if (open) window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raise-concern-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-[611px] overflow-y-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-9"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="raise-concern-modal-title" className="font-outfit text-2xl font-semibold text-auth-text">
          Raise Concern
        </h2>

        <div className="mt-7 flex flex-col gap-5">
          <label className="block">
            <span className={RAISE_FIELD_LABEL_CLASS}>Title</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Enter Title"
              className={RAISE_INPUT_CLASS}
            />
          </label>

          <label className="block">
            <span className={RAISE_FIELD_LABEL_CLASS}>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Enter detailed information or description"
              className={`${RAISE_INPUT_CLASS} h-[94px] resize-none py-3.5`}
            />
          </label>

          <div>
            <span className={RAISE_FIELD_LABEL_CLASS}>Attachment (optional)</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-[50px] w-full items-center justify-between rounded-[12px] border-0 bg-auth-input px-4 transition-opacity hover:opacity-90"
            >
              <span
                className={`min-w-0 flex-1 truncate text-left font-outfit text-[16px] ${
                  attachmentName ? 'text-dash-label-text' : 'text-auth-placeholder'
                }`}
              >
                {attachmentName || 'Select'}
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/raise-concern-link-icon.png"
                alt=""
                className="h-5 w-5 shrink-0 object-contain"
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

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            className="dash-cancel-btn-gradient-border flex h-[44px] flex-1 items-center justify-center rounded-[10px] font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSubmit();
            }}
            className="flex h-[44px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
          >
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}

function ConcernRaisedModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="concern-raised-modal-title"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-[438px] flex-col items-center gap-3 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-8 text-center shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="concern-raised-modal-title" className="font-outfit text-lg font-semibold text-auth-text">
          Concern Raised
        </h2>
        <p className="font-outfit text-sm font-light text-dash-filter-label">
          Your concern has been raised. You will be receiving an update on the same on your email in the next 48
          hours
        </p>
      </div>
    </div>
  );
}

export default function SettingsSupportPage() {
  const [raiseConcernOpen, setRaiseConcernOpen] = useState(false);
  const [concernRaisedOpen, setConcernRaisedOpen] = useState(false);

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          <div className="min-w-0 flex-1">
            <section
              aria-label="Support"
              className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
            >
              <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="font-outfit text-lg font-semibold text-auth-text lg:text-2xl">Support</h2>
                  <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
                    Need a hand? Share your concern or ask us a question.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRaiseConcernOpen(true)}
                  className="flex h-[37px] shrink-0 items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
                >
                  + Raise Concern
                </button>
              </div>

              <ul className="flex flex-col gap-4">
                {SUPPORT_TICKETS.map((ticket) => (
                  <li
                    key={ticket.id}
                    className="flex flex-col gap-3 rounded-[10px] bg-dash-panel-bg p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <p className="truncate font-outfit text-[16px] font-medium text-dash-ticket-title">
                        {ticket.title}
                      </p>
                      <p className="truncate font-outfit text-sm text-dash-ticket-desc">{ticket.description}</p>
                      <p className="font-outfit text-xs font-medium text-dash-text-body-muted">{ticket.date}</p>
                    </div>
                    <StatusBadge status={ticket.status} />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>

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
