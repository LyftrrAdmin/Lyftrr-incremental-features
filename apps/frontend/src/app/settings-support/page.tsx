'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import {
  createSupportTicket,
  fetchMyTickets,
  fetchAttachmentUrl,
  type SupportTicket,
  type SupportTicketStatus,
} from '@/lib/support-tickets';

const RAISE_INPUT_CLASS =
  'h-[50px] w-full rounded-[12px] border-0 bg-auth-input px-4 font-outfit text-[16px] text-dash-label-text outline-none placeholder:text-auth-placeholder';

const RAISE_FIELD_LABEL_CLASS = 'mb-2 block font-outfit text-[13px] font-semibold text-dash-label-text';

const STATUS_LABEL: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
};

const STATUS_COLOR_VAR: Record<SupportTicketStatus, string> = {
  open: '--color-dash-status-open',
  in_progress: '--color-dash-status-in-progress',
  resolved: '--color-dash-status-resolved',
};

function formatTicketDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function StatusBadge({ status }: { status: SupportTicketStatus }) {
  const colorVar = STATUS_COLOR_VAR[status];
  return (
    <span
      className="inline-flex h-[23px] shrink-0 items-center justify-center rounded-full px-3 font-outfit text-sm font-medium"
      style={{
        backgroundColor: `color-mix(in srgb, var(${colorVar}) 10%, transparent)`,
        color: `var(${colorVar})`,
      }}
    >
      {STATUS_LABEL[status]}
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
  onSubmit: (data: { title: string; description: string; attachment: File | null }) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the form when `open` flips to true — done during render (not an effect)
  // so it doesn't trigger a cascading setState-in-effect render.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTitle('');
      setDescription('');
      setAttachment(null);
      setError(null);
    }
  }

  useEffect(() => {
    if (open) window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  async function handleSubmit() {
    if (submitting) return;
    if (!title.trim() || !description.trim()) {
      setError('Please fill in both the title and description.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ title: title.trim(), description: description.trim(), attachment });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setError(
        code === 'too_many_open_tickets'
          ? 'You have too many open tickets already — please wait for one to be resolved.'
          : code === 'unsupported_attachment_type'
            ? 'That file type is not supported — please attach a JPEG, PNG, WebP, or PDF.'
            : code === 'attachment_storage_not_configured'
              ? 'Attachments are temporarily unavailable — please submit without one, or try again shortly.'
              : 'Could not submit your concern. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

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
                  attachment ? 'text-dash-label-text' : 'text-auth-placeholder'
                }`}
              >
                {attachment?.name || 'Select'}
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
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                setAttachment(file ?? null);
              }}
            />
          </div>
        </div>

        {error && <p className="mt-4 font-outfit text-sm text-accent-red">{error}</p>}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            disabled={submitting}
            className="dash-cancel-btn-gradient-border flex h-[44px] flex-1 items-center justify-center rounded-[10px] font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              void handleSubmit();
            }}
            disabled={submitting || !title.trim() || !description.trim()}
            className="flex h-[44px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit'}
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
          Your concern has been raised. Track its status right here — you&apos;ll see it update once our team
          picks it up.
        </p>
      </div>
    </div>
  );
}

export default function SettingsSupportPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [raiseConcernOpen, setRaiseConcernOpen] = useState(false);
  const [concernRaisedOpen, setConcernRaisedOpen] = useState(false);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetchMyTickets({ limit: 50 }, ac.signal);
        if (!ac.signal.aborted) setTickets(res.tickets);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  async function handleRaiseConcern(data: { title: string; description: string; attachment: File | null }) {
    const ticket = await createSupportTicket(data);
    setTickets((prev) => [ticket, ...prev]);
    setRaiseConcernOpen(false);
    setConcernRaisedOpen(true);
  }

  async function handleViewAttachment(ticketId: string) {
    setAttachmentError(null);
    try {
      const url = await fetchAttachmentUrl(ticketId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setAttachmentError('Could not load the attachment. Please try again.');
    }
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={RISER_HOME_URL} className="transition-colors hover:text-white">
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

              {attachmentError && <p className="mb-4 font-outfit text-sm text-accent-red">{attachmentError}</p>}

              {!isLoaded || loading ? (
                <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
              ) : !isSignedIn ? (
                <p className="font-outfit text-sm text-dash-text-quiet">Sign in to view your support tickets.</p>
              ) : error ? (
                <p className="font-outfit text-sm text-dash-text-quiet">Could not load your tickets.</p>
              ) : tickets.length === 0 ? (
                <p className="font-outfit text-sm text-dash-text-quiet">
                  No tickets yet — raise a concern above if you need help.
                </p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {tickets.map((ticket) => (
                    <li
                      key={ticket.id}
                      className="flex flex-col gap-3 rounded-[10px] bg-dash-panel-bg p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <p className="truncate font-outfit text-[16px] font-medium text-dash-ticket-title">
                          {ticket.title}
                        </p>
                        <p className="truncate font-outfit text-sm text-dash-ticket-desc">{ticket.description}</p>
                        <div className="flex flex-wrap items-center gap-3">
                          <p className="font-outfit text-xs font-medium text-dash-text-body-muted">
                            {formatTicketDate(ticket.createdAt)}
                          </p>
                          {ticket.hasAttachment && (
                            <button
                              type="button"
                              onClick={() => void handleViewAttachment(ticket.id)}
                              className="font-outfit text-xs font-medium text-brand-green underline underline-offset-2 hover:opacity-80"
                            >
                              View attachment
                            </button>
                          )}
                        </div>
                        {ticket.status === 'resolved' && ticket.adminNotes && (
                          <p className="mt-1 font-outfit text-xs text-dash-text-body-muted">
                            <span className="font-semibold">Resolution:</span> {ticket.adminNotes}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={ticket.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>

      <RaiseConcernModal
        open={raiseConcernOpen}
        onClose={() => setRaiseConcernOpen(false)}
        onSubmit={handleRaiseConcern}
      />
      <ConcernRaisedModal open={concernRaisedOpen} onClose={() => setConcernRaisedOpen(false)} />
    </div>
  );
}
