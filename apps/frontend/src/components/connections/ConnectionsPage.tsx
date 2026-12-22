'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ErrorBanner, PageShell, ghostBtn, panelCls, primaryBtn } from '@/components/webinars/webinar-ui';
import { useConnectRequests } from '@/hooks/useConnectRequests';
import { ConnectedList, RequestsList, SentList } from './ConnectionLists';

export type ConnectionsTab = 'requests' | 'sent' | 'connected';

const TABS: { id: ConnectionsTab; label: string }[] = [
  { id: 'requests', label: 'Requests' },
  { id: 'sent', label: 'Sent' },
  { id: 'connected', label: 'Connected' },
];

/**
 * Connect requests hub: accept/decline incoming requests, see sent ones, and
 * jump to Messages for accepted connections. Uses the existing
 * /api/peer-connect endpoints; nothing new on the backend.
 */
export function ConnectionsPage({ initialTab = 'requests' }: { initialTab?: ConnectionsTab }) {
  const [tab, setTab] = useState<ConnectionsTab>(initialTab);
  const state = useConnectRequests();

  const counts: Record<ConnectionsTab, number> = {
    requests: state.incoming.length,
    sent: state.outgoing.length,
    connected: state.connected.length,
  };

  return (
    <PageShell>
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Connections</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-base">Respond to connect requests and reach your connections.</p>
        </div>
        <div className="flex gap-3">
          <Link href="/messages" className={ghostBtn}>Messages</Link>
          <Link href="/connect-lifter?tab=risers" className={primaryBtn}>Find people</Link>
        </div>
      </header>

      <div role="tablist" className="mb-6 flex h-[46px] w-full max-w-[420px] items-center rounded-[18px] bg-elevated/75 p-1.5 shadow-[inset_0_0_8px_rgba(255,255,255,0.16),inset_0_0_0_1px_rgba(255,255,255,0.28)] backdrop-blur-md">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-full flex-1 rounded-[13px] font-outfit text-sm font-medium transition-colors ${tab === t.id ? 'bg-gradient-to-r from-brand-cyan to-brand-green text-black' : 'text-dash-text-quiet hover:text-white'}`}
          >
            {t.label}
            {!state.loading && counts[t.id] > 0 && <span className="ml-1.5 opacity-80">({counts[t.id]})</span>}
          </button>
        ))}
      </div>

      <div className="mb-4">
        <ErrorBanner message={state.error} />
      </div>

      {state.loading ? (
        <div className={`${panelCls} h-[180px] animate-pulse`} />
      ) : tab === 'requests' ? (
        <RequestsList state={state} />
      ) : tab === 'sent' ? (
        <SentList state={state} />
      ) : (
        <ConnectedList state={state} />
      )}
    </PageShell>
  );
}
