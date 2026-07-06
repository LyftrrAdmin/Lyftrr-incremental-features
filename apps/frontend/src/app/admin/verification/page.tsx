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
  // Not returned by the list endpoint today — it requires a per-user Clerk lookup
  // (see the single-lifter detail/verify endpoints in the backend for the pattern);
  // doing that for every row here would be an N+1 live API call per page load, so
  // it's left unset here rather than bolted on. Card falls back to "not connected".
  linkedin_verified?: boolean;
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
  pending: 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30',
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
      // Backend's actual field is "lifters", not "applications" — the mismatch here
      // meant setApps(undefined) fired on every successful fetch, crashing the very
      // next render at apps.length.
      const { lifters } = (await res.json()) as { lifters: LifterApplication[] };
      setApps(lifters);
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

  const tabIndex = TABS.findIndex((t) => t.value === tab);

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Lifter Verification</h1>
        <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
          Review Lifter applications manually. Each decision is final and audit-logged.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Verification status"
        className="relative mb-6 inline-flex h-[42px] w-[290px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
      >
        {/* Pill width = one flex-1 tab (a third of the padded track), so it always aligns. */}
        <div
          className="brand-gradient-bg pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc((100%-0.75rem)/3)] rounded-[10px] transition-transform duration-300 ease-in-out"
          style={{ transform: `translateX(${tabIndex * 100}%)` }}
          aria-hidden
        />
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`relative z-10 flex-1 font-outfit text-sm font-medium transition-colors ${
              tab === t.value ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
            }`}
          >
            {t.label}
          </button>
        ))}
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
          <p className="font-outfit text-sm text-dash-text-quiet">No {tab} applications.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {apps.map((app) => (
            <article
              key={app.id}
              className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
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
                        {app.status}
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
                      {[app.industry, app.years_experience ? `${app.years_experience} yrs` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <span
                  className={[
                    'inline-flex shrink-0 items-center gap-1 rounded-md border px-3 py-1.5 font-outfit text-xs font-semibold',
                    app.linkedin_verified
                      ? 'border-dash-success-green/40 bg-dash-success-green/10 text-dash-success-green'
                      : 'border-dash-card-border text-dash-text-quiet',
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

              <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

              {app.status === 'pending' ? (
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void decide(app.id, 'approve')}
                    disabled={actingId === app.id}
                    className="rounded-[10px] bg-dash-success-green px-4 py-2 font-outfit text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {actingId === app.id ? 'Working…' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void decide(app.id, 'reject')}
                    disabled={actingId === app.id}
                    className="rounded-[10px] border border-dash-badge-red/50 px-4 py-2 font-outfit text-sm font-semibold text-dash-badge-red transition-colors hover:bg-dash-badge-red/10 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              ) : (
                app.reviewed_at && (
                  <p className="mt-4 font-outfit text-xs text-dash-text-quiet">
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
