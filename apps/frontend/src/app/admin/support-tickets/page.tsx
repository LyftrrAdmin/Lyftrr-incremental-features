'use client';

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  fetchAllTickets,
  fetchTicketForAdmin,
  markTicketInProgress,
  resolveSupportTicket,
  type AdminSupportTicket,
  type SupportTicketStatus,
} from '@/lib/support-tickets';

// Which ticket's detail drawer is open, carried in the URL so a refresh, a shared
// link, or a background list refetch never loses track of what the admin was viewing.
const OPEN_PARAM = 'ticket';

const TABS: { label: string; value: SupportTicketStatus }[] = [
  { label: 'Open', value: 'open' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Resolved', value: 'resolved' },
];

const STATUS_STYLE: Record<SupportTicketStatus, string> = {
  open: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  in_progress: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  resolved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
};

const STATUS_LABEL: Record<SupportTicketStatus, string> = {
  open: 'open',
  in_progress: 'in progress',
  resolved: 'resolved',
};

const PAGE_SIZE = 10;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function SupportTicketsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openId = searchParams.get(OPEN_PARAM);

  const [tab, setTab] = useState<SupportTicketStatus>('open');
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const [fallbackDetail, setFallbackDetail] = useState<AdminSupportTicket | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  const [resolvePanelOpen, setResolvePanelOpen] = useState<Record<string, boolean>>({});

  const openTicket = useMemo(() => {
    if (!openId) return null;
    return tickets.find((t) => t.id === openId) ?? (fallbackDetail?.id === openId ? fallbackDetail : null);
  }, [openId, tickets, fallbackDetail]);

  const setQueryParam = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set(OPEN_PARAM, id);
      else params.delete(OPEN_PARAM);
      const qs = params.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openDrawer = useCallback((id: string) => setQueryParam(id), [setQueryParam]);
  const closeDrawer = useCallback(() => setQueryParam(null), [setQueryParam]);

  useEffect(() => {
    if (!openId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeDrawer();
    }
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [openId, closeDrawer]);

  // Fallback fetch when the drawer's target isn't on the currently loaded page
  // (direct link, refresh, or a ticket that lives under a different tab).
  useEffect(() => {
    if (!openId) {
      setFallbackDetail(null);
      setDetailError(null);
      return;
    }
    if (tickets.some((t) => t.id === openId)) return;
    if (fallbackDetail?.id === openId) return;

    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    (async () => {
      try {
        const detail = await fetchTicketForAdmin(openId);
        if (!cancelled) setFallbackDetail(detail);
      } catch (err) {
        if (!cancelled) setDetailError(err instanceof Error ? err.message : 'Failed to load this ticket.');
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openId, tickets, fallbackDetail]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [tab, search]);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAllTickets({ status: tab, search: search || undefined, page, limit: PAGE_SIZE }, ac.signal);
        if (ac.signal.aborted) return;
        setTickets(res.tickets);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      } catch (err) {
        if (!ac.signal.aborted) setError(err instanceof Error ? err.message : 'Failed to load tickets.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [tab, search, page]);

  function updateTicketLocally(id: string, patch: Partial<AdminSupportTicket>) {
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    setFallbackDetail((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
  }

  async function handleMarkInProgress(id: string) {
    setActingId(id);
    setError(null);
    try {
      await markTicketInProgress(id);
      // The tab this ticket belongs to has changed — drop it from the current
      // (Open) list rather than show a stale status until the next refetch.
      setTickets((prev) => prev.filter((t) => t.id !== id));
      updateTicketLocally(id, { status: 'in_progress' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this ticket.');
    } finally {
      setActingId(null);
    }
  }

  async function handleResolve(id: string) {
    const notes = (resolveNotes[id] ?? '').trim();
    if (!notes) return;
    setActingId(id);
    setError(null);
    try {
      await resolveSupportTicket(id, notes);
      setTickets((prev) => prev.filter((t) => t.id !== id));
      updateTicketLocally(id, { status: 'resolved', adminNotes: notes });
      setResolvePanelOpen((prev) => ({ ...prev, [id]: false }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve this ticket.');
    } finally {
      setActingId(null);
    }
  }

  const tabIndex = TABS.findIndex((t) => t.value === tab);
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pillRect, setPillRect] = useState({ left: 6, width: 0 });

  useLayoutEffect(() => {
    function measure() {
      const btn = tabRefs.current[tabIndex];
      const container = tablistRef.current;
      if (!btn || !container) return;
      const btnRect = btn.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      setPillRect({ left: btnRect.left - containerRect.left, width: btnRect.width });
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [tabIndex]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Support Tickets</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Review and resolve Riser/Lifter support tickets.
        </p>
      </div>

      <div
        ref={tablistRef}
        role="tablist"
        aria-label="Ticket status"
        className="relative mb-6 inline-flex h-[42px] items-center gap-1 rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
      >
        <div
          className="brand-gradient-bg pointer-events-none absolute bottom-1.5 top-1.5 rounded-[10px] transition-all duration-300 ease-in-out"
          style={{ left: pillRect.left, width: pillRect.width }}
          aria-hidden
        />
        {TABS.map((t, i) => (
          <button
            key={t.value}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`relative z-10 whitespace-nowrap rounded-[10px] px-4 py-2 font-outfit text-xs font-medium transition-colors sm:px-5 sm:text-sm ${
              tab === t.value ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-6 flex items-center gap-3">
        <div className="relative w-full max-w-[340px]">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dash-text-quiet"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
          </svg>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title, description, name, or email…"
            className="w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg py-2.5 pl-10 pr-3.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
          />
        </div>
        {!loading && total > 0 && (
          <p className="shrink-0 font-outfit text-xs text-dash-text-quiet">
            {total} {total === 1 ? 'ticket' : 'tickets'}
          </p>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading tickets…</p>
      ) : tickets.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">
            No {STATUS_LABEL[tab]} tickets{search ? ` matching "${search}"` : ''}.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {tickets.map((ticket) => (
            <button
              key={ticket.id}
              type="button"
              onClick={() => openDrawer(ticket.id)}
              aria-haspopup="dialog"
              aria-expanded={openId === ticket.id}
              className={`flex w-full items-center gap-3.5 rounded-[20px] border-[0.5px] bg-dash-card-bg px-4 py-3.5 text-left transition-colors sm:px-5 ${
                openId === ticket.id ? 'border-brand-cyan/60' : 'border-dash-card-border hover:border-brand-cyan/30'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{ticket.title}</p>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLE[ticket.status]}`}>
                    {STATUS_LABEL[ticket.status]}
                  </span>
                </div>
                <p className="truncate font-outfit text-xs text-dash-text-quiet">
                  {ticket.raisedBy.name} · {ticket.raisedBy.email}
                </p>
              </div>

              <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
                <p className="font-outfit text-[11px] text-dash-text-faint">{formatDate(ticket.createdAt)}</p>
              </div>

              <svg className="h-4 w-4 shrink-0 text-dash-text-quiet" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          ))}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <p className="font-outfit text-xs text-dash-text-quiet">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded-[10px] border border-dash-input-border px-4 py-2 font-outfit text-sm text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-[10px] border border-dash-input-border px-4 py-2 font-outfit text-sm text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Detail drawer — always mounted so the slide transition can animate both ways. */}
      <div
        onClick={closeDrawer}
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/60 transition-opacity ${
          openId ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ticket detail"
        inert={!openId ? true : undefined}
        className={`fixed inset-y-0 right-0 z-50 w-full max-w-[520px] overflow-y-auto border-l border-dash-card-border bg-dash-panel-bg p-6 shadow-[-8px_0_30px_rgba(0,0,0,0.3)] transition-transform duration-300 ease-in-out sm:p-8 ${
          openId ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <button
          type="button"
          onClick={closeDrawer}
          aria-label="Close"
          className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full text-dash-text-quiet transition-colors hover:text-white"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        {detailLoading ? (
          <p className="mt-10 font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : detailError ? (
          <p className="mt-10 font-outfit text-sm text-dash-badge-red">{detailError}</p>
        ) : openTicket ? (
          <div className="mt-10">
            <span className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLE[openTicket.status]}`}>
              {STATUS_LABEL[openTicket.status]}
            </span>
            <h2 className="mt-3 font-outfit text-xl font-semibold text-auth-text">{openTicket.title}</h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              {openTicket.raisedBy.name} · {openTicket.raisedBy.email}
            </p>
            <p className="mt-1 font-outfit text-xs text-dash-text-faint">Raised {formatDate(openTicket.createdAt)}</p>

            <p className="mt-6 font-outfit text-sm leading-relaxed text-dash-text-body">{openTicket.description}</p>

            {openTicket.hasAttachment && (
              <p className="mt-4 font-outfit text-xs text-dash-text-faint">
                This ticket has an attachment (view via the attachment endpoint once a private storage bucket is
                configured for this environment).
              </p>
            )}

            {openTicket.adminNotes && (
              <div className="mt-6 rounded-[14px] border border-dash-panel-border bg-dash-input-bg p-4">
                <p className="font-outfit text-[13px] font-semibold text-dash-label-text">Resolution notes</p>
                <p className="mt-1 font-outfit text-sm text-dash-text-body">{openTicket.adminNotes}</p>
              </div>
            )}

            {openTicket.status === 'open' && (
              <button
                type="button"
                disabled={actingId === openTicket.id}
                onClick={() => void handleMarkInProgress(openTicket.id)}
                className="mt-8 flex h-[44px] w-full items-center justify-center rounded-[10px] bg-dash-tag-blue-text font-outfit text-[16px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {actingId === openTicket.id ? 'Working…' : 'Mark In Progress'}
              </button>
            )}

            {(openTicket.status === 'open' || openTicket.status === 'in_progress') && (
              <div className="mt-3">
                {!resolvePanelOpen[openTicket.id] ? (
                  <button
                    type="button"
                    onClick={() => setResolvePanelOpen((prev) => ({ ...prev, [openTicket.id]: true }))}
                    className="flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Resolve
                  </button>
                ) : (
                  <div className="rounded-[14px] border border-dash-panel-border bg-dash-input-bg p-4">
                    <label className="mb-2 block font-outfit text-[13px] font-semibold text-dash-label-text">
                      Resolution notes (required)
                    </label>
                    <textarea
                      value={resolveNotes[openTicket.id] ?? ''}
                      onChange={(e) => setResolveNotes((prev) => ({ ...prev, [openTicket.id]: e.target.value }))}
                      placeholder="What was done to resolve this?"
                      className="h-[90px] w-full resize-none rounded-[10px] border-0 bg-dash-panel-bg px-3 py-2.5 font-outfit text-sm text-auth-text outline-none placeholder:text-dash-placeholder"
                    />
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setResolvePanelOpen((prev) => ({ ...prev, [openTicket.id]: false }))}
                        className="rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolve(openTicket.id)}
                        disabled={actingId === openTicket.id || !(resolveNotes[openTicket.id] ?? '').trim()}
                        className="rounded-[10px] bg-dash-success-green px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {actingId === openTicket.id ? 'Working…' : 'Confirm Resolve'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {openTicket.status === 'resolved' && openTicket.resolvedAt && (
              <p className="mt-6 font-outfit text-xs text-dash-text-quiet">Resolved {formatDate(openTicket.resolvedAt)}</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function SupportTicketsPage() {
  return (
    <Suspense fallback={<p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>}>
      <SupportTicketsPageContent />
    </Suspense>
  );
}
