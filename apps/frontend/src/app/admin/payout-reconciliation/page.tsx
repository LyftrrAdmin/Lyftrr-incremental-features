'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type SessionPaymentStatus = 'created' | 'paid' | 'in_escrow' | 'released' | 'disputed' | 'refunded' | 'payout_reversed';

interface ReconciliationRow {
  session_payment_id:    string;
  session_id:            string;
  status:                SessionPaymentStatus;
  amount_paise:          number;
  platform_fee_paise:    number;
  platform_fee_gst_paise: number | null;
  lifter_payout_paise:   number;
  escrow_release_at:     string | null;
  created_at:            string;
  session_topic:         string;
  riser_id:              string;
  riser_name:            string;
  riser_email:           string;
  lifter_id:             string;
  lifter_name:           string;
  lifter_email:          string;
  payout_status:         string | null;
  payout_mode:           string | null;
  payout_utr:            string | null;
  payout_failure_reason: string | null;
  razorpayx_payout_id:   string | null;
}

const STATUS_FILTERS: { label: string; value: SessionPaymentStatus | '' }[] = [
  { label: 'All', value: '' },
  { label: 'In Escrow', value: 'in_escrow' },
  { label: 'Released', value: 'released' },
  { label: 'Disputed', value: 'disputed' },
  { label: 'Payout Reversed', value: 'payout_reversed' },
  { label: 'Refunded', value: 'refunded' },
];

const PAYABLE_STATUSES: SessionPaymentStatus[] = ['in_escrow', 'disputed', 'payout_reversed'];

function formatInr(paise: number | null): string {
  if (paise == null) return '—';
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function AdminPayoutReconciliationPage() {
  const { getToken } = useAuth();

  const [rows, setRows] = useState<ReconciliationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 50;
  const [statusFilter, setStatusFilter] = useState<SessionPaymentStatus | ''>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [markPanelId, setMarkPanelId] = useState<string | null>(null);
  const [utrDraft, setUtrDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [actingId, setActingId] = useState<string | null>(null);
  const [actionMessages, setActionMessages] = useState<Record<string, string>>({});

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());
    params.set('page', String(page));
    params.set('limit', String(limit));
    return params;
  }, [statusFilter, search, page]);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/session-payments?${buildParams().toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { session_payments: ReconciliationRow[]; total: number };
      setRows(data.session_payments);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, [getToken, buildParams]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  async function exportFiltered() {
    setExporting(true);
    setError(null);
    try {
      const token = await getToken();
      const params = buildParams();
      params.delete('page');
      params.delete('limit');
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/session-payments/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `session-payment-reconciliation-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }

  async function markManualPayout(sessionPaymentId: string) {
    const utr = (utrDraft[sessionPaymentId] ?? '').trim();
    if (!utr) {
      setActionMessages((prev) => ({ ...prev, [sessionPaymentId]: 'A reference (UTR) is required.' }));
      return;
    }
    setActingId(sessionPaymentId);
    setActionMessages((prev) => {
      const next = { ...prev };
      delete next[sessionPaymentId];
      return next;
    });
    try {
      const token = await getToken();
      const note = (noteDraft[sessionPaymentId] ?? '').trim();
      const res = await fetch(
        `${config.NEXT_PUBLIC_API_URL}/api/admin/session-payments/${sessionPaymentId}/mark-manual-payout`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ utr, ...(note ? { note } : {}) }),
        },
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      setMarkPanelId(null);
      setUtrDraft((prev) => { const n = { ...prev }; delete n[sessionPaymentId]; return n; });
      setNoteDraft((prev) => { const n = { ...prev }; delete n[sessionPaymentId]; return n; });
      await fetchRows();
    } catch (err) {
      setActionMessages((prev) => ({
        ...prev,
        [sessionPaymentId]: err instanceof Error ? err.message : 'Failed to mark as paid.',
      }));
    } finally {
      setActingId(null);
    }
  }

  const activeFilters = statusFilter || search.trim();
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Payout Reconciliation</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Every session payment — gross amount, Lyftrr&apos;s platform fee, the GST on it, and the Lifter&apos;s
          payout. RazorPayX payouts are currently paused (DRIFT-071) — mark a payout paid manually once finance
          has settled it directly, so it isn&apos;t double-paid once RazorPayX is fixed.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => { setStatusFilter(f.value); setPage(1); }}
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
        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search riser or lifter name/email…"
          className="min-w-[240px] flex-1 rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
        />
        <button
          type="button"
          onClick={() => void exportFiltered()}
          disabled={exporting}
          className="shrink-0 rounded-[10px] border border-dash-input-border px-3.5 py-2 font-outfit text-xs font-semibold text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
        >
          {exporting ? 'Exporting…' : activeFilters ? 'Export Filtered' : 'Export All'}
        </button>
      </div>

      {activeFilters && (
        <p className="mb-3 font-outfit text-xs text-dash-badge-gold">
          Showing a filtered view — the export button downloads exactly this filter, not the full table.
        </p>
      )}

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">No session payments match this filter.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          <table className="w-full font-outfit text-sm">
            <thead>
              <tr className="border-b border-dash-card-divider text-left text-xs font-medium uppercase tracking-wider text-dash-text-quiet">
                <th className="px-4 py-4">Session</th>
                <th className="px-4 py-4">Riser</th>
                <th className="px-4 py-4">Lifter</th>
                <th className="px-4 py-4 text-right">Gross</th>
                <th className="px-4 py-4 text-right">Fee</th>
                <th className="px-4 py-4 text-right">Fee GST</th>
                <th className="px-4 py-4 text-right">Payout</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4">Payout</th>
                <th className="px-4 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const payable = PAYABLE_STATUSES.includes(r.status);
                const pendingOutbound = payable && !r.payout_status;
                const panelOpen = markPanelId === r.session_payment_id;
                return (
                  <Fragment key={r.session_payment_id}>
                    <tr className="border-b border-dash-card-divider transition-colors last:border-b-0 hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <p className="text-dash-text-body">{r.session_topic}</p>
                        <p className="font-outfit text-[11px] text-dash-text-quiet">{formatDate(r.created_at)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-dash-text-body">{r.riser_name}</p>
                        <p className="font-outfit text-[11px] text-dash-text-quiet">{r.riser_email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-dash-text-body">{r.lifter_name}</p>
                        <p className="font-outfit text-[11px] text-dash-text-quiet">{r.lifter_email}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-dash-text-body">{formatInr(r.amount_paise)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-dash-text-body">{formatInr(r.platform_fee_paise)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-dash-text-quiet">{formatInr(r.platform_fee_gst_paise)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-dash-text-body">{formatInr(r.lifter_payout_paise)}</td>
                      <td className="px-4 py-3">
                        <span className="rounded border border-dash-card-divider px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-dash-text-quiet">
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {r.payout_status === 'manual' ? (
                          <span className="rounded border border-dash-tag-blue-text/30 bg-dash-tag-blue-bg px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-dash-tag-blue-text">
                            Manual{r.payout_utr ? ` · ${r.payout_utr}` : ''}
                          </span>
                        ) : r.payout_status ? (
                          <span className="text-xs text-dash-text-quiet">{r.payout_status}</span>
                        ) : pendingOutbound ? (
                          <span className="rounded border border-dash-badge-red/30 bg-dash-badge-red/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-dash-badge-red">
                            Pending Outbound
                          </span>
                        ) : (
                          <span className="text-xs text-dash-text-quiet">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {payable && (
                          <button
                            type="button"
                            onClick={() => setMarkPanelId(panelOpen ? null : r.session_payment_id)}
                            className="rounded-[10px] border border-dash-input-border px-3 py-1.5 font-outfit text-xs font-semibold text-dash-text-body transition-colors hover:border-brand-cyan"
                          >
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                    {panelOpen && (
                      <tr className="border-b border-dash-card-divider bg-white/[0.02]">
                        <td colSpan={10} className="px-4 py-4">
                          <div className="flex flex-wrap items-end gap-3">
                            <div className="min-w-[200px] flex-1">
                              <label className="mb-1 block font-outfit text-xs text-dash-text-quiet">Bank/UPI reference (UTR) — required</label>
                              <input
                                type="text"
                                autoFocus
                                value={utrDraft[r.session_payment_id] ?? ''}
                                onChange={(e) => setUtrDraft((prev) => ({ ...prev, [r.session_payment_id]: e.target.value }))}
                                placeholder="e.g. NEFT/UTR number"
                                className="w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                              />
                            </div>
                            <div className="min-w-[240px] flex-[2]">
                              <label className="mb-1 block font-outfit text-xs text-dash-text-quiet">Note (optional)</label>
                              <input
                                type="text"
                                value={noteDraft[r.session_payment_id] ?? ''}
                                onChange={(e) => setNoteDraft((prev) => ({ ...prev, [r.session_payment_id]: e.target.value }))}
                                placeholder="Any context for finance's later review"
                                className="w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => void markManualPayout(r.session_payment_id)}
                              disabled={actingId === r.session_payment_id}
                              className="shrink-0 rounded-[10px] bg-dash-success-green px-4 py-2 font-outfit text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {actingId === r.session_payment_id ? 'Saving…' : `Confirm ₹${(r.lifter_payout_paise / 100).toLocaleString('en-IN')} Paid`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setMarkPanelId(null)}
                              className="shrink-0 rounded-[10px] px-4 py-2 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                          {actionMessages[r.session_payment_id] && (
                            <p className="mt-2 font-urbanist text-xs text-dash-badge-red">{actionMessages[r.session_payment_id]}</p>
                          )}
                          <p className="mt-2 font-urbanist text-[11px] text-dash-text-quiet">
                            This marks the full ₹{(r.lifter_payout_paise / 100).toLocaleString('en-IN')} owed as paid outside
                            RazorPayX — there is no undo here; a mistaken entry needs a direct DB fix from engineering.
                          </p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <p className="font-outfit text-xs text-dash-text-quiet">
            Page {page} of {totalPages} · {total} total
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded-[10px] border border-dash-input-border px-3.5 py-2 font-outfit text-xs font-semibold text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-[10px] border border-dash-input-border px-3.5 py-2 font-outfit text-xs font-semibold text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
