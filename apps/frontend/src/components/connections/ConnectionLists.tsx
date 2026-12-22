'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { panelCls } from '@/components/webinars/webinar-ui';
import type { ConnectRequestsState } from '@/hooks/useConnectRequests';
import { messagesHref, type ConnectRequestView } from '@/lib/peer-connect';

export const smallPrimary =
  'inline-flex h-[34px] min-w-[84px] items-center justify-center rounded-[9px] bg-auth-btn px-4 font-outfit text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
export const smallGhost =
  'inline-flex h-[34px] min-w-[84px] items-center justify-center rounded-[9px] border border-dash-input-border px-4 font-outfit text-xs font-medium text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-50';

export function sinceLabel(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Case-insensitive match of a search query against any of the given fields. */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => f?.toLowerCase().includes(q));
}

export function PersonRow({
  name,
  avatarUrl,
  meta,
  actions,
}: {
  name: string;
  avatarUrl: string | null;
  meta: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-4 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} src={avatarUrl ?? undefined} size="md" className="shrink-0 ring-1 ring-accent-cyan/70" />
        <div className="min-w-0">
          <p className="truncate font-outfit text-sm font-medium text-white">{name}</p>
          <div className="font-outfit text-xs text-dash-text-faint">{meta}</div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </li>
  );
}

/** Accept / Decline buttons for one incoming request. */
export function RespondButtons({ state, request }: { state: ConnectRequestsState; request: ConnectRequestView }) {
  const busy = state.busyId !== null;
  return (
    <>
      <button type="button" className={smallGhost} disabled={busy} onClick={() => void state.respond(request, 'decline')}>
        Decline
      </button>
      <button type="button" className={smallPrimary} disabled={busy} onClick={() => void state.respond(request, 'accept')}>
        {state.busyId === request.id ? 'Saving…' : 'Accept'}
      </button>
    </>
  );
}

export function MessageButton({ connection }: { connection: ConnectRequestView }) {
  return (
    <Link href={messagesHref(connection.id)} className={smallPrimary}>
      Message
    </Link>
  );
}

export function ListEmpty({ title, body }: { title: string; body: string }) {
  return (
    <div className={`${panelCls} flex flex-col items-center px-6 py-14 text-center`}>
      <p className="font-outfit text-lg font-semibold text-white">{title}</p>
      <p className="mt-1 max-w-[420px] font-outfit text-sm text-dash-text-quiet">{body}</p>
    </div>
  );
}

const noMatch = <ListEmpty title="No one matches your search" body="Try a different name." />;

export function RequestsList({ state, query = '' }: { state: ConnectRequestsState; query?: string }) {
  if (state.incoming.length === 0) {
    return <ListEmpty title="No pending requests" body="When someone sends you a connect request, it shows up here for you to accept or decline." />;
  }
  const rows = state.incoming.filter((r) => matchesQuery(query, r.other_user.name));
  if (rows.length === 0) return noMatch;
  return (
    <ul className={panelCls}>
      {rows.map((r) => (
        <PersonRow
          key={r.id}
          name={r.other_user.name}
          avatarUrl={r.other_user.avatar_url}
          meta={`Sent you a request · ${sinceLabel(r.created_at)}`}
          actions={<RespondButtons state={state} request={r} />}
        />
      ))}
    </ul>
  );
}

export function SentList({ state, query = '' }: { state: ConnectRequestsState; query?: string }) {
  if (state.outgoing.length === 0) {
    return <ListEmpty title="No sent requests waiting" body="Requests you send stay here until the other person responds." />;
  }
  const rows = state.outgoing.filter((r) => matchesQuery(query, r.other_user.name));
  if (rows.length === 0) return noMatch;
  return (
    <ul className={panelCls}>
      {rows.map((r) => (
        <PersonRow
          key={r.id}
          name={r.other_user.name}
          avatarUrl={r.other_user.avatar_url}
          meta={`Requested ${sinceLabel(r.created_at)}`}
          actions={<span className="font-outfit text-xs text-dash-text-quiet">Pending</span>}
        />
      ))}
    </ul>
  );
}

export function ConnectedList({ state, query = '' }: { state: ConnectRequestsState; query?: string }) {
  if (state.connected.length === 0) {
    return <ListEmpty title="No connections yet" body="Accepted requests appear here, and you can message your connections." />;
  }
  const rows = state.connected.filter((c) => matchesQuery(query, c.other_user.name));
  if (rows.length === 0) return noMatch;
  return (
    <ul className={panelCls}>
      {rows.map((c) => (
        <PersonRow
          key={c.id}
          name={c.other_user.name}
          avatarUrl={c.other_user.avatar_url}
          meta={c.responded_at ? `Connected ${sinceLabel(c.responded_at)}` : 'Connected'}
          actions={<MessageButton connection={c} />}
        />
      ))}
    </ul>
  );
}
