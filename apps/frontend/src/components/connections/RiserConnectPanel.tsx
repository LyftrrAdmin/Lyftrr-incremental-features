'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ErrorBanner, panelCls } from '@/components/webinars/webinar-ui';
import { useConnectRequests } from '@/hooks/useConnectRequests';
import { fetchPeers, type PeerCard } from '@/lib/peer-connect';
import {
  ConnectedList,
  PersonRow,
  RequestsList,
  RespondButtons,
  SentList,
  messageHref,
  smallPrimary,
} from './ConnectionLists';

type SubTab = 'discover' | 'requests' | 'sent' | 'connected';

const PAGE_SIZE = 12;

function peerMeta(p: PeerCard): string {
  const parts = [p.current_role && p.current_company ? `${p.current_role} at ${p.current_company}` : p.current_role || p.current_company];
  if (p.match_score != null) parts.push(`${p.match_score}% Match`);
  return parts.filter(Boolean).join(' · ');
}

/**
 * Connect page, Risers tab, for Riser viewers: discover compatible Risers
 * (peer-match scores) and manage requests and connections in one place.
 */
export function RiserConnectPanel({ initialSubTab = 'discover' }: { initialSubTab?: SubTab }) {
  const state = useConnectRequests();
  const [sub, setSub] = useState<SubTab>(initialSubTab);
  const [peers, setPeers] = useState<PeerCard[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [peersLoading, setPeersLoading] = useState(true);
  const [peersError, setPeersError] = useState<string | null>(null);

  // Loading/error are reset here (not inside the effect) so a page change renders the skeleton once.
  const goToPage = (next: number) => {
    setPeersLoading(true);
    setPeersError(null);
    setPage(next);
  };

  useEffect(() => {
    const ac = new AbortController();
    fetchPeers({ page, limit: PAGE_SIZE }, ac.signal)
      .then((r) => {
        if (ac.signal.aborted) return;
        setPeers(r.peers);
        setTotalPages(Math.max(1, r.totalPages));
      })
      .catch(() => {
        if (!ac.signal.aborted) setPeersError('Could not load Risers to connect with.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setPeersLoading(false);
      });
    return () => ac.abort();
  }, [page]);

  const tabs: { id: SubTab; label: string; count: number }[] = [
    { id: 'discover', label: 'Discover', count: 0 },
    { id: 'requests', label: 'Requests', count: state.incoming.length },
    { id: 'sent', label: 'Sent', count: state.outgoing.length },
    { id: 'connected', label: 'Connected', count: state.connected.length },
  ];

  const peerAction = (p: PeerCard) => {
    const { status, request } = state.statusFor(p.peer_id);
    if (status === 'connected' && request) {
      return <Link href={messageHref(request)} className={smallPrimary}>Message</Link>;
    }
    if (status === 'pending_received' && request) {
      return <RespondButtons state={state} request={request} />;
    }
    if (status === 'pending_sent') {
      return <span className="font-outfit text-xs text-dash-text-quiet">Pending</span>;
    }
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
      return (
        <div className={`${panelCls} flex flex-col items-center px-6 py-16 text-center`}>
          <p className="font-outfit text-lg font-semibold text-white">No matching Risers yet</p>
          <p className="mt-1 max-w-[420px] font-outfit text-sm text-dash-text-quiet">
            Matches are based on your role, skills and goals. Check back as more Risers join.
          </p>
        </div>
      );
    }
    return (
      <>
        <ul className={panelCls}>
          {peers.map((p) => (
            <PersonRow key={p.peer_id} name={p.name} avatarUrl={p.avatar_url} meta={peerMeta(p)} actions={peerAction(p)} />
          ))}
        </ul>
        {totalPages > 1 && (
          <div className="mt-5 flex items-center justify-center gap-3 font-outfit text-sm text-dash-text-quiet">
            <button type="button" className="rounded-lg border border-dash-card-border px-3 py-1.5 disabled:opacity-40" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button type="button" className="rounded-lg border border-dash-card-border px-3 py-1.5 disabled:opacity-40" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}>
              Next
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <div>
      <div role="tablist" aria-label="Risers" className="mb-5 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={sub === t.id}
            onClick={() => setSub(t.id)}
            className={`h-[36px] rounded-full px-4 font-outfit text-sm font-medium transition-colors ${
              sub === t.id ? 'brand-gradient-bg text-white' : 'border border-dash-card-border text-dash-tab-inactive-text hover:text-white'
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

      {sub === 'discover' ? (
        renderDiscover()
      ) : state.loading ? (
        <div className={`${panelCls} h-[180px] animate-pulse`} />
      ) : sub === 'requests' ? (
        <RequestsList state={state} findPeopleHref="/connect-lifter?tab=risers" />
      ) : sub === 'sent' ? (
        <SentList state={state} findPeopleHref="/connect-lifter?tab=risers" />
      ) : (
        <ConnectedList state={state} findPeopleHref="/connect-lifter?tab=risers" />
      )}
    </div>
  );
}
