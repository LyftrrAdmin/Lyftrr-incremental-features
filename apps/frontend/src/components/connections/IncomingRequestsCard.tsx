'use client';

import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { useConnectRequests } from '@/hooks/useConnectRequests';
import { riserConnectHref } from '@/lib/peer-connect';

const MAX_SHOWN = 3;

const btn =
  'inline-flex h-[28px] items-center justify-center rounded-[7px] px-3 font-outfit text-xs font-normal transition-opacity hover:opacity-90 disabled:opacity-50';

/**
 * Feed right column: pending connect requests with inline Accept / Decline.
 * Renders nothing when there are none (or while loading), so the column
 * looks unchanged for most people.
 */
export function IncomingRequestsCard() {
  const state = useConnectRequests();
  if (state.loading || state.incoming.length === 0) return null;

  const shown = state.incoming.slice(0, MAX_SHOWN);
  const busy = state.busyId !== null;

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/[0.08] bg-dash-panel-bg/85 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] backdrop-blur-sm">
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-feeds-header-band-bg/90 p-5">
        <h2 className="font-outfit text-[16px] font-normal text-auth-text">
          Connection requests <span className="text-dash-text-quiet">({state.incoming.length})</span>
        </h2>
        <Link href={riserConnectHref('requests')} className="font-outfit text-xs text-dash-link-teal hover:text-white">
          See all
        </Link>
      </div>
      <div className="px-5 py-2">
        {state.error && <p className="py-2 font-outfit text-xs text-dash-badge-red">{state.error}</p>}
        {shown.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 border-b border-feeds-divider/40 py-3.5 last:border-b-0">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={r.other_user.name} src={r.other_user.avatar_url ?? undefined} size="md" className="shrink-0 ring-1 ring-accent-cyan/70" />
              <p className="truncate font-outfit text-sm text-auth-text">{r.other_user.name}</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void state.respond(r, 'decline')}
                className={`${btn} border border-dash-input-border text-dash-text-body`}
                aria-label={`Decline ${r.other_user.name}`}
              >
                Decline
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void state.respond(r, 'accept')}
                className={`${btn} bg-auth-btn text-white`}
                aria-label={`Accept ${r.other_user.name}`}
              >
                {state.busyId === r.id ? '…' : 'Accept'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
