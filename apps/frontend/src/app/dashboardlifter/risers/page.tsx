'use client';

import { useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { Avatar } from '@/components/ui/Avatar';
import { fetchLifterRisers, type LifterRiserSummary } from '@/lib/lifter-risers';

const PAGE_SIZE = 12;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function RiserCard({ riser }: { riser: LifterRiserSummary }) {
  const hasMilestones = riser.milestones_total !== null && riser.milestones_total > 0;
  const pct = hasMilestones ? Math.round(((riser.milestones_done ?? 0) / riser.milestones_total!) * 100) : null;

  return (
    <div className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5">
      <div className="flex items-center gap-3">
        <Avatar name={riser.name} src={riser.avatar_url ?? undefined} size="md" />
        <div className="min-w-0">
          <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{riser.name}</p>
          <p className="mt-0.5 truncate font-outfit text-xs text-dash-text-quiet">
            {riser.current_role && riser.current_company
              ? `${riser.current_role} at ${riser.current_company}`
              : riser.current_role ?? riser.current_company ?? '—'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between font-outfit text-xs text-dash-text-quiet">
        <span>{riser.session_count} session{riser.session_count === 1 ? '' : 's'}</span>
        <span>Last: {formatDate(riser.last_session_at)}</span>
      </div>

      {hasMilestones ? (
        <div className="mt-3">
          <div className="flex items-center justify-between font-outfit text-xs text-dash-text-quiet">
            <span>Trajectory progress</span>
            <span>
              {riser.milestones_done}/{riser.milestones_total}
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-dash-track-bg">
            <div className="brand-gradient-bg h-full rounded-full" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <p className="mt-3 font-outfit text-xs text-dash-text-faint">No trajectory generated yet.</p>
      )}
    </div>
  );
}

export default function LifterRisersPage() {
  const [risers, setRisers] = useState<LifterRiserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchLifterRisers({ page: 1, limit: PAGE_SIZE }, ac.signal);
        if (ac.signal.aborted) return;
        setRisers(res.risers);
        setTotal(res.total);
        setPage(res.page);
      } catch {
        if (ac.signal.aborted) return;
        setError('Could not load your Risers. Try refreshing.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  const loadMore = () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    fetchLifterRisers({ page: nextPage, limit: PAGE_SIZE })
      .then((res) => {
        setRisers((prev) => [...prev, ...res.risers]);
        setTotal(res.total);
        setPage(res.page);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Risers</h1>
          <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
            Everyone you&apos;ve mentored, and how their trajectory is progressing.
          </p>
        </div>

        {loading ? (
          <p className="font-urbanist text-sm text-dash-text-quiet">Loading…</p>
        ) : error ? (
          <p className="font-urbanist text-sm text-dash-badge-red">{error}</p>
        ) : risers.length === 0 ? (
          <div className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-8 text-center">
            <p className="font-outfit text-[15px] font-semibold text-auth-text">No Risers yet</p>
            <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
              Once you complete your first session, they&apos;ll show up here.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {risers.map((riser) => (
                <RiserCard key={riser.riser_id} riser={riser} />
              ))}
            </div>

            {risers.length < total && (
              <div className="mt-5 flex items-center justify-center gap-4">
                <p className="font-outfit text-sm text-dash-text-quiet">
                  Showing {risers.length} of {total} Risers.
                </p>
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="font-outfit text-sm font-semibold text-dash-link-teal hover:underline disabled:opacity-50"
                >
                  {loadingMore ? 'Loading…' : 'Load More'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
