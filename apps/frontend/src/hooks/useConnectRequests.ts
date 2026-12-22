'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ConnectRequestError,
  fetchConnectRequests,
  fetchConnections,
  respondToConnectRequest,
  sendConnectRequest,
  type ConnectRequestView,
} from '@/lib/peer-connect';

export type PeerConnectStatus = 'none' | 'pending_sent' | 'pending_received' | 'connected';

/**
 * One source of truth for the viewer's peer-connect state, shared by the
 * Connections page, the Connect page's Risers tab and the Feed sidebar:
 * incoming + sent pending requests, accepted connections, and the actions
 * (send / accept / decline). Everything goes through the existing
 * /api/peer-connect endpoints.
 */
export function useConnectRequests({ enabled = true }: { enabled?: boolean } = {}) {
  const [incoming, setIncoming] = useState<ConnectRequestView[]>([]);
  const [outgoing, setOutgoing] = useState<ConnectRequestView[]>([]);
  const [connected, setConnected] = useState<ConnectRequestView[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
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
    if (!enabled) return;
    const ac = new AbortController();
    void reload(ac.signal);
    return () => ac.abort();
  }, [enabled, reload]);

  const respond = useCallback(
    async (request: ConnectRequestView, decision: 'accept' | 'decline'): Promise<boolean> => {
      if (busyId) return false;
      setBusyId(request.id);
      setError(null);
      try {
        const updated = await respondToConnectRequest(request.id, decision);
        setIncoming((prev) => prev.filter((r) => r.id !== request.id));
        if (decision === 'accept') {
          // The response's other_user is the requester, same as the incoming row.
          setConnected((prev) => [{ ...updated, other_user: request.other_user }, ...prev]);
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.endsWith('_409') || msg.endsWith('_404')) {
          // Already handled on another tab/device, or withdrawn: show the real state.
          setError('This request was already handled. The list has been refreshed.');
          void reload();
        } else {
          setError(decision === 'accept' ? 'Could not accept the request. Please try again.' : 'Could not decline the request. Please try again.');
        }
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [busyId, reload],
  );

  /** Sends a request; if they had already asked us, the backend accepts both at once. */
  const connect = useCallback(
    async (userId: string): Promise<boolean> => {
      if (busyId) return false;
      setBusyId(userId);
      setError(null);
      try {
        await sendConnectRequest(userId);
        await reload();
        return true;
      } catch (err) {
        if (err instanceof ConnectRequestError && err.connectionStatus) {
          await reload(); // already pending/connected: refresh so the button shows the real state
          return false;
        }
        setError(err instanceof ConnectRequestError && err.message === 'previously_declined'
          ? 'This person declined an earlier request.'
          : 'Could not send the request. Please try again.');
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [busyId, reload],
  );

  const byUser = useMemo(() => {
    const m = new Map<string, { status: PeerConnectStatus; request: ConnectRequestView }>();
    for (const r of outgoing) m.set(r.other_user.id, { status: 'pending_sent', request: r });
    for (const r of incoming) m.set(r.other_user.id, { status: 'pending_received', request: r });
    for (const c of connected) m.set(c.other_user.id, { status: 'connected', request: c });
    return m;
  }, [incoming, outgoing, connected]);

  const statusFor = useCallback(
    (userId: string) => byUser.get(userId) ?? { status: 'none' as PeerConnectStatus, request: null },
    [byUser],
  );

  return { incoming, outgoing, connected, loading, error, busyId, reload, respond, connect, statusFor };
}

export type ConnectRequestsState = ReturnType<typeof useConnectRequests>;
