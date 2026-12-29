'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { humanizeTag } from '@/lib/connect';
import { ConnectRequestError, riserConnectHref, sendConnectRequest } from '@/lib/peer-connect';
import { fetchWebinarPeople, type NetworkPerson, type WebinarPeople } from '@/lib/webinar-api';
import { panelCls } from './webinar-ui';

/** Two full rows of two on phones; on wide screens the fourth is hidden so one row of three shows. */
const INITIAL_SHOWN = 4;
const WIDE_COLUMNS = 3;

type Status = NetworkPerson['connect_status'] | 'connected';
type ConnectState = { status: Status; busy: boolean; error: string | null };

const RELATION_LABEL: Record<NonNullable<NetworkPerson['webinar']>['kind'], string> = {
  registered_for_yours: 'Registered for your webinar',
  your_host: 'Hosts a webinar you registered for',
  co_attendee: 'Also registered for',
  upcoming_host: 'Hosting',
};

/** Phone cards are half a screen wide: one short reason, the rest is in View Profile. */
const SHORT_RELATION_LABEL: typeof RELATION_LABEL = {
  registered_for_yours: 'In your webinar',
  your_host: 'Your webinar host',
  co_attendee: 'Same webinar',
  upcoming_host: 'Webinar host',
};

function shortReason(p: NetworkPerson): string | null {
  if (p.webinar) return SHORT_RELATION_LABEL[p.webinar.kind];
  const n = p.shared_skills.length;
  if (n > 0) return `${n} shared ${n === 1 ? 'skill' : 'skills'}`;
  return p.same_industry ? 'Same industry' : null;
}

export function occupationOf(p: Pick<NetworkPerson, 'current_role' | 'current_company'>): string {
  return [p.current_role, p.current_company].filter(Boolean).join(', ') || 'Occupation not added yet';
}

function backgroundOf(p: NetworkPerson): string {
  return [p.industry ? humanizeTag(p.industry) : null, p.years_experience ? `${p.years_experience} yrs experience` : null]
    .filter(Boolean)
    .join(' · ');
}

const connectionsLabel = (n: number) => `${n > 500 ? '500+' : n} ${n === 1 ? 'Connection' : 'Connections'}`;

const outlineBtn =
  'inline-flex h-[36px] sm:h-[44px] items-center justify-center rounded-[10px] border border-brand-cyan/50 bg-white/[0.06] px-2 font-outfit text-xs sm:px-3 sm:text-sm text-dash-text-body transition-colors hover:border-brand-cyan';
const fillBtn =
  'inline-flex h-[36px] sm:h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-2 font-outfit text-xs sm:px-3 sm:text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60';

function RingAvatar({ person }: { person: NetworkPerson }) {
  return (
    <div className="brand-gradient-bg shrink-0 rounded-full p-[2px]">
      <div className="rounded-full bg-dash-panel-bg p-[2px]">
        <Avatar name={person.name} src={person.avatar_url ?? undefined} size="lg" className="h-[52px]! w-[52px]! text-sm! sm:h-[76px]! sm:w-[76px]! sm:text-xl!" />
      </div>
    </div>
  );
}

function ConnectionsBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-[7px] bg-auth-btn/70 px-2 py-1 font-outfit text-[11px] text-dash-text-body sm:gap-1.5 sm:px-2.5 sm:text-xs">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-brand-cyan" fill="currentColor" aria-hidden>
        <circle cx="8" cy="5" r="3" />
        <path d="M2.5 14a5.5 4.5 0 0 1 11 0Z" />
      </svg>
      {connectionsLabel(count)}
    </span>
  );
}

function JourneyBar({ score }: { score: number }) {
  return (
    <div>
      <p className="font-outfit text-[11px] text-auth-text sm:text-[13px]">{score}% Similar Journey</p>
      <div
        role="progressbar"
        aria-label="Similar journey"
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-[7px] overflow-hidden rounded-full bg-white/10"
      >
        <div className="brand-gradient-bg h-full rounded-full" style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function Reasons({ person }: { person: NetworkPerson }) {
  const { webinar, shared_skills: shared } = person;
  if (!webinar && shared.length === 0 && !person.shared_target_role && !person.same_industry) return null;
  return (
    <div className="mt-3 space-y-1 font-outfit text-xs text-dash-text-quiet">
      {webinar && (
        <p className="line-clamp-2">
          {RELATION_LABEL[webinar.kind]}:{' '}
          {webinar.webinar_slug ? (
            <Link href={`/webinars/${webinar.webinar_slug}`} className="text-brand-cyan hover:underline">
              {webinar.webinar_title}
            </Link>
          ) : (
            webinar.webinar_title
          )}
        </p>
      )}
      {person.shared_target_role && <p>Also aiming for {person.shared_target_role}</p>}
      {shared.length > 0 && (
        <p className="line-clamp-2">
          {shared.length} shared {shared.length === 1 ? 'skill' : 'skills'}: {shared.slice(0, 3).map(humanizeTag).join(', ')}
        </p>
      )}
      {person.same_industry && <p>Works in your industry</p>}
    </div>
  );
}

function ConnectButton({ person, state, onConnect }: { person: NetworkPerson; state: ConnectState; onConnect: () => void }) {
  if (state.status === 'pending_received') {
    return (
      <Link href={riserConnectHref('requests')} className={fillBtn}>
        Respond
      </Link>
    );
  }
  const label = state.status === 'connected' ? 'Connected' : state.status === 'pending_sent' ? 'Pending' : state.busy ? 'Sending…' : '+ Connect';
  return (
    <button
      type="button"
      className={fillBtn}
      disabled={state.busy || state.status !== 'none'}
      onClick={onConnect}
      aria-label={state.status === 'none' ? `Connect with ${person.name}` : undefined}
    >
      {label}
    </button>
  );
}

interface CardProps {
  person: NetworkPerson;
  state: ConnectState;
  onConnect: () => void;
  onView: () => void;
}

export function PersonCard({ person, state, onConnect, onView }: CardProps) {
  const background = backgroundOf(person);
  const reason = shortReason(person);
  return (
    <article className={`${panelCls} flex h-full min-w-0 flex-col p-3 sm:p-5`} aria-label={person.name}>
      <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:gap-4 sm:text-left">
        <RingAvatar person={person} />
        <div className="w-full min-w-0">
          <h3 className="break-words font-outfit text-sm font-medium leading-snug text-white sm:text-lg">{person.name}</h3>
          <p className="line-clamp-2 min-h-8 break-words font-outfit text-xs text-dash-text-quiet sm:line-clamp-none sm:min-h-0 sm:text-sm">{occupationOf(person)}</p>
          {background && <p className="hidden font-outfit text-xs text-dash-text-quiet sm:block">{background}</p>}
          <div className="mt-2">
            <ConnectionsBadge count={person.connections_count} />
          </div>
        </div>
      </div>

      <div className="mt-3 text-center sm:mt-4 sm:text-left">
        <JourneyBar score={person.match_score} />
      </div>
      {reason && <p className="mt-2 text-center font-outfit text-[11px] text-dash-text-quiet sm:hidden">{reason}</p>}
      <div className="hidden sm:block">
        <Reasons person={person} />
      </div>

      <div className="mt-auto pt-3 sm:pt-4">
        <div className={`grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:gap-3 sm:pt-4 ${person.can_connect ? 'sm:grid-cols-2' : ''}`}>
          <button type="button" className={outlineBtn} onClick={onView}>
            View Profile
          </button>
          {person.can_connect && <ConnectButton person={person} state={state} onConnect={onConnect} />}
        </div>
      </div>
      {state.error && (
        <p role="alert" className="mt-2 text-center font-outfit text-[11px] text-dash-badge-red sm:text-left sm:text-xs">
          {state.error}
        </p>
      )}
    </article>
  );
}

/** Full details in place. Rendered on <body> so it sits above the sticky top bar. */
function ProfileDialog({ person, state, onConnect, onClose }: Omit<CardProps, 'onView'> & { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const background = backgroundOf(person);
  const shared = new Set(person.shared_skills);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Profile of ${person.name}`}
        className="max-h-[85vh] w-full max-w-[520px] overflow-y-auto rounded-[24px] border border-white/10 bg-dash-panel-bg p-6 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <RingAvatar person={person} />
          <div className="min-w-0 flex-1">
            <h2 className="break-words font-outfit text-xl font-semibold text-white">{person.name}</h2>
            <p className="break-words font-outfit text-sm text-dash-text-body">{occupationOf(person)}</p>
            {background && <p className="font-outfit text-xs text-dash-text-quiet">{background}</p>}
            <div className="mt-2">
              <ConnectionsBadge count={person.connections_count} />
            </div>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close profile" className="font-outfit text-2xl leading-none text-dash-text-quiet hover:text-white">
            ×
          </button>
        </div>

        <div className="mt-5">
          <JourneyBar score={person.match_score} />
        </div>
        <Reasons person={person} />

        {person.bio && (
          <section className="mt-5">
            <h3 className="font-outfit text-sm font-medium text-white">About</h3>
            <p className="mt-1 whitespace-pre-line break-words font-outfit text-sm text-dash-text-quiet">{person.bio}</p>
          </section>
        )}
        {person.skills.length > 0 && (
          <section className="mt-5">
            <h3 className="font-outfit text-sm font-medium text-white">Skills</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {person.skills.map((s) => (
                <li
                  key={s}
                  className={`rounded-full border px-3 py-1 font-outfit text-xs ${shared.has(s) ? 'border-brand-cyan/40 bg-brand-cyan/10 text-brand-cyan' : 'border-white/10 text-dash-text-quiet'}`}
                >
                  {humanizeTag(s)}
                </li>
              ))}
            </ul>
          </section>
        )}

        {(person.can_connect || person.has_lifter_profile) && (
          <div className="mt-6 flex flex-wrap gap-3 border-t border-white/10 pt-4">
            {person.has_lifter_profile && (
              <Link href={`/lifter/${person.id}`} className={`${outlineBtn} flex-1`}>
                Full Lifter profile
              </Link>
            )}
            {person.can_connect && (
              <div className="grid flex-1">
                <ConnectButton person={person} state={state} onConnect={onConnect} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** People suggestions below the webinar list, three cards to a row. */
export function PeopleToConnect() {
  const [data, setData] = useState<WebinarPeople | null>(null);
  const [failed, setFailed] = useState(false);
  const [states, setStates] = useState<Record<string, ConnectState>>({});
  const [expanded, setExpanded] = useState({ webinar: false, journey: false });
  const [viewing, setViewing] = useState<NetworkPerson | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await fetchWebinarPeople());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stateOf = (p: NetworkPerson): ConnectState => states[p.id] ?? { status: p.connect_status, busy: false, error: null };
  const closeDialog = useCallback(() => setViewing(null), []);

  const connect = async (p: NetworkPerson) => {
    const current = stateOf(p);
    if (current.busy || current.status !== 'none') return;
    const set = (next: ConnectState) => setStates((prev) => ({ ...prev, [p.id]: next }));
    set({ status: 'none', busy: true, error: null });
    try {
      const res = await sendConnectRequest(p.id);
      set({ status: res.autoAccepted ? 'connected' : 'pending_sent', busy: false, error: null });
    } catch (err) {
      if (err instanceof ConnectRequestError && err.connectionStatus) {
        set({ status: err.connectionStatus === 'accepted' ? 'connected' : 'pending_sent', busy: false, error: null });
      } else {
        set({ status: 'none', busy: false, error: 'Could not send the request. Please try again.' });
      }
    }
  };

  const section = (key: 'webinar' | 'journey', title: string, people: NetworkPerson[], empty: string) => (
    <section aria-label={title}>
      <h2 className="mb-3 font-outfit text-[17px] font-medium text-white">{title}</h2>
      {people.length === 0 ? (
        <p className={`${panelCls} p-5 font-outfit text-sm text-dash-text-quiet`}>{empty}</p>
      ) : (
        <div className={`grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 ${expanded[key] ? '' : 'lg:[&>article:nth-of-type(n+4)]:hidden'}`}>
          {(expanded[key] ? people : people.slice(0, INITIAL_SHOWN)).map((p) => (
            <PersonCard key={p.id} person={p} state={stateOf(p)} onConnect={() => void connect(p)} onView={() => setViewing(p)} />
          ))}
          {people.length > WIDE_COLUMNS && (
            <button
              type="button"
              // Exactly four are all visible on phones, so only wide screens need the button then.
              className={`${outlineBtn} col-span-full justify-self-center px-8 ${people.length <= INITIAL_SHOWN ? 'hidden! lg:inline-flex!' : ''}`} onClick={() => setExpanded((e) => ({ ...e, [key]: !e[key] }))}>
              {expanded[key] ? 'Show less' : `Show all ${people.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  );

  return (
    <aside aria-label="People to connect with" className="mt-10 flex min-w-0 flex-col gap-8">
      {failed ? (
        <div className={`${panelCls} p-5`}>
          <p role="alert" className="font-outfit text-sm text-dash-text-quiet">
            Could not load people to connect with.
          </p>
          <button type="button" className={`${outlineBtn} mt-3`} onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className={`${panelCls} h-[320px] animate-pulse`} aria-busy="true" aria-label="Loading people" />
      ) : (
        <>
          {section('webinar', 'From your webinars', data.webinar_people, 'People who register for the same webinars as you will appear here.')}
          {section('journey', 'Similar journey', data.journey_people, 'No journey matches yet. Adding your role and skills to your profile helps.')}
        </>
      )}
      {viewing && <ProfileDialog person={viewing} state={stateOf(viewing)} onConnect={() => void connect(viewing)} onClose={closeDialog} />}
    </aside>
  );
}
