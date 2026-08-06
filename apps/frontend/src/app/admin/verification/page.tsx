'use client';

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type VerificationState = 'pending' | 'under_review' | 'changes_requested' | 'approved' | 'rejected';
type Decision = 'start_review' | 'approve' | 'request_changes' | 'reject';

// pending/under_review/changes_requested are re-decidable (VERIFICATION_ACTIVE_STATES on
// the backend); approved/rejected are terminal.
const ACTIVE_STATES: VerificationState[] = ['pending', 'under_review', 'changes_requested'];

// Which application's detail panel is open, carried in the URL so a refresh, a shared
// link, or a background list refetch (which can reorder/shrink the page underneath)
// never loses track of what the admin was looking at.
const OPEN_PARAM = 'app';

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
  reviewed_by: string | null;
  reviewed_by_email: string | null;
  reviewed_at: string | null;
}

// Shape of GET /api/admin/lifters/:id — distinct from the list endpoint above (nests
// verification status/score/feedback under `verification`, omits the running `total`/
// pagination fields). Only fetched as a fallback when the drawer's target isn't in the
// currently loaded list page (direct link, refresh, different tab).
interface LifterDetailResponse {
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
  verification: {
    status: VerificationState;
    score: number | null;
    feedback: string | null;
    reviewed_by: string | null;
    reviewed_by_email: string | null;
    reviewed_at: string | null;
  };
}

function mapDetailResponse(d: LifterDetailResponse): LifterApplication {
  return {
    id: d.id,
    name: d.name,
    email: d.email,
    avatar_url: d.avatar_url,
    user_type: d.user_type,
    created_at: d.created_at,
    current_role: d.current_role,
    current_company: d.current_company,
    years_experience: d.years_experience,
    industry: d.industry,
    bio: d.bio,
    key_achievements: d.key_achievements,
    expertise_areas: d.expertise_areas,
    linkedin_url: d.linkedin_url,
    linkedin_verified: d.linkedin_verified,
    certifications: d.certifications,
    service_offerings: d.service_offerings ?? [],
    status: d.verification.status,
    score: d.verification.score,
    feedback: d.verification.feedback,
    reviewed_by: d.verification.reviewed_by,
    reviewed_by_email: d.verification.reviewed_by_email,
    reviewed_at: d.verification.reviewed_at,
  };
}

function patchOffering(
  list: ServiceOffering[],
  offeringId: string,
  patch: Partial<Pick<ServiceOffering, 'approval_status' | 'rejection_reason'>>,
): ServiceOffering[] {
  return list.map((o) => (o.id === offeringId ? { ...o, ...patch } : o));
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
  { label: 'In Review', value: 'under_review' },
  { label: 'Needs Changes', value: 'changes_requested' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
];

const STATUS_LABEL: Record<VerificationState, string> = {
  pending: 'pending',
  under_review: 'in review',
  changes_requested: 'needs changes',
  approved: 'approved',
  rejected: 'rejected',
};

const STATUS_STYLE: Record<VerificationState, string> = {
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  under_review: 'bg-dash-tag-purple-bg text-dash-tag-purple-text border-dash-tag-purple-text/30',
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

function VerificationPageContent() {
  const { getToken } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openId = searchParams.get(OPEN_PARAM);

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

  // Fallback for when the drawer's target isn't on the currently loaded page — a direct
  // link, a page refresh, or an application that lives in a different tab entirely.
  const [fallbackDetail, setFallbackDetail] = useState<LifterApplication | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const openApp = useMemo(() => {
    if (!openId) return null;
    return apps.find((a) => a.id === openId) ?? (fallbackDetail?.id === openId ? fallbackDetail : null);
  }, [openId, apps, fallbackDetail]);

  const setQueryParam = useCallback((id: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set(OPEN_PARAM, id);
    else params.delete(OPEN_PARAM);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const openDrawer = useCallback((id: string) => setQueryParam(id), [setQueryParam]);
  const closeDrawer = useCallback(() => setQueryParam(null), [setQueryParam]);

  // Close on Escape, and lock body scroll while the drawer is open.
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

  useEffect(() => {
    if (!openId) {
      setFallbackDetail(null);
      setDetailError(null);
      return;
    }
    if (apps.some((a) => a.id === openId)) return; // present on the current page already
    if (fallbackDetail?.id === openId) return; // already fetched

    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/lifters/${openId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? `Request failed (${res.status})`);
        }
        const data = (await res.json()) as LifterDetailResponse;
        if (!cancelled) setFallbackDetail(mapDetailResponse(data));
      } catch (err) {
        if (!cancelled) setDetailError(err instanceof Error ? err.message : 'Failed to load this application.');
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openId, apps, fallbackDetail, getToken]);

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
      setFallbackDetail(null);
      closeDrawer();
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
        service_offerings: patchOffering(a.service_offerings, offeringId, updated),
      }));
      setFallbackDetail((prev) => prev && prev.id === lifterId ? {
        ...prev,
        service_offerings: patchOffering(prev.service_offerings, offeringId, updated),
      } : prev);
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
        <div className="flex flex-col gap-2.5">
          {apps.map((app) => {
            const applied = appliedAgo(app.created_at);
            const summary = [app.current_role, app.current_company].filter(Boolean).join(' · ');

            return (
              <button
                key={app.id}
                type="button"
                onClick={() => openDrawer(app.id)}
                aria-haspopup="dialog"
                aria-expanded={openId === app.id}
                className={`flex w-full items-center gap-3.5 rounded-[20px] border-[0.5px] bg-dash-card-bg px-4 py-3.5 text-left transition-colors sm:px-5 ${
                  openId === app.id ? 'border-brand-cyan/60' : 'border-dash-card-border hover:border-brand-cyan/30'
                }`}
              >
                {app.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={app.avatar_url} alt={app.name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 font-outfit text-xs font-bold text-text-primary">
                    {initialsFromName(app.name)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{app.name}</p>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLE[app.status]}`}>
                      {STATUS_LABEL[app.status]}
                    </span>
                    {app.service_offerings.length > 0 && (
                      <span className="shrink-0 font-outfit text-[11px] text-dash-text-faint">
                        {app.service_offerings.length} offering{app.service_offerings.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <p className="truncate font-outfit text-xs text-dash-text-quiet">{app.email}</p>
                </div>

                <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
                  {summary && <p className="max-w-[220px] truncate font-outfit text-xs text-dash-text-body">{summary}</p>}
                  {applied && <p className="font-outfit text-[11px] text-dash-text-faint">{applied}</p>}
                </div>

                <svg className="h-4 w-4 shrink-0 text-dash-text-quiet" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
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

      {/* Detail drawer — always mounted so the slide transition can animate both ways;
          visually and interactively hidden (not unmounted) while closed. */}
      <div
        onClick={closeDrawer}
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/60 transition-opacity ${
          openId ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={openApp ? `${openApp.name} — application detail` : 'Application detail'}
        inert={openId ? undefined : true}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[640px] transform flex-col border-l border-dash-card-border bg-dash-card-bg shadow-2xl transition-transform duration-300 ease-in-out ${
          openId ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-dash-card-divider px-5 py-4 sm:px-6">
          <h2 className="font-outfit text-base font-semibold text-white">Application Detail</h2>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-dash-text-quiet transition-colors hover:bg-dash-panel-bg hover:text-white"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {detailLoading ? (
            <p className="font-outfit text-sm text-dash-text-quiet">Loading application…</p>
          ) : detailError ? (
            <p className="font-outfit text-sm text-dash-badge-red">{detailError}</p>
          ) : openApp ? (
            <ApplicationDetail
              app={openApp}
              busy={actingId === openApp.id}
              panel={openPanel[openApp.id]}
              feedback={feedbackDrafts[openApp.id] ?? ''}
              onFeedbackChange={(value) => setFeedbackDrafts((prev) => ({ ...prev, [openApp.id]: value }))}
              onTogglePanel={(decision) => togglePanel(openApp.id, decision)}
              onDecide={(decision) => void decide(openApp.id, decision)}
              offeringActingId={offeringActingId}
              offeringRejectPanel={offeringRejectPanel}
              offeringRejectReason={offeringRejectReason}
              reopenedOffering={reopenedOffering}
              onOfferingReasonChange={(offeringId, value) =>
                setOfferingRejectReason((prev) => ({ ...prev, [offeringId]: value }))
              }
              onToggleOfferingRejectPanel={(offeringId) =>
                setOfferingRejectPanel((prev) => ({ ...prev, [offeringId]: !prev[offeringId] }))
              }
              onReopenOffering={(offeringId) => setReopenedOffering((prev) => ({ ...prev, [offeringId]: true }))}
              onReviewOffering={(offeringId, decision) => void reviewOffering(openApp.id, offeringId, decision)}
            />
          ) : null}
        </div>
      </aside>
    </div>
  );
}

interface ApplicationDetailProps {
  app: LifterApplication;
  busy: boolean;
  panel: Decision | undefined;
  feedback: string;
  onFeedbackChange: (value: string) => void;
  onTogglePanel: (decision: Decision) => void;
  onDecide: (decision: Decision) => void;
  offeringActingId: string | null;
  offeringRejectPanel: Record<string, boolean>;
  offeringRejectReason: Record<string, string>;
  reopenedOffering: Record<string, boolean>;
  onOfferingReasonChange: (offeringId: string, value: string) => void;
  onToggleOfferingRejectPanel: (offeringId: string) => void;
  onReopenOffering: (offeringId: string) => void;
  onReviewOffering: (offeringId: string, decision: 'approve' | 'reject') => void;
}

function ApplicationDetail({
  app,
  busy,
  panel,
  feedback,
  onFeedbackChange,
  onTogglePanel,
  onDecide,
  offeringActingId,
  offeringRejectPanel,
  offeringRejectReason,
  reopenedOffering,
  onOfferingReasonChange,
  onToggleOfferingRejectPanel,
  onReopenOffering,
  onReviewOffering,
}: ApplicationDetailProps) {
  const isActive = ACTIVE_STATES.includes(app.status);
  const applied = appliedAgo(app.created_at);

  return (
    <div>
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
              <h3 className="truncate font-outfit text-[16px] font-semibold text-auth-text">{app.name}</h3>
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
                          onClick={() => onReviewOffering(o.id, 'approve')}
                          disabled={oBusy}
                          className="rounded-[8px] bg-dash-success-green px-3 py-1.5 font-outfit text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {oBusy ? 'Working…' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleOfferingRejectPanel(o.id)}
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
                            onChange={(e) => onOfferingReasonChange(o.id, e.target.value)}
                            placeholder="Reason (optional)"
                            className="w-full rounded-[8px] border border-dash-input-border bg-dash-input-bg px-3 py-2 font-outfit text-xs text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleOfferingRejectPanel(o.id)}
                              className="font-outfit text-xs text-dash-text-quiet transition-colors hover:text-white"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => onReviewOffering(o.id, 'reject')}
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
                      onClick={() => onReopenOffering(o.id)}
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

      {(app.score !== null || app.reviewed_by_email) && (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {app.score !== null && (
            <div className="rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3">
              <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Score</p>
              <p className="mt-1 font-outfit text-sm font-semibold text-auth-text">{app.score}/100</p>
            </div>
          )}
          {app.reviewed_by_email && (app.status === 'under_review' || app.status === 'changes_requested') && (
            <div className="rounded-[16px] border-[0.5px] border-dash-tag-purple-text/30 bg-dash-tag-purple-bg px-4 py-3">
              <p className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-tag-purple-text">
                Claimed by
              </p>
              <p className="mt-1 font-outfit text-sm font-semibold text-dash-tag-purple-text">{app.reviewed_by_email}</p>
            </div>
          )}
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
            {app.status === 'pending' && (
              <button
                type="button"
                onClick={() => onDecide('start_review')}
                disabled={busy}
                title="Marks this application as claimed by you, without deciding yet"
                className="rounded-[10px] border border-dash-tag-purple-text/50 px-4 py-2 font-outfit text-sm font-semibold text-dash-tag-purple-text transition-colors hover:bg-dash-tag-purple-bg disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? 'Working…' : 'Start Review'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDecide('approve')}
              disabled={busy}
              className="rounded-[10px] bg-dash-success-green px-4 py-2 font-outfit text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Working…' : 'Approve'}
            </button>
            <button
              type="button"
              onClick={() => onTogglePanel('request_changes')}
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
              onClick={() => onTogglePanel('reject')}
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
                onChange={(e) => onFeedbackChange(e.target.value)}
                placeholder="What did you check? Why this decision?"
                rows={3}
                className="w-full resize-none rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
              />
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onTogglePanel(panel)}
                  className="rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onDecide(panel)}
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
    </div>
  );
}

export default function VerificationPage() {
  return (
    <Suspense fallback={<p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>}>
      <VerificationPageContent />
    </Suspense>
  );
}
