'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchHostPermission, listMyWebinars, webinarErrorMessage, type WebinarView } from '@/lib/webinar-api';
import { CardSkeleton, EmptyState, ErrorBanner, PageShell, WebinarCard, primaryBtn, ghostBtn } from './webinar-ui';

type Tab = 'registered' | 'hosting';

export function MyWebinarsPage() {
  const [tab, setTab] = useState<Tab>('registered');
  const [canHost, setCanHost] = useState(false);
  const [items, setItems] = useState<WebinarView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchHostPermission()
      .then((p) => alive && setCanHost(p.can_host))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const switchTab = (t: Tab) => {
    if (t === tab) return;
    setTab(t);
    setLoading(true);
    setError(null);
  };

  useEffect(() => {
    let alive = true;
    listMyWebinars(tab)
      .then((r) => alive && setItems(r.items))
      .catch((err) => alive && setError(webinarErrorMessage(err, 'Could not load your webinars.')))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tab]);

  return (
    <PageShell>
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My webinars</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-base">Sessions you registered for{canHost ? ' and sessions you host' : ''}.</p>
        </div>
        <div className="flex gap-3">
          <Link href="/webinars" className={ghostBtn}>Browse webinars</Link>
          {canHost && <Link href="/host-webinar" className={primaryBtn}>Host a webinar</Link>}
        </div>
      </header>

      <div role="tablist" className="mb-6 flex h-[46px] w-full max-w-[300px] items-center rounded-[18px] bg-elevated/75 p-1.5 shadow-[inset_0_0_8px_rgba(255,255,255,0.16),inset_0_0_0_1px_rgba(255,255,255,0.28)] backdrop-blur-md">
        {(['registered', ...(canHost ? (['hosting'] as const) : [])] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => switchTab(t)}
            className={`h-full flex-1 rounded-[13px] font-outfit text-sm font-medium transition-colors ${tab === t ? 'bg-gradient-to-r from-brand-cyan to-brand-green text-black' : 'text-dash-text-quiet hover:text-white'}`}
          >
            {t === 'registered' ? 'Registered' : 'Hosting'}
          </button>
        ))}
      </div>

      <ErrorBanner message={error} />
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 2 }).map((_, i) => <CardSkeleton key={i} />)}</div>
      ) : items.length === 0 && !error ? (
        <EmptyState
          title={tab === 'registered' ? 'You have not registered for any webinar yet' : 'You are not hosting any webinar yet'}
          body={tab === 'registered' ? 'Find a session that fits your goals and save your seat.' : 'Share what you know with the Lyftrr community. It takes a few minutes.'}
          action={tab === 'registered' ? <Link href="/webinars" className={primaryBtn}>Browse webinars</Link> : <Link href="/host-webinar" className={primaryBtn}>Host a webinar</Link>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((w) => (
            <WebinarCard key={w.id} w={w} hostView={tab === 'hosting'} />
          ))}
        </div>
      )}
    </PageShell>
  );
}
