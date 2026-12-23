'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  HMSNotificationTypes,
  selectHMSMessages,
  selectIsConnectedToRoom,
  selectIsLocalAudioEnabled,
  selectIsLocalScreenShared,
  selectIsLocalVideoEnabled,
  selectLocalPeer,
  selectPeerScreenSharing,
  selectPeers,
  selectScreenShareByPeerID,
  selectVideoTrackByID,
  type HMSPeer,
} from '@100mslive/hms-video-store';
import { useHMSActions, useHMSNotifications, useHMSStore, useVideoRef } from '@/lib/hms';
import { initialsFromName } from '@/lib/connect';
import { getWebinarRoomPass, webinarErrorMessage, type WebinarRoomPass } from '@/lib/webinar-api';
import { ErrorBanner, PageShell, ghostBtn, inputCls, panelCls, primaryBtn } from './webinar-ui';

/** Roles defined in the 100ms webinar template. */
const ROLE = { host: 'host', speaker: 'speaker', attendee: 'attendee' } as const;
const isPresenter = (p: Pick<HMSPeer, 'roleName'>) => p.roleName === ROLE.host || p.roleName === ROLE.speaker;

type RoomState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; pass: WebinarRoomPass }
  | { status: 'left'; ended: boolean; pass: WebinarRoomPass };

const smallBtn = 'inline-flex h-[34px] items-center justify-center rounded-[10px] px-3 font-outfit text-xs font-medium transition-colors disabled:opacity-50';

function webinarPageHref(pass: WebinarRoomPass): string {
  return pass.webinar.slug ? `/webinars/${pass.webinar.slug}` : '/webinars';
}

// ── video ────────────────────────────────────────────────────────────────

function VideoTile({ trackId, name, isLocal, fit = 'cover', label }: { trackId: string | undefined; name: string; isLocal?: boolean; fit?: 'cover' | 'contain'; label?: string }) {
  const selector = useMemo(() => selectVideoTrackByID(trackId), [trackId]);
  const track = useHMSStore(selector);
  const ref = useVideoRef(trackId);
  const on = Boolean(trackId) && track?.enabled !== false;
  return (
    <div className="relative h-full min-h-[160px] w-full overflow-hidden rounded-[18px] bg-black/60">
      {on ? (
        <video ref={ref} autoPlay playsInline muted={isLocal} className={`absolute inset-0 h-full w-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${isLocal && fit === 'cover' ? '-scale-x-100' : ''}`} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-cyan/20 font-outfit text-2xl font-semibold text-white">
            {initialsFromName(name)}
          </div>
        </div>
      )}
      <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 font-outfit text-xs text-white">
        {label ?? name}
        {isLocal ? ' (you)' : ''}
      </span>
    </div>
  );
}

function ScreenShareStage({ peer }: { peer: HMSPeer }) {
  const selector = useMemo(() => selectScreenShareByPeerID(peer.id), [peer.id]);
  const track = useHMSStore(selector);
  return <VideoTile trackId={track?.id} name={peer.name} isLocal={peer.isLocal} fit="contain" label={`${peer.name} is presenting`} />;
}

function Stage({ presenters, sharer, hostName }: { presenters: HMSPeer[]; sharer: HMSPeer | undefined; hostName: string }) {
  if (sharer) {
    return (
      <div className="flex h-full flex-col gap-3">
        <div className="min-h-0 flex-1">
          <ScreenShareStage peer={sharer} />
        </div>
        {presenters.length > 0 && (
          <div className="grid h-[120px] shrink-0 grid-cols-3 gap-3 sm:grid-cols-4">
            {presenters.slice(0, 4).map((p) => (
              <VideoTile key={p.id} trackId={p.videoTrack} name={p.name} isLocal={p.isLocal} />
            ))}
          </div>
        )}
      </div>
    );
  }
  if (presenters.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-[18px] bg-black/40 px-6 text-center">
        <p className="font-outfit text-lg font-semibold text-white">Waiting for {hostName} to start</p>
        <p className="mt-1 font-outfit text-sm text-dash-text-quiet">Stay on this page. The session appears here as soon as the host joins.</p>
      </div>
    );
  }
  const cols = presenters.length === 1 ? 'grid-cols-1' : presenters.length <= 4 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-3';
  return (
    <div className={`grid h-full auto-rows-fr gap-3 ${cols}`}>
      {presenters.map((p) => (
        <VideoTile key={p.id} trackId={p.videoTrack} name={p.name} isLocal={p.isLocal} />
      ))}
    </div>
  );
}

// ── side panel ───────────────────────────────────────────────────────────

function ChatPanel() {
  const actions = useHMSActions();
  const messages = useHMSStore(selectHMSMessages);
  const chat = useMemo(() => messages.filter((m) => !m.type || m.type === 'chat'), [messages]);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [chat.length]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    void actions.sendBroadcastMessage(text);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {chat.length === 0 && <p className="font-outfit text-xs text-dash-text-quiet">No messages yet. Say hello or ask a question.</p>}
        {chat.map((m) => (
          <div key={m.id}>
            <p className="font-outfit text-xs text-dash-text-quiet">
              <span className="font-medium text-brand-cyan">{m.senderName ?? 'Someone'}</span>{' '}
              {m.time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </p>
            <p className="whitespace-pre-wrap break-words font-outfit text-sm text-auth-text">{m.message}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-white/10 p-3">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} placeholder="Send a message" className={`${inputCls} min-w-0 flex-1`} />
        <button type="submit" disabled={!draft.trim()} className={`${primaryBtn} shrink-0 !px-4`}>Send</button>
      </form>
    </div>
  );
}

function PeopleRow({ peer, canManage, onError }: { peer: HMSPeer; canManage: boolean; onError: (msg: string) => void }) {
  const actions = useHMSActions();
  const act = (fn: () => Promise<void>) => void fn().catch(() => onError('That did not work. Please try again.'));
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 font-outfit text-xs text-white">{initialsFromName(peer.name)}</span>
        <span className="truncate font-outfit text-sm text-auth-text">
          {peer.isHandRaised && <span aria-label="Hand raised">✋ </span>}
          {peer.name}
          {peer.isLocal ? ' (you)' : ''}
        </span>
      </div>
      {canManage && !peer.isLocal && peer.roleName === ROLE.attendee && (
        <button
          type="button"
          onClick={() => act(async () => {
            await actions.changeRoleOfPeer(peer.id, ROLE.speaker, true);
            if (peer.isHandRaised) await actions.lowerRemotePeerHand(peer.id);
          })}
          className={`${smallBtn} shrink-0 bg-brand-cyan/20 text-brand-cyan hover:bg-brand-cyan/30`}
        >
          Invite to speak
        </button>
      )}
      {canManage && !peer.isLocal && peer.roleName === ROLE.speaker && (
        <button type="button" onClick={() => act(() => actions.changeRoleOfPeer(peer.id, ROLE.attendee, true))} className={`${smallBtn} shrink-0 bg-white/10 text-white hover:bg-white/15`}>
          Move to audience
        </button>
      )}
    </li>
  );
}

function PeoplePanel({ peers, isHost }: { peers: HMSPeer[]; isHost: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const presenters = peers.filter(isPresenter);
  const hands = peers.filter((p) => !isPresenter(p) && p.isHandRaised);
  const audience = peers.filter((p) => !isPresenter(p) && !p.isHandRaised);
  const section = (title: string, list: HMSPeer[]) =>
    list.length > 0 && (
      <div>
        <p className="mb-1 font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">{title} ({list.length})</p>
        <ul className="divide-y divide-white/5">
          {list.map((p) => <PeopleRow key={p.id} peer={p} canManage={isHost} onError={setError} />)}
        </ul>
      </div>
    );
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
      {error && <p className="font-outfit text-xs text-dash-badge-red">{error}</p>}
      {section('Raised hands', hands)}
      {section('On stage', presenters)}
      {section('Audience', audience)}
    </div>
  );
}

// ── room ─────────────────────────────────────────────────────────────────

export function WebinarRoom({ id, token }: { id: string; token?: string | undefined }) {
  const actions = useHMSActions();
  const notifications = useHMSNotifications();
  const [state, setState] = useState<RoomState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<'chat' | 'people'>('chat');
  const [notice, setNotice] = useState<string | null>(null);
  const joinedRef = useRef(false);

  const isConnected = useHMSStore(selectIsConnectedToRoom);
  const peers = useHMSStore(selectPeers);
  const localPeer = useHMSStore(selectLocalPeer);
  const micOn = useHMSStore(selectIsLocalAudioEnabled);
  const camOn = useHMSStore(selectIsLocalVideoEnabled);
  const sharing = useHMSStore(selectIsLocalScreenShared);
  const sharer = useHMSStore(selectPeerScreenSharing);

  const role = localPeer?.roleName;
  const isHost = role === ROLE.host;
  const canPublish = role === ROLE.host || role === ROLE.speaker;

  // Get a pass from Lyftrr, then join the 100ms room once (guarded against StrictMode's double effect).
  useEffect(() => {
    const ac = { aborted: false };
    void (async () => {
      try {
        const pass = await getWebinarRoomPass(id, token);
        if (ac.aborted) return;
        setState({ status: 'ready', pass });
        if (!joinedRef.current) {
          joinedRef.current = true;
          await actions.join({
            userName: pass.user_name,
            authToken: pass.auth_token,
            settings: { isAudioMuted: pass.role !== 'host', isVideoMuted: pass.role !== 'host' },
          });
        }
      } catch (err) {
        if (ac.aborted) return;
        joinedRef.current = false;
        setState({ status: 'error', message: webinarErrorMessage(err, 'Could not open the webinar room. Please try again.') });
      }
    })();
    return () => {
      ac.aborted = true;
    };
  }, [id, token, attempt, actions]);

  // Leave the room when navigating away.
  useEffect(() => () => {
    if (joinedRef.current) {
      joinedRef.current = false;
      void actions.leave();
    }
  }, [actions]);

  // Host ended the webinar for everyone, or someone removed us.
  useEffect(() => notifications.onNotification(() => {
    joinedRef.current = false;
    setState((s) => (s.status === 'ready' ? { status: 'left', ended: true, pass: s.pass } : s));
  }, [HMSNotificationTypes.ROOM_ENDED, HMSNotificationTypes.REMOVED_FROM_ROOM]), [notifications]);

  // Fatal errors from 100ms (e.g. expired pass, room disabled).
  useEffect(() => notifications.onNotification((n) => {
    if (n.data?.isTerminal) {
      joinedRef.current = false;
      setState({ status: 'error', message: 'You were disconnected from the webinar room. Please rejoin.' });
    }
  }, HMSNotificationTypes.ERROR), [notifications]);

  // Tell people when the host brings them on stage or back to the audience.
  useEffect(() => notifications.onNotification((n) => {
    if (n.data?.isLocal) {
      setNotice(n.data.roleName === ROLE.speaker ? 'The host invited you to speak. Turn on your mic or camera below.' : 'You are back in the audience.');
    }
  }, HMSNotificationTypes.ROLE_UPDATED), [notifications]);

  const leave = async (endForAll: boolean) => {
    if (endForAll && !window.confirm('End the webinar for everyone?')) return;
    try {
      if (endForAll) await actions.endRoom(false, 'The host ended the webinar.');
      else await actions.leave();
    } finally {
      joinedRef.current = false;
      setState((s) => (s.status === 'ready' ? { status: 'left', ended: endForAll, pass: s.pass } : s));
    }
  };

  const toggle = (fn: () => Promise<void>) => void fn().catch(() => setNotice('Your browser blocked that. Check camera, mic or screen-sharing permissions.'));

  if (state.status === 'loading') {
    return (
      <PageShell wide>
        <div className={`${panelCls} p-10 text-center font-outfit text-sm text-dash-text-quiet`}>Opening the webinar room…</div>
      </PageShell>
    );
  }

  if (state.status === 'error') {
    return (
      <PageShell wide>
        <div className={`${panelCls} flex flex-col items-center gap-4 p-10 text-center`}>
          <ErrorBanner message={state.message} />
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((a) => a + 1); }} className={primaryBtn}>Try again</button>
            <Link href="/webinars" className={ghostBtn}>All webinars</Link>
          </div>
        </div>
      </PageShell>
    );
  }

  if (state.status === 'left') {
    return (
      <PageShell wide>
        <div className={`${panelCls} flex flex-col items-center gap-3 p-10 text-center`}>
          <p className="font-outfit text-xl font-semibold text-white">{state.ended ? 'The webinar has ended' : 'You left the webinar'}</p>
          <p className="font-outfit text-sm text-dash-text-quiet">Thanks for joining &ldquo;{state.pass.webinar.title}&rdquo;.</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {!state.ended && (
              <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((a) => a + 1); }} className={primaryBtn}>Rejoin</button>
            )}
            <Link href={webinarPageHref(state.pass)} className={ghostBtn}>Back to the webinar page</Link>
          </div>
        </div>
      </PageShell>
    );
  }

  const { pass } = state;
  const presenters = peers.filter(isPresenter);

  return (
    <PageShell wide>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-dash-badge-red/20 px-2.5 py-0.5 font-outfit text-xs font-semibold text-dash-badge-red">
              <span className="h-1.5 w-1.5 rounded-full bg-dash-badge-red" /> LIVE
            </span>
            <span className="font-outfit text-xs text-dash-text-quiet">{peers.length} in the room</span>
          </div>
          <h1 className="mt-1 truncate font-outfit text-xl font-semibold text-white lg:text-2xl">{pass.webinar.title}</h1>
          <p className="font-outfit text-xs text-dash-text-quiet">Hosted by {pass.webinar.host_name}</p>
        </div>
        <div className="flex gap-2">
          {isHost && (
            <button type="button" onClick={() => void leave(true)} className="inline-flex h-[44px] items-center rounded-[14px] bg-dash-badge-red px-4 font-outfit text-sm font-medium text-white">
              End for everyone
            </button>
          )}
          <button type="button" onClick={() => void leave(false)} className={ghostBtn}>Leave</button>
        </div>
      </div>

      {notice && (
        <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-[14px] border border-brand-cyan/30 bg-brand-cyan/10 px-4 py-2">
          <p className="font-outfit text-sm text-brand-cyan">{notice}</p>
          <button type="button" onClick={() => setNotice(null)} className="font-outfit text-xs text-dash-text-quiet hover:text-white">Dismiss</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-3">
          <div className="h-[56vh] min-h-[320px]">
            {isConnected ? (
              <Stage presenters={presenters} sharer={sharer} hostName={pass.webinar.host_name} />
            ) : (
              <div className="flex h-full items-center justify-center rounded-[18px] bg-black/40 font-outfit text-sm text-dash-text-quiet">Connecting…</div>
            )}
          </div>

          <div className={`${panelCls} flex flex-wrap items-center justify-center gap-2 p-3`}>
            {canPublish && (
              <>
                <button type="button" onClick={() => toggle(() => actions.setLocalAudioEnabled(!micOn))} className={micOn ? ghostBtn : primaryBtn}>
                  {micOn ? 'Mute' : 'Unmute'}
                </button>
                <button type="button" onClick={() => toggle(() => actions.setLocalVideoEnabled(!camOn))} className={camOn ? ghostBtn : primaryBtn}>
                  {camOn ? 'Camera off' : 'Camera on'}
                </button>
              </>
            )}
            {isHost && (
              <button type="button" onClick={() => toggle(() => actions.setScreenShareEnabled(!sharing))} className={sharing ? primaryBtn : ghostBtn}>
                {sharing ? 'Stop sharing' : 'Share screen'}
              </button>
            )}
            {!canPublish && localPeer && (
              <button
                type="button"
                onClick={() => toggle(() => (localPeer.isHandRaised ? actions.lowerLocalPeerHand() : actions.raiseLocalPeerHand()))}
                className={localPeer.isHandRaised ? primaryBtn : ghostBtn}
              >
                {localPeer.isHandRaised ? 'Lower hand' : '✋ Raise hand'}
              </button>
            )}
            {!canPublish && <p className="w-full text-center font-outfit text-xs text-dash-text-quiet sm:w-auto">You are watching. Raise your hand to ask to speak, or use the chat.</p>}
          </div>
        </div>

        <aside className={`${panelCls} flex h-[calc(56vh+76px)] min-h-[396px] flex-col overflow-hidden`}>
          <div role="tablist" className="flex border-b border-white/10">
            {(['chat', 'people'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={panel === t}
                onClick={() => setPanel(t)}
                className={`flex-1 py-3 font-outfit text-sm font-medium ${panel === t ? 'border-b-2 border-brand-cyan text-white' : 'text-dash-text-quiet hover:text-white'}`}
              >
                {t === 'chat' ? 'Chat' : `People (${peers.length})`}
              </button>
            ))}
          </div>
          {panel === 'chat' ? <ChatPanel /> : <PeoplePanel peers={peers} isHost={isHost} />}
        </aside>
      </div>
    </PageShell>
  );
}
