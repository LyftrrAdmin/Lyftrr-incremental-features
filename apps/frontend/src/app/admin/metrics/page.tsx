'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface PlatformMetrics {
  sessions_today:         number;
  dau:                    number;
  mau:                    number;
  active_lifters:         number;
  total_revenue_paise:    number;
  pending_verifications:  number;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function StatCard({ label, value, href }: { label: string; value: string; href?: string }) {
  const content = (
    <div className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5">
      <p className="font-outfit text-xs text-dash-text-faint">{label}</p>
      <p className="mt-1.5 font-outfit text-2xl font-semibold text-white">{value}</p>
    </div>
  );

  if (!href) return content;
  return (
    <a href={href} className="block transition-opacity hover:opacity-90">
      {content}
    </a>
  );
}

export default function AdminMetricsPage() {
  const { getToken } = useAuth();

  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/metrics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const data = (await res.json()) as PlatformMetrics;
      setMetrics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load platform metrics.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Platform Metrics</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            A snapshot of platform health — no manual data pulls needed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchMetrics()}
          disabled={loading}
          className="rounded-[10px] border border-dash-card-border px-4 py-2 font-outfit text-sm font-semibold text-white transition-colors hover:border-white/30 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {loading && !metrics ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      ) : error && !metrics ? (
        <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
      ) : metrics ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <StatCard label="Sessions Today" value={String(metrics.sessions_today)} />
          <StatCard label="Daily Active Users" value={String(metrics.dau)} />
          <StatCard label="Monthly Active Users" value={String(metrics.mau)} />
          <StatCard label="Active Lifters" value={String(metrics.active_lifters)} />
          <StatCard label="Total Revenue" value={formatInr(metrics.total_revenue_paise)} />
          <StatCard
            label="Pending Verifications"
            value={String(metrics.pending_verifications)}
            href="/admin/verification"
          />
        </div>
      ) : null}
    </div>
  );
}
