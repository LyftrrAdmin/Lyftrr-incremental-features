'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type VerificationState = 'pending' | 'changes_requested' | 'approved' | 'rejected';
type Decision = 'approve' | 'request_changes' | 'reject';

// pending/changes_requested are re-decidable (VERIFICATION_ACTIVE_STATES on the backend);
// approved/rejected are terminal.
const ACTIVE_STATES: VerificationState[] = ['pending', 'changes_requested'];

interface Certification {
  name: string;
  issuer?: string;
  year?: number;
}

type OfferingApprovalStatus = 'pending' | 'approved' | 'rejected';

interface ServiceOffering {
  id: string;
  lifter_id: string;
  title: string;
  category: string;
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: string;
  approval_status: OfferingApprovalStatus;
  rejection_reason: string | null;
}

interface LifterApplication {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  user_type: string;
  created_at: string | null;
  current_role: string | null;
  current_company: string | null;
  years_experience: string | null;
  industry: string | null;
  bio: string | null;
  key_achievements: string | null;
  expertise_areas: string[] | null;
  linkedin_url: string | null;
  linkedin_verified: boolean;
  certifications: Certification[] | null;
  service_offerings: ServiceOffering[];
  status: VerificationState;
  score: number | null;
  feedback: string | null;
  reviewed_at: string | null;
}

const OFFERING_STATUS_STYLE: Record<OfferingApprovalStatus, string> = {
  pending:  'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

function formatEnumLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

const TABS: { label: string; value: VerificationState }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'Needs Changes', value: 'changes_requested' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
];

const STATUS_LABEL: Record<VerificationState, string> = {
  pending: 'pending',
  changes_requested: 'needs changes',
  approved: 'approved',
  rejected: 'rejected',
};

const STATUS_STYLE: Record<VerificationState, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  changes_requested: 'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
  approved: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  rejected: 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30',
};

function initialsFromName(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase() || '?'
  );
}

function appliedAgo(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'Applied today';
  if (days === 1) return 'Applied 1 day ago';
  if (days < 30) return `Applied ${days} days ago`;
  const months = Math.floor(days / 30);
  return `Applied ${months} month${months === 1 ? '' : 's'} ago`;
}

const PAGE_SIZE = 10;

export default function VerificationPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<VerificationState>('pending');
  const [apps, setApps] = useState<LifterApplication[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  // Which decision's confirm-panel (if any) is expanded for a given application — keeps the
  // feedback textarea out of view until the admin actually intends to Reject/Request Changes,
  // instead of showing an input box on every single card at all times.
  const [openPanel, setOpenPanel] = useState<Record<string, Decision | undefined>>({});

  // Service-offering review state, keyed by offering id — decoupled from the Lifter-level
  // verification state above since an offering can be pending/approved/rejected independently
  // of the Lifter's own application status (e.g. edited after the Lifter was already approved).
  const [offeringActingId, setOfferingActingId] = useState<string | null>(null);
  const [offeringRejectPanel, setOfferingRejectPanel] = useState<Record<string, boolean>>({});
  const [offeringRejectReason, setOfferingRejectReason] = useState<Record<string, string>>({});
  const [reopenedOffering, setReopenedOffering] = useState<Record<string, boolean>>({});

  // Debounce the search box so we're not firing a request on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Changing tab or search term invalidates the current page.
  useEffect(() => {
    setPage(1);
  }, [tab, search]);

  const fetchApps = useCallback(async (status: VerificationState, pageNum: number, searchTerm: string) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ status, page: String(pageNum), limit: String(PAGE_SIZE) });
      if (searchTerm) params.set('search', searchTerm);
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/lifters?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { lifters: LifterApplication[]; total: number; totalPages: number };
      // Defensive: the backend may not have deployed the service_offerings field yet.
      setApps(data.lifters.map((l) => ({ ...l, service_offerings: l.service_offerings ?? [] })));
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchApps(tab, page, search);
  }, [fetchApps, tab, page, search]);

  function togglePanel(id: string, decision: Decision) {
    setOpenPanel((prev) => ({ ...prev, [id]: prev[id] === decision ? undefined : decision }));
  }

  async function decide(id: string, decision: Decision) {
    const feedback = (feedbackDrafts[id] ?? '').trim();
    // Mirrors the backend's own requirement (verifyBodySchema.refine) — checked here too so
    // the button is meaningfully disabled rather than round-tripping a guaranteed 400.
    if ((decision === 'reject' || decision === 'request_changes') && !feedback) return;

    setActingId(id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/lifters/${id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          decision,
          ...(feedback ? { feedback } : {}),
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Request failed (${res.status})`);
      }
      // The decided application leaves whichever tab it was reviewed from.
      setApps((prev) => prev.filter((a) => a.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
      setFeedbackDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setOpenPanel((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActingId(null);
    }
  }

  async function reviewOffering(lifterId: string, offeringId: string, decision: 'approve' | 'reject') {
    const reason = (offeringRejectReason[offeringId] ?? '').trim();
    setOfferingActingId(offeringId);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/offerings/${offeringId}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, ...(reason ? { rejection_reason: reason } : {}) }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new Error(j.message ?? j.error ?? `Request failed (${res.status})`);
      }
      const updated = (await res.json()) as {
        approval_status: OfferingApprovalStatus;
        rejection_reason: string | null;
      };
      setApps((prev) => prev.map((a) => a.id !== lifterId ? a : {
        ...a,
        service_offerings: a.service_offerings.map((o) => o.id !== offeringId ? o : {
          ...o,
          approval_status: updated.approval_status,
          rejection_reason: updated.rejection_reason,
        }),
      }));
      setOfferingRejectPanel((prev) => ({ ...prev, [offeringId]: false }));
      setReopenedOffering((prev) => ({ ...prev, [offeringId]: false }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offering review failed.');
    } finally {
      setOfferingActingId(null);
    }
  }

  const tabIndex = TABS.findIndex((t) => t.value === tab);
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pillRect, setPillRect] = useState({ left: 6, width: 0 });

  // Tab labels vary a lot in length ("Pending" vs "Needs Changes"), so the pill can't be a
  // fixed 1/N fraction of the bar — it has to match each button's real rendered width/position.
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
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Lifter Verification</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Review Lifter applications manually. Each decision is final and audit-logged.
        </p>
      </div>

      <div
        ref={tablistRef}
        role="tablist"
        aria-label="Verification status"
        className="relative mb-6 inline-flex h-[42px] items-center gap-1 rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
      >
        {/* Pill is measured against the active button's real rect — tab labels vary too much
            in length ("Pending" vs "Needs Changes") for an equal-width 1/N pill to fit all of them. */}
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
            placeholder="Search by name, email, or company…"
            className="w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg py-2.5 pl-10 pr-3.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
          />
        </div>
        {!loading && total > 0 && (
          <p className="shrink-0 font-outfit text-xs text-dash-text-quiet">
            {total} {total === 1 ? 'application' : 'applications'}
          </p>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading applications…</p>
      ) : apps.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">
            No {STATUS_LABEL[tab]} applications{search ? ` matching "${search}"` : ''}.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {apps.map((app) => {
            const isActive = ACTIVE_STATES.includes(app.status);
            const busy = actingId === app.id;
            const panel = openPanel[app.id];
            const feedback = feedbackDrafts[app.id] ?? '';
            const applied = appliedAgo(app.created_at);

            return (
              <article
                key={app.id}
                className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3.5">
                    {app.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={app.avatar_url} alt={app.name} className="h-12 w-12 shrink-0 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-sm font-bold text-text-primary">
                        {initialsFromName(app.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-outfit text-[16px] font-semibold text-auth-text">{app.name}</h2>
                        <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLE[app.status]}`}>
                          {STATUS_LABEL[app.status]}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-outfit text-xs text-dash-text-quiet">{app.email}</p>
                      {(app.current_role || app.current_company) && (
                        <p className="mt-1 font-outfit text-sm text-dash-text-body">
                          {app.current_role}
                          {app.current_company ? ` · ${app.current_company}` : ''}
                        </p>
                      )}
                      <p className="mt-0.5 font-outfit text-xs text-dash-text-faint">
                        {[app.industry, app.years_experience ? `${app.years_experience} yrs` : null, applied]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

                  {app.linkedin_url ? (
                    <a
                      href={app.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 font-outfit text-xs font-semibold transition-opacity hover:opacity-80 ${
                        app.linkedin_verified
                          ? 'border-dash-success-green/40 bg-dash-success-green/10 text-dash-success-green'
                          : 'border-dash-card-border text-dash-text-quiet'
                      }`}
                      title={app.linkedin_verified ? 'Verified via Clerk OAuth' : 'Link provided, not OAuth-verified'}
                    >
                      <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg>
                      {app.linkedin_verified ? 'LinkedIn Verified' : 'View LinkedIn (unverified)'}
                    </a>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-dash-card-border px-3 py-1.5 font-outfit text-xs font-semibold text-dash-text-quiet">
                      LinkedIn not connected
                    </span>
                  )}
                </div>

                {app.bio && (
                  <p className="mt-3.5 font-urbanist text-sm leading-relaxed text-dash-insight-body">{app.bio}</p>
                )}

                {app.key_achievements && (
                  <p className="mt-2 font-urbanist text-sm leading-relaxed text-dash-text-body">{app.key_achievements}</p>
                )}

                {app.expertise_areas && app.expertise_areas.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    {app.expertise_areas.map((area) => (
                      <span key={area} className="rounded-lg bg-dash-insight-tag-bg px-3 py-1 font-outfit text-xs">
                        <span className="brand-gradient-text">{area}</span>
                      </span>
                    ))}
                  </div>
                )}

                {app.certifications && app.certifications.length > 0 && (
                  <div className="mt-3.5">
                    <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                      Certifications
                    </p>
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {app.certifications.map((cert, i) => (
                        <li key={`${cert.name}-${i}`} className="font-urbanist text-sm text-dash-text-body">
                          {cert.name}
                          {cert.issuer ? ` — ${cert.issuer}` : ''}
                          {cert.year ? ` (${cert.year})` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {app.service_offerings.length > 0 && (
                  <div className="mt-3.5">
                    <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                      Session Offerings
                    </p>
                    <div className="mt-1.5 flex flex-col gap-2">
                      {app.service_offerings.map((o) => {
                        const oBusy = offeringActingId === o.id;
                        const showActions = o.approval_status === 'pending' || reopenedOffering[o.id];
                        const rejectOpen = offeringRejectPanel[o.id];
                        const reason = offeringRejectReason[o.id] ?? '';

                        return (
                          <div
                            key={o.id}
                            className="rounded-[14px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-outfit text-sm font-semibold text-auth-text">{o.title}</p>
                                <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">
                                  ₹{o.price_inr} · {o.duration_minutes} min · {formatEnumLabel(o.category)} · {formatEnumLabel(o.delivery_format)}
                                </p>
                              </div>
                              <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${OFFERING_STATUS_STYLE[o.approval_status]}`}>
                                {o.approval_status}
                              </span>
                            </div>

                            {o.rejection_reason && (
                              <p className="mt-1.5 font-urbanist text-xs text-dash-badge-red">Reason: {o.rejection_reason}</p>
                            )}

                            {showActions ? (
                              <div className="mt-2.5">
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void reviewOffering(app.id, o.id, 'approve')}
                                    disabled={oBusy}
                                    className="rounded-[8px] bg-dash-success-green px-3 py-1.5 font-outfit text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                                  >
                                    {oBusy ? 'Working…' : 'Approve'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setOfferingRejectPanel((prev) => ({ ...prev, [o.id]: !prev[o.id] }))}
                                    disabled={oBusy}
                                    aria-expanded={rejectOpen}
                                    className="rounded-[8px] border border-dash-badge-red/50 px-3 py-1.5 font-outfit text-xs font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Reject
                                  </button>
                                </div>
                                {rejectOpen && (
                                  <div className="mt-2 flex flex-col gap-2">
                                    <input
                                      type="text"
                                      value={reason}
                                      onChange={(e) => setOfferingRejectReason((prev) => ({ ...prev, [o.id]: e.target.value }))}
                                      placeholder="Reason (optional)"
                                      className="w-full rounded-[8px] border border-dash-input-border bg-dash-input-bg px-3 py-2 font-outfit text-xs text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                                    />
                                    <div className="flex justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setOfferingRejectPanel((prev) => ({ ...prev, [o.id]: false }))}
                                        className="font-outfit text-xs text-dash-text-quiet transition-colors hover:text-white"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void reviewOffering(app.id, o.id, 'reject')}
                                        disabled={oBusy}
                                        className="rounded-[8px] bg-dash-badge-red px-3 py-1.5 font-outfit text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                                      >
                                        {oBusy ? 'Working…' : 'Confirm Reject'}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setReopenedOffering((prev) => ({ ...prev, [o.id]: true }))}
                                className="mt-2 font-outfit text-xs text-dash-text-quiet underline transition-colors hover:text-white"
                              >
                                Change decision
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {app.feedback && (
                  <div className="mt-3.5 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3">
                    <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
                      Admin feedback
                    </p>
                    <p className="mt-1 font-urbanist text-sm text-dash-text-body">{app.feedback}</p>
                  </div>
                )}

                <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

                {isActive ? (
                  <div className="mt-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void decide(app.id, 'approve')}
                        disabled={busy}
                        className="rounded-[10px] bg-dash-success-green px-4 py-2 font-outfit text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? 'Working…' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePanel(app.id, 'request_changes')}
                        disabled={busy}
                        aria-expanded={panel === 'request_changes'}
                        className={`rounded-[10px] border px-4 py-2 font-outfit text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          panel === 'request_changes'
                            ? 'border-dash-tag-blue-text bg-dash-tag-blue-bg text-dash-tag-blue-text'
                            : 'border-dash-tag-blue-text/50 text-dash-tag-blue-text hover:bg-dash-tag-blue-bg'
                        }`}
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePanel(app.id, 'reject')}
                        disabled={busy}
                        aria-expanded={panel === 'reject'}
                        className={`rounded-[10px] border px-4 py-2 font-outfit text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          panel === 'reject'
                            ? 'border-dash-badge-red bg-dash-badge-red/10 text-dash-badge-red'
                            : 'border-dash-badge-red/50 text-dash-badge-red hover:bg-dash-badge-red/10'
                        }`}
                      >
                        Reject
                      </button>
                    </div>

                    {panel && (
                      <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
                        <label htmlFor={`feedback-${app.id}`} className="mb-1.5 block font-outfit text-xs text-dash-text-quiet">
                          {panel === 'reject' ? 'Why is this application being rejected?' : 'What changes are needed?'}{' '}
                          <span className="text-dash-badge-red">(required)</span>
                        </label>
                        <textarea
                          id={`feedback-${app.id}`}
                          autoFocus
                          value={feedback}
                          onChange={(e) => setFeedbackDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))}
                          placeholder="What did you check? Why this decision?"
                          rows={3}
                          className="w-full resize-none rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                        />
                        <div className="mt-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => togglePanel(app.id, panel)}
                            className="rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void decide(app.id, panel)}
                            disabled={busy || !feedback.trim()}
                            className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${
                              panel === 'reject' ? 'bg-dash-badge-red' : 'bg-dash-tag-blue-text'
                            }`}
                          >
                            {busy ? 'Working…' : panel === 'reject' ? 'Confirm Reject' : 'Confirm Request Changes'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  app.reviewed_at && (
                    <p className="mt-4 font-outfit text-xs text-dash-text-quiet">
                      Reviewed {new Date(app.reviewed_at).toLocaleDateString()}
                    </p>
                  )
                )}
              </article>
            );
          })}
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
    </div>
  );
}
