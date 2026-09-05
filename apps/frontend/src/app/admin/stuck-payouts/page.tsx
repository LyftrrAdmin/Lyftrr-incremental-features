'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface StuckPayout {
  session_payment_id:  string;
  session_id:          string;
  amount_paise:        number;
  lifter_payout_paise: number;
  escrow_release_at:   string | null;
  session_topic:       string;
  riser_name:          string;
  lifter_name:         string;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function formatOverdue(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 1) return 'due within the last hour';
  if (hours < 24) return `${hours}h overdue`;
  return `${Math.floor(hours / 24)}d overdue`;
}

// Not linked from AdminTopBar yet — reachable only by navigating here directly.
export default function AdminStuckPayoutsPage() {
  const { getToken } = useAuth();

  const [payouts, setPayouts] = useState<StuckPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [actionMessages, setActionMessages] = useState<Record<string, string>>({});

  const fetchStuckPayouts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/stuck-payouts`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as { stuck_payouts: StuckPayout[] };
      setPayouts(data.stuck_payouts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stuck payouts.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchStuckPayouts();
  }, [fetchStuckPayouts]);

  async function retryRelease(sessionPaymentId: string) {
    setActingId(sessionPaymentId);
    setActionMessages((prev) => {
      const next = { ...prev };
      delete next[sessionPaymentId];
      return next;
    });
    try {
      const token = await getToken();
      const res = await fetch(
        `${config.NEXT_PUBLIC_API_URL}/api/admin/stuck-payouts/${sessionPaymentId}/retry-release`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      await fetchStuckPayouts();
    } catch (err) {
      setActionMessages((prev) => ({
        ...prev,
        [sessionPaymentId]: err instanceof Error ? err.message : 'Retry failed.',
      }));
    } finally {
      setActingId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Stuck Payouts</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Session payments whose 48h escrow release ran and gave up — usually because the Lifter had
          no payout method on file yet. Retry once they&apos;ve added one; releaseEscrow is safe to
          call again either way.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      ) : payouts.length === 0 ? (
        <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-16 text-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Nothing stuck right now.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {payouts.map((p) => {
            const busy = actingId === p.session_payment_id;
            return (
              <div
                key={p.session_payment_id}
                className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg px-4 py-3.5 sm:px-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-outfit text-[15px] font-semibold text-auth-text">{p.session_topic}</p>
                      <span className="shrink-0 rounded border border-dash-badge-gold/30 bg-dash-badge-gold/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-dash-badge-gold">
                        {formatOverdue(p.escrow_release_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">
                      {p.riser_name} (Riser) → {p.lifter_name} (Lifter) · owed {formatInr(p.lifter_payout_paise)}
                      {' '}(of {formatInr(p.amount_paise)} paid)
                    </p>
                    {actionMessages[p.session_payment_id] && (
                      <p className="mt-1 font-urbanist text-xs text-dash-badge-red">
                        {actionMessages[p.session_payment_id]}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void retryRelease(p.session_payment_id)}
                    disabled={busy}
                    className="shrink-0 rounded-[10px] bg-dash-success-green px-3.5 py-2 font-outfit text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? 'Retrying…' : 'Retry Release'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
