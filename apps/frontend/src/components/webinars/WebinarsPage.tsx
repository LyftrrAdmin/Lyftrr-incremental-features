'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@/lib/clerk-react';
import {
  fetchHostPermission, listWebinars, webinarErrorMessage, type WebinarView,
} from '@/lib/webinar-api';
import {
  CardSkeleton, EmptyState, ErrorBanner, PageShell, WebinarCard, ghostBtn, inputCls, primaryBtn,
} from './webinar-ui';
import { PeopleToConnect } from './PeopleToConnect';

type Phase = 'upcoming' | 'past';

export function WebinarsPage() {
  const { isSignedIn } = useUser();
  const [phase, setPhase] = useState<Phase>('upcoming');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [items, setItems] = useState<WebinarView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canHost, setCanHost] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!isSignedIn) return;
    let alive = true;
    fetchHostPermission()
      .then((p) => alive && setCanHost(p.can_host))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isSignedIn]);

  const load = useCallback(
    async (more: string | null) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const res = await listWebinars({ phase, ...(debounced ? { q: debounced } : {}), cursor: more, limit: 12 });
        if (id !== requestId.current) return;
        setItems((prev) => (more ? [...prev, ...res.items] : res.items));
        setCursor(res.next_cursor);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(webinarErrorMessage(err, 'Could not load webinars.'));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [phase, debounced],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  return (
    <PageShell>
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Webinars</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-base">
            Live sessions from Lyftrr Lifters: learn a skill, ask questions, and meet people on the same path.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {isSignedIn && (
            <Link href="/my-webinars" className={ghostBtn}>
              My webinars
            </Link>
          )}
          {canHost && (
            <Link href="/host-webinar" className={primaryBtn}>
              Host a webinar
            </Link>
          )}
        </div>
      </header>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Webinar timing" className="flex h-[46px] w-full max-w-[260px] items-center rounded-[18px] bg-elevated/75 p-1.5 shadow-[inset_0_0_8px_rgba(255,255,255,0.16),inset_0_0_0_1px_rgba(255,255,255,0.28)] backdrop-blur-md">
          {(['upcoming', 'past'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={phase === p}
              onClick={() => setPhase(p)}
              className={`h-full flex-1 rounded-[13px] font-outfit text-sm font-medium transition-colors ${
                phase === p ? 'bg-gradient-to-r from-brand-cyan to-brand-green text-black' : 'text-dash-text-quiet hover:text-white'
              }`}
            >
              {p === 'upcoming' ? 'Upcoming' : 'Past'}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search webinars"
          aria-label="Search webinars"
          className={`${inputCls} max-w-[320px]`}
        />
      </div>

      <ErrorBanner message={error} />

      {loading && items.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : items.length === 0 && !error ? (
        <EmptyState
          title={phase === 'upcoming' ? 'No upcoming webinars' : 'No past webinars yet'}
          body={
            debounced
              ? 'Nothing matches your search. Try different words.'
              : phase === 'upcoming'
                ? 'New sessions are announced here. Check back soon.'
                : 'Recordings and past sessions will show up here.'
          }
          action={canHost && phase === 'upcoming' ? <Link href="/host-webinar" className={primaryBtn}>Host the first one</Link> : undefined}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((w) => (
              <WebinarCard key={w.id} w={w} />
            ))}
          </div>
          {cursor && (
            <div className="mt-8 flex justify-center">
              <button type="button" disabled={loading} onClick={() => void load(cursor)} className={ghostBtn}>
                {loading ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )}

      {isSignedIn && <PeopleToConnect />}
    </PageShell>
  );
}
