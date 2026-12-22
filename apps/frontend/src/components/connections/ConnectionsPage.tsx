'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState, ErrorBanner, PageShell, ghostBtn, panelCls, primaryBtn } from '@/components/webinars/webinar-ui';
import {
  fetchConnectRequests,
  fetchConnections,
  respondToConnectRequest,
  type ConnectRequestView,
} from '@/lib/peer-connect';

export type ConnectionsTab = 'requests' | 'sent' | 'connected';

const TABS: { id: ConnectionsTab; label: string }[] = [
  { id: 'requests', label: 'Requests' },
  { id: 'sent', label: 'Sent' },
  { id: 'connected', label: 'Connected' },
];

const smallPrimary =
  'inline-flex h-[34px] min-w-[84px] items-center justify-center rounded-[9px] bg-auth-btn px-4 font-outfit text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
const smallGhost =
  'inline-flex h-[34px] min-w-[84px] items-center justify-center rounded-[9px] border border-dash-input-border px-4 font-outfit text-xs font-medium text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-50';

function sinceLabel(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function PersonRow({ person, meta, actions }: { person: ConnectRequestView['other_user']; meta: string; actions: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-4 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={person.name} src={person.avatar_url ?? undefined} size="md" className="shrink-0 ring-1 ring-accent-cyan/70" />
        <div className="min-w-0">
          <p className="truncate font-outfit text-sm font-medium text-white">{person.name}</p>
          <p className="font-outfit text-xs text-dash-text-faint">{meta}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </li>
  );
}

/**
 * Connect requests hub: accept/decline incoming requests, see sent ones, and
 * jump to Messages for accepted connections. Uses the existing
 * /api/peer-connect endpoints; nothing new on the backend.
 */
export function ConnectionsPage({ initialTab = 'requests' }: { initialTab?: ConnectionsTab }) {
  const [tab, setTab] = useState<ConnectionsTab>(initialTab);
  const [incoming, setIncoming] = useState<ConnectRequestView[]>([]);
  const [outgoing, setOutgoing] = useState<ConnectRequestView[]>([]);
  const [connected, setConnected] = useState<ConnectRequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      const [inc, out, con] = await Promise.all([
        fetchConnectRequests('incoming', signal),
        fetchConnectRequests('outgoing', signal),
        fetchConnections(signal),
      ]);
      if (signal?.aborted) return;
      setIncoming(inc.requests);
      setOutgoing(out.requests);
      setConnected(con.connections);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      setError('Could not load your connections. Please try again.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  const respond = async (request: ConnectRequestView, decision: 'accept' | 'decline') => {
    if (busyId) return;
    setBusyId(request.id);
    setError(null);
    try {
      const updated = await respondToConnectRequest(request.id, decision);
      setIncoming((prev) => prev.filter((r) => r.id !== request.id));
      if (decision === 'accept') {
        // The response's other_user is the requester, same as the incoming row.
        setConnected((prev) => [{ ...updated, other_user: request.other_user }, ...prev]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.endsWith('_409') || msg.endsWith('_404')) {
        // Already handled elsewhere (other tab/device) or withdrawn: refresh to show the real state.
        setError('This request was already handled. The list has been refreshed.');
        void load();
      } else {
        setError(decision === 'accept' ? 'Could not accept the request. Please try again.' : 'Could not decline the request. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const counts: Record<ConnectionsTab, number> = {
    requests: incoming.length,
    sent: outgoing.length,
    connected: connected.length,
  };

  const renderList = () => {
    if (tab === 'requests') {
      if (incoming.length === 0) {
        return (
          <EmptyState
            title="No pending requests"
            body="When someone sends you a connect request, it shows up here for you to accept or decline."
            action={<Link href="/connect-lifter" className={primaryBtn}>Find people to connect with</Link>}
          />
        );
      }
      return (
        <ul className={panelCls}>
          {incoming.map((r) => (
            <PersonRow
              key={r.id}
              person={r.other_user}
              meta={`Sent you a request · ${sinceLabel(r.created_at)}`}
              actions={
                <>
                  <button type="button" className={smallGhost} disabled={busyId !== null} onClick={() => void respond(r, 'decline')}>
                    Decline
                  </button>
                  <button type="button" className={smallPrimary} disabled={busyId !== null} onClick={() => void respond(r, 'accept')}>
                    {busyId === r.id ? 'Saving…' : 'Accept'}
                  </button>
                </>
              }
            />
          ))}
        </ul>
      );
    }

    if (tab === 'sent') {
      if (outgoing.length === 0) {
        return (
          <EmptyState
            title="No sent requests waiting"
            body="Requests you send stay here until the other person responds."
            action={<Link href="/connect-lifter" className={primaryBtn}>Find people to connect with</Link>}
          />
        );
      }
      return (
        <ul className={panelCls}>
          {outgoing.map((r) => (
            <PersonRow
              key={r.id}
              person={r.other_user}
              meta={`Requested ${sinceLabel(r.created_at)}`}
              actions={<span className="font-outfit text-xs text-dash-text-quiet">Pending</span>}
            />
          ))}
        </ul>
      );
    }

    if (connected.length === 0) {
      return (
        <EmptyState
          title="No connections yet"
          body="Accepted requests appear here, and you can message your connections."
          action={<Link href="/connect-lifter" className={primaryBtn}>Find people to connect with</Link>}
        />
      );
    }
    return (
      <ul className={panelCls}>
        {connected.map((c) => (
          <PersonRow
            key={c.id}
            person={c.other_user}
            meta={c.responded_at ? `Connected ${sinceLabel(c.responded_at)}` : 'Connected'}
            actions={
              <Link href={`/messages?c=${encodeURIComponent(c.id)}`} className={smallPrimary}>
                Message
              </Link>
            }
          />
        ))}
      </ul>
    );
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
          <Link href="/connect-lifter" className={primaryBtn}>Find people</Link>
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
            {!loading && counts[t.id] > 0 && <span className="ml-1.5 opacity-80">({counts[t.id]})</span>}
          </button>
        ))}
      </div>

      <div className="mb-4">
        <ErrorBanner message={error} />
      </div>

      {loading ? <div className={`${panelCls} h-[180px] animate-pulse`} /> : renderList()}
    </PageShell>
  );
}
