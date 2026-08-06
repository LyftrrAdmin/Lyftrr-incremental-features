'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type DisputeStatus = 'open' | 'under_review' | 'resolved_release' | 'resolved_refund';

interface Dispute {
  id:                  string;
  status:              DisputeStatus;
  reason:              string;
  description:         string | null;
  admin_notes:         string | null;
  resolved_at:         string | null;
  created_at:          string;
  session_payment_id:  string;
  amount_paise:        number;
  lifter_payout_paise: number;
  session_id:          string;
  payment_status:      string;
  has_evidence:        boolean;
  session_topic:       string;
  riser_name:          string;
  lifter_name:         string;
}

const STATUS_FILTERS: { label: string; value: DisputeStatus | '' }[] = [
  { label: 'All',            value: '' },
  { label: 'Open',           value: 'open' },
  { label: 'Under Review',   value: 'under_review' },
  { label: 'Released',       value: 'resolved_release' },
  { label: 'Refunded',       value: 'resolved_refund' },
];

const STATUS_LABEL: Record<DisputeStatus, string> = {
  open:             'open',
  under_review:     'under review',
  resolved_release: 'released to lifter',
  resolved_refund:  'refunded to riser',
};

const STATUS_STYLE: Record<DisputeStatus, string> = {
  open:             'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
  under_review:     'bg-dash-tag-purple-bg text-dash-tag-purple-text border-dash-tag-purple-text/30',
  resolved_release: 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30',
  resolved_refund:  'bg-dash-tag-blue-bg text-dash-tag-blue-text border-dash-tag-blue-text/30',
};

const UNRESOLVED: DisputeStatus[] = ['open', 'under_review'];

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

export default function AdminDisputesPage() {
  const { getToken } = useAuth();

  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [statusFilter, setStatusFilter] = useState<DisputeStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [panelId, setPanelId] = useState<string | null>(null);
  const [panelResolution, setPanelResolution] = useState<'release' | 'refund' | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string>>({});
  const [evidenceLoadingId, setEvidenceLoadingId] = useState<string | null>(null);

  const fetchDisputes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/disputes?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { disputes: Dispute[] };
      setDisputes(data.disputes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disputes.');
    } finally {
      setLoading(false);
    }
  }, [getToken, statusFilter]);

  useEffect(() => {
    void fetchDisputes();
  }, [fetchDisputes]);

  async function viewEvidence(disputeId: string) {
    if (evidenceUrls[disputeId]) {
      window.open(evidenceUrls[disputeId], '_blank', 'noopener,noreferrer');
      return;
    }
    setEvidenceLoadingId(disputeId);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/sessions/disputes/${disputeId}/evidence-url`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const { url } = (await res.json()) as { url: string };
      setEvidenceUrls((prev) => ({ ...prev, [disputeId]: url }));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load evidence.');
    } finally {
      setEvidenceLoadingId(null);
    }
  }

  function openPanel(disputeId: string, resolution: 'release' | 'refund') {
    setPanelId((prev) => (prev === disputeId && panelResolution === resolution ? null : disputeId));
    setPanelResolution((prev) => (panelId === disputeId && prev === resolution ? null : resolution));
  }

  async function resolve(disputeId: string, resolution: 'release' | 'refund') {
    const admin_notes = (notesDraft[disputeId] ?? '').trim();
    setActingId(disputeId);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/disputes/${disputeId}/resolve`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ resolution, ...(admin_notes ? { admin_notes } : {}) }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      setPanelId(null);
      setPanelResolution(null);
      setNotesDraft((prev) => {
        const next = { ...prev };
        delete next[disputeId];
        return next;
      });
      await fetchDisputes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolve failed.');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Disputes</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Review session-payment disputes and release or refund the held escrow. Every resolution is audit-logged.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => setStatusFilter(f.value)}
            className={`rounded-[10px] border px-3.5 py-2 font-outfit text-xs font-semibold transition-colors ${
              statusFilter === f.value
                ? 'border-brand-cyan/60 bg-dash-tag-blue-bg text-auth-text'
                : 'border-dash-input-border text-dash-text-quiet hover:border-brand-cyan/30'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading disputes…</p>
      ) : disputes.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">No disputes{statusFilter ? ` with status "${STATUS_LABEL[statusFilter]}"` : ''}.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {disputes.map((d) => {
            const busy = actingId === d.id;
            const unresolved = UNRESOLVED.includes(d.status);
            const panelOpen = panelId === d.id;

            return (
              <div key={d.id} className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-outfit text-[15px] font-semibold text-auth-text">{d.session_topic}</p>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${STATUS_STYLE[d.status]}`}>
                        {STATUS_LABEL[d.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">
                      {d.riser_name} (Riser) vs. {d.lifter_name} (Lifter) · {formatInr(d.amount_paise)}
                    </p>
                    <p className="mt-1 font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-faint">Reason: {d.reason}</p>
                    {d.description && <p className="mt-1 font-urbanist text-sm text-dash-text-body">{d.description}</p>}
                    {d.admin_notes && (
                      <p className="mt-1 font-urbanist text-xs text-dash-text-quiet">Admin notes: {d.admin_notes}</p>
                    )}
                  </div>

                  {d.has_evidence && (
                    <button
                      type="button"
                      onClick={() => void viewEvidence(d.id)}
                      disabled={evidenceLoadingId === d.id}
                      className="shrink-0 rounded-[10px] border border-dash-input-border px-3.5 py-2 font-outfit text-xs font-semibold text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {evidenceLoadingId === d.id ? 'Loading…' : 'View Evidence'}
                    </button>
                  )}
                </div>

                {unresolved && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openPanel(d.id, 'release')}
                      disabled={busy}
                      className="rounded-[10px] bg-dash-success-green px-3.5 py-2 font-outfit text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Release to Lifter
                    </button>
                    <button
                      type="button"
                      onClick={() => openPanel(d.id, 'refund')}
                      disabled={busy}
                      className="rounded-[10px] border border-dash-tag-blue-text/50 px-3.5 py-2 font-outfit text-xs font-semibold text-dash-tag-blue-text transition-colors hover:bg-dash-tag-blue-bg disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Refund to Riser
                    </button>
                  </div>
                )}

                {panelOpen && panelResolution && (
                  <div className="mt-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-4">
                    <label htmlFor={`notes-${d.id}`} className="mb-1.5 block font-outfit text-xs text-dash-text-quiet">
                      Notes for this {panelResolution === 'release' ? 'release' : 'refund'} (optional, visible to other admins)
                    </label>
                    <textarea
                      id={`notes-${d.id}`}
                      autoFocus
                      value={notesDraft[d.id] ?? ''}
                      onChange={(e) => setNotesDraft((prev) => ({ ...prev, [d.id]: e.target.value }))}
                      placeholder="What did you review? Why this resolution?"
                      rows={3}
                      className="w-full resize-none rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                    />
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => { setPanelId(null); setPanelResolution(null); }}
                        className="rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolve(d.id, panelResolution)}
                        disabled={busy}
                        className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${
                          panelResolution === 'release' ? 'bg-dash-success-green text-black' : 'bg-dash-tag-blue-text text-white'
                        }`}
                      >
                        {busy ? 'Working…' : panelResolution === 'release' ? 'Confirm Release' : 'Confirm Refund'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
