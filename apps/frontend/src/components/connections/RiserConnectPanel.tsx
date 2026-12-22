'use client';

import { useEffect, useMemo, useState } from 'react';
import { ErrorBanner, panelCls } from '@/components/webinars/webinar-ui';
import { useConnectRequests } from '@/hooks/useConnectRequests';
import { fetchPeers, type PeerCard, type RiserConnectView } from '@/lib/peer-connect';
import {
  ConnectedList,
  ListEmpty,
  MessageButton,
  PersonRow,
  RequestsList,
  RespondButtons,
  SentList,
  matchesQuery,
  smallPrimary,
} from './ConnectionLists';

// The peers endpoint is scored but has no text search, so one page of up to
// 100 (its max) is loaded and searched/paged here.
const FETCH_LIMIT = 100;
const PAGE_SIZE = 12;

function peerMeta(p: PeerCard): string {
  const parts = [p.current_role && p.current_company ? `${p.current_role} at ${p.current_company}` : p.current_role || p.current_company];
  if (p.match_score != null) parts.push(`${p.match_score}% Match`);
  return parts.filter(Boolean).join(' · ');
}

function SearchIcon() {
  return (
    <svg className="h-5 w-5 shrink-0 text-dash-placeholder" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
    </svg>
  );
}

/**
 * Connect page, Risers tab, for Riser viewers: the one place to discover
 * compatible Risers and manage requests and connections.
 */
export function RiserConnectPanel({ initialView = 'discover' }: { initialView?: RiserConnectView }) {
  const state = useConnectRequests();
  const [view, setView] = useState<RiserConnectView>(initialView);
  const [query, setQuery] = useState('');
  const [peers, setPeers] = useState<PeerCard[]>([]);
  const [page, setPage] = useState(1);
  const [peersLoading, setPeersLoading] = useState(true);
  const [peersError, setPeersError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetchPeers({ page: 1, limit: FETCH_LIMIT }, ac.signal)
      .then((r) => {
        if (!ac.signal.aborted) setPeers(r.peers);
      })
      .catch(() => {
        if (!ac.signal.aborted) setPeersError('Could not load Risers to connect with.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setPeersLoading(false);
      });
    return () => ac.abort();
  }, []);

  const filteredPeers = useMemo(
    () => peers.filter((p) => matchesQuery(query, p.name, p.current_role, p.current_company, p.industry)),
    [peers, query],
  );
  const totalPages = Math.max(1, Math.ceil(filteredPeers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagePeers = filteredPeers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const tabs: { id: RiserConnectView; label: string; count: number }[] = [
    { id: 'discover', label: 'Discover', count: 0 },
    { id: 'requests', label: 'Requests', count: state.incoming.length },
    { id: 'sent', label: 'Sent', count: state.outgoing.length },
    { id: 'connected', label: 'Connected', count: state.connected.length },
  ];

  const peerAction = (p: PeerCard) => {
    const { status, request } = state.statusFor(p.peer_id);
    if (status === 'connected' && request) return <MessageButton connection={request} />;
    if (status === 'pending_received' && request) return <RespondButtons state={state} request={request} />;
    if (status === 'pending_sent') return <span className="font-outfit text-xs text-dash-text-quiet">Pending</span>;
    return (
      <button type="button" className={smallPrimary} disabled={state.busyId !== null} onClick={() => void state.connect(p.peer_id)}>
        {state.busyId === p.peer_id ? 'Sending…' : '+Connect'}
      </button>
    );
  };

  const renderDiscover = () => {
    if (peersLoading || state.loading) return <div className={`${panelCls} h-[180px] animate-pulse`} />;
    if (peersError) return <ErrorBanner message={peersError} />;
    if (peers.length === 0) {
      return <ListEmpty title="No matching Risers yet" body="Matches are based on your role, skills and goals. Check back as more Risers join." />;
    }
    if (filteredPeers.length === 0) return <ListEmpty title="No one matches your search" body="Try a different name, role or company." />;
    return (
      <>
        <ul className={panelCls}>
          {pagePeers.map((p) => (
            <PersonRow key={p.peer_id} name={p.name} avatarUrl={p.avatar_url} meta={peerMeta(p)} actions={peerAction(p)} />
          ))}
        </ul>
        {totalPages > 1 && (
          <div className="mt-5 flex items-center justify-center gap-3 font-outfit text-sm text-dash-text-quiet">
            <button type="button" className="rounded-lg border border-dash-card-border px-3 py-1.5 disabled:opacity-40" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
              Previous
            </button>
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <button type="button" className="rounded-lg border border-dash-card-border px-3 py-1.5 disabled:opacity-40" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
              Next
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <div>
      <div className="mb-5 flex h-[60px] items-center gap-3 rounded-[12px] border border-dash-input-border bg-dash-input-bg px-5">
        <SearchIcon />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder={view === 'discover' ? 'Search Risers by name, role, company or industry...' : 'Search by name...'}
          aria-label="Search Risers"
          className="h-full flex-1 border-0 bg-transparent font-outfit text-[16px] text-auth-text outline-none placeholder:text-dash-placeholder focus:ring-0"
        />
      </div>

      <div role="tablist" aria-label="Risers" className="mb-5 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={view === t.id}
            onClick={() => setView(t.id)}
            className={`h-[36px] rounded-full px-4 font-outfit text-sm font-medium transition-colors ${
              view === t.id ? 'brand-gradient-bg text-white' : 'border border-dash-card-border text-dash-tab-inactive-text hover:text-white'
            }`}
          >
            {t.label}
            {!state.loading && t.count > 0 && <span className="ml-1.5 opacity-80">({t.count})</span>}
          </button>
        ))}
      </div>

      {state.error && (
        <div className="mb-4">
          <ErrorBanner message={state.error} />
        </div>
      )}

      {view === 'discover' ? (
        renderDiscover()
      ) : state.loading ? (
        <div className={`${panelCls} h-[180px] animate-pulse`} />
      ) : view === 'requests' ? (
        <RequestsList state={state} query={query} />
      ) : view === 'sent' ? (
        <SentList state={state} query={query} />
      ) : (
        <ConnectedList state={state} query={query} />
      )}
    </div>
  );
}
