import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface ConnectRequestView {
  id:           string;
  status:       'pending' | 'accepted' | 'declined';
  created_at:   string;
  responded_at: string | null;
  other_user: {
    id:         string;
    name:       string;
    avatar_url: string | null;
  };
}

export interface SendConnectRequestResult {
  request:      ConnectRequestView;
  autoAccepted: boolean;
}

export interface PeerMessage {
  id:            string;
  connection_id: string;
  sender_id:     string;
  content:       string;
  sent_at:       string;
}

export interface PeerMessagesResponse {
  messages:   PeerMessage[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

/** A compatible Riser from GET /api/peer-connect/peers (scored by the peer-match service). */
export interface PeerCard {
  peer_id:          string;
  name:             string;
  avatar_url:       string | null;
  current_role:     string | null;
  current_company:  string | null;
  industry:         string | null;
  years_experience: string | null;
  match_score:      number | null;
}

export interface ListPeersResponse {
  peers:      PeerCard[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

const BASE = `${config.NEXT_PUBLIC_API_URL}/api/peer-connect`;

/** The one place people manage Riser connections: Connect > Risers, optionally on a sub-tab. */
export type RiserConnectView = 'discover' | 'requests' | 'sent' | 'connected';
export function riserConnectHref(view: RiserConnectView = 'discover'): string {
  return view === 'discover' ? '/connect-lifter?tab=risers' : `/connect-lifter?tab=risers&view=${view}`;
}

/** Messages, opened on one conversation when a connection id is given. */
export function messagesHref(connectionId?: string): string {
  return connectionId ? `/messages?c=${encodeURIComponent(connectionId)}` : '/messages';
}

/** Riser-only (403 riser_only for a Lifter-only account). */
export async function fetchPeers(
  query: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ListPeersResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 12));
  const res = await authedFetch(`${BASE}/peers?${params.toString()}`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`peers_${res.status}`);
  return res.json() as Promise<ListPeersResponse>;
}

/** Thrown for a non-2xx response. `connectionStatus` carries the existing
 * pair's status when the backend rejected the request as a duplicate
 * (already_connected's body includes it — see peer-connect.service.ts's
 * AlreadyConnectedError) — lets callers show "Requested"/"Connected" instead
 * of just failing silently. */
export class ConnectRequestError extends Error {
  constructor(message: string, public readonly connectionStatus?: 'pending' | 'accepted') {
    super(message);
  }
}

export async function sendConnectRequest(
  recipientId: string,
  signal?: AbortSignal,
): Promise<SendConnectRequestResult> {
  const res = await authedFetch(`${BASE}/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient_id: recipientId }),
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string; status?: string };
    const connectionStatus = j.status === 'pending' || j.status === 'accepted' ? j.status : undefined;
    throw new ConnectRequestError(j.error ?? `connect_request_${res.status}`, connectionStatus);
  }
  return res.json() as Promise<SendConnectRequestResult>;
}

export async function fetchConnectRequests(
  direction: 'incoming' | 'outgoing',
  signal?: AbortSignal,
): Promise<{ requests: ConnectRequestView[] }> {
  const res = await authedFetch(`${BASE}/requests?direction=${direction}`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`connect_requests_${res.status}`);
  return res.json() as Promise<{ requests: ConnectRequestView[] }>;
}

export async function respondToConnectRequest(
  id: string,
  decision: 'accept' | 'decline',
  signal?: AbortSignal,
): Promise<ConnectRequestView> {
  const res = await authedFetch(`${BASE}/requests/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`connect_request_respond_${res.status}`);
  return res.json() as Promise<ConnectRequestView>;
}

export async function fetchConnections(signal?: AbortSignal): Promise<{ connections: ConnectRequestView[] }> {
  const res = await authedFetch(`${BASE}/connections`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`connections_${res.status}`);
  return res.json() as Promise<{ connections: ConnectRequestView[] }>;
}

export async function fetchPeerMessages(
  connectionId: string,
  query: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<PeerMessagesResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 50));
  const res = await authedFetch(`${BASE}/connections/${connectionId}/messages?${params.toString()}`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('not_a_participant');
  if (res.status === 404) throw new Error('connection_not_found');
  if (!res.ok) throw new Error(`peer_messages_${res.status}`);
  return res.json() as Promise<PeerMessagesResponse>;
}

export async function sendPeerMessage(
  connectionId: string,
  content: string,
  signal?: AbortSignal,
): Promise<PeerMessage> {
  const res = await authedFetch(`${BASE}/connections/${connectionId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('not_a_participant');
  if (res.status === 409) throw new Error('connection_not_accepted');
  if (!res.ok) throw new Error(`peer_message_send_${res.status}`);
  return res.json() as Promise<PeerMessage>;
}
