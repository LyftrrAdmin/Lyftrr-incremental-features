'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type VerificationState = 'pending' | 'approved' | 'rejected';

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
  linkedin_verified: boolean;
  expertise_areas: string[] | null;
  status: VerificationState;
  score: number | null;
  reviewed_at: string | null;
}

const TABS: { label: string; value: VerificationState }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
];

const STATUS_STYLE: Record<VerificationState, string> = {
  pending: 'bg-accent-gold/15 text-accent-gold border-accent-gold/30',
  approved: 'bg-accent-green/15 text-accent-green border-accent-green/30',
  rejected: 'bg-accent-red/15 text-accent-red border-accent-red/30',
};

export default function VerificationPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<VerificationState>('pending');
  const [apps, setApps] = useState<LifterApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const fetchApps = useCallback(async (status: VerificationState) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/lifters?status=${status}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      const { applications } = (await res.json()) as { applications: LifterApplication[] };
      setApps(applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void fetchApps(tab);
  }, [fetchApps, tab]);

  async function decide(id: string, decision: 'approve' | 'reject') {
    setActingId(id);
    try {
      const token = await getToken();
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/lifters/${id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Request failed (${res.status})`);
      }
      // Drop the decided application from the current (pending) list.
      setApps((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-text-primary">Lifter Verification</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Review Lifter applications manually. Each decision is final and audit-logged.
        </p>
      </div>

      <div className="mb-5 flex gap-1 border-b border-elevated">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={[
              'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
              tab === t.value
                ? 'border-accent-cyan text-accent-cyan'
                : 'border-transparent text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-accent-red/30 bg-accent-red/10 px-4 py-3">
          <p className="text-sm text-accent-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-text-secondary">Loading applications…</p>
      ) : apps.length === 0 ? (
        <p className="text-sm text-text-muted">No {tab} applications.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {apps.map((app) => (
            <article key={app.id} className="rounded-card border border-elevated bg-card p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-text-primary">{app.name}</h2>
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLE[app.status]}`}>
                      {app.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">{app.email}</p>
                  {(app.current_role || app.current_company) && (
                    <p className="mt-1 text-sm text-text-primary">
                      {app.current_role}{app.current_company ? ` · ${app.current_company}` : ''}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-text-muted">
                    {[app.industry, app.years_experience ? `${app.years_experience} yrs` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <span
                  className={[
                    'shrink-0 inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold',
                    app.linkedin_verified
                      ? 'border-accent-green/40 bg-accent-green/10 text-accent-green'
                      : 'border-elevated text-text-muted',
                  ].join(' ')}
                >
                  {app.linkedin_verified ? (
                    <>
                      <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                      LinkedIn verified
                    </>
                  ) : (
                    'LinkedIn not connected'
                  )}
                </span>
              </div>

              {app.key_achievements && (
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">{app.key_achievements}</p>
              )}

              {app.expertise_areas && app.expertise_areas.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {app.expertise_areas.map((area) => (
                    <span key={area} className="rounded border border-elevated bg-elevated px-2 py-0.5 text-[11px] text-text-secondary">
                      {area}
                    </span>
                  ))}
                </div>
              )}

              {app.status === 'pending' ? (
                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => void decide(app.id, 'approve')}
                    disabled={actingId === app.id}
                    className="rounded-md bg-accent-green px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {actingId === app.id ? 'Working…' : 'Approve'}
                  </button>
                  <button
                    onClick={() => void decide(app.id, 'reject')}
                    disabled={actingId === app.id}
                    className="rounded-md border border-accent-red/50 px-4 py-2 text-sm font-semibold text-accent-red transition-colors hover:bg-accent-red/10 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              ) : (
                app.reviewed_at && (
                  <p className="mt-3 text-xs text-text-muted">
                    Reviewed {new Date(app.reviewed_at).toLocaleDateString()}
                  </p>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
