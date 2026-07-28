'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HMSNotificationTypes,
  selectConnectionQualities,
  selectHMSBroadcastMessages,
  selectIsConnectedToRoom,
  selectIsLocalAudioEnabled,
  selectIsLocalScreenShared,
  selectIsLocalVideoEnabled,
  selectPeers,
  selectVideoTrackByID,
  type HMSException,
} from '@100mslive/hms-video-store';
import { useAuth, useUser } from '@/lib/clerk-react';
import { useHMSActions, useHMSNotifications, useHMSStore, useVideoRef } from '@/lib/hms';
import { initialsFromName } from '@/lib/connect';
import { fetchSession, getSessionRoom, type SessionDetail, type SessionRoomResponse } from '@/lib/sessions';
import { postSessionMessage } from '@/lib/session-messages';

// Risers and Lifters have separate "My Sessions" routes (/sessions-upcoming vs
// /dashboardlifter/sessions-upcoming) — other_party.role is the OTHER person's
// role, so my own role is the opposite of theirs.
function sessionsPathFor(otherPartyRole: 'riser' | 'lifter'): string {
  return otherPartyRole === 'lifter' ? '/sessions-upcoming' : '/dashboardlifter/sessions-upcoming';
}

// Where a real call ending should land — the per-session "Session Completed!"
// rate/review screen, not the plain list (which stays the fallback for a failed
// join, see the error-state "Back to Sessions" link below).
function sessionCompletedPathFor(otherPartyRole: 'riser' | 'lifter', sessionId: string): string {
  const base = otherPartyRole === 'lifter' ? '/session-completed' : '/dashboardlifter/session-completed';
  return `${base}/${sessionId}`;
}

const AGENDA_ITEMS = [
  { id: 'trajectory', label: 'Trajectory review (10 mins)', active: true },
  { id: 'skill-gap', label: 'Skill gap analysis (15 mins)', active: false },
  { id: 'action-plan', label: 'Action plan creation (20 mins)', active: false },
] as const;

const JOIN_EARLY_MINUTES = 5;

// Distinct HMS broadcast-message type for Raise Hand signals — keeps them out
// of the chat thread (which only ever renders the default 'chat' type).
const RAISE_HAND_MESSAGE_TYPE = 'raise_hand';

const PAGE_CLASS = 'flex min-h-screen w-full flex-col bg-dash-header-bg';

const CENTERED_MESSAGE_CLASS = 'flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center';

const HEADER_CLASS =
  'relative z-20 flex h-[73px] w-full shrink-0 items-center gap-4 bg-dash-header-bg px-4 shadow-[0px_0px_15px_0px_#DBDBDB26] sm:px-6 lg:px-10';

const HEADER_LYFTRR_LOGO_CLASS = 'box-border h-[27px] w-[27px] shrink-0 object-contain';

const HEADER_LYFTRR_TEXT_CLASS =
  'font-display text-[20px] font-extrabold leading-[20px] tracking-[0.08em] text-white';

const HEADER_LIVE_INFO_CLASS =
  'hidden items-center gap-4 border-l border-solid border-white/30 pl-4 md:flex';

const HEADER_LIVE_DOT_CLASS = 'h-3 w-3 shrink-0 rounded-full bg-[#32D700]';

const HEADER_LIVE_TITLE_CLASS =
  'font-outfit text-[16px] font-light leading-[20px] tracking-[0.35px] text-white lg:text-[20px]';

const HEADER_LIVE_SUBTITLE_CLASS = 'font-outfit text-[12px] font-normal leading-[100%] text-[#888888]';

const HEADER_TIMER_CLASS =
  'flex h-[40px] shrink-0 items-center gap-2 rounded-[9.54px] bg-[#1D232B] px-3 sm:px-4';

const HEADER_TIMER_ICON_CLASS = 'h-[20px] w-[20px] shrink-0 object-contain';

const HEADER_TIMER_TEXT_CLASS =
  'whitespace-nowrap font-outfit text-[16px] font-normal leading-[31.81px] tracking-[0] brand-gradient-text sm:text-[19.09px]';

const HEADER_LEAVE_SESSION_CLASS =
  'flex h-[34px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-[#4D3838] px-4 transition-opacity hover:opacity-90 sm:px-5 disabled:cursor-not-allowed disabled:opacity-60';

const HEADER_LEAVE_SESSION_TEXT_CLASS =
  'whitespace-nowrap font-outfit text-[14px] font-normal leading-[24px] tracking-[0] text-[#FF6565] sm:text-[16px]';

const MAIN_CLASS =
  'mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8 2xl:px-10';

const LEFT_COLUMN_CLASS = 'flex min-w-0 flex-1 flex-col gap-6';

const VIDEO_MAIN_CLASS =
  'relative aspect-video w-full overflow-hidden rounded-[20px] bg-dash-card-bg';

const VIDEO_MAIN_OVERLAY_CLASS =
  'pointer-events-none absolute inset-0 [background:linear-gradient(180deg,rgba(0,0,0,0)_20.27%,#000000_125.04%)]';

const VIDEO_FULLSCREEN_BUTTON_CLASS =
  'absolute right-4 top-4 flex h-[30px] w-[30px] items-center justify-center transition-opacity hover:opacity-80';

const VIDEO_PARTICIPANT_BADGE_CLASS =
  'absolute bottom-4 left-4 flex h-[21px] items-center gap-1.5 rounded-[8px] bg-[#0000004D] px-2';

const VIDEO_PARTICIPANT_NAME_CLASS = 'font-outfit text-[12px] font-normal leading-[100%] text-white';

const VIDEO_RAISE_HAND_BADGE_CLASS =
  'absolute left-4 top-4 flex h-[30px] items-center gap-1.5 rounded-[8px] bg-[#0000004D] px-3';

const VIDEO_RAISE_HAND_ICON_CLASS = 'h-[14px] w-[14px] object-contain';

const VIDEO_RAISE_HAND_TEXT_CLASS = 'font-outfit text-[12px] text-white';

const VIDEO_PLACEHOLDER_CLASS =
  'absolute inset-0 flex flex-col items-center justify-center gap-3 bg-dash-card-bg';

const VIDEO_PLACEHOLDER_AVATAR_CLASS =
  'flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-lg font-bold uppercase text-text-primary';

const VIDEO_PLACEHOLDER_TEXT_CLASS = 'font-outfit text-sm text-dash-text-quiet';

const VIDEO_PIP_CLASS =
  'absolute bottom-4 right-4 h-[28%] max-h-[164px] w-[26%] max-w-[273px] min-w-[110px] overflow-hidden rounded-[20px] bg-dash-card-bg';

const VIDEO_PIP_BADGE_CLASS =
  'absolute bottom-1.5 left-1.5 flex h-[21px] items-center gap-1 rounded-[8px] bg-[#0000004D] px-2';

const VIDEO_PIP_TEXT_CLASS = 'font-outfit text-[12px] font-normal leading-[100%] text-white';

const VIDEO_PIP_MIC_CLASS = 'h-[12px] w-[12px] shrink-0 object-contain';

const CONTROLS_BAR_CLASS =
  'flex w-full flex-wrap items-center justify-center gap-2 rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#323A4533] px-3 py-3 sm:gap-3 sm:px-4';

const CONTROL_BUTTON_BASE_CLASS =
  'box-border flex h-[37px] shrink-0 items-center gap-2 rounded-[8px] bg-[#0000004D] px-3 text-text-secondary transition-opacity hover:opacity-80';

const CONTROL_BUTTON_LABEL_CLASS =
  'font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD]';

const CONTROL_BUTTON_ICON_CLASS = 'h-[16px] w-[16px] shrink-0 object-contain';

const SESSION_AGENDA_CLASS =
  'w-full rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-6 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_AGENDA_TITLE_CLASS = 'font-outfit text-[16px] font-normal leading-[20px] text-white';

const SESSION_AGENDA_SUBTITLE_CLASS =
  'mt-1 font-outfit text-[12px] font-light leading-[20px] text-[#A7A3A3]';

const SESSION_AGENDA_LIST_CLASS = 'mt-4 flex flex-col gap-1';

const SESSION_AGENDA_ITEM_CLASS = 'flex items-center justify-between rounded-[10px] px-3 py-2';

const SESSION_AGENDA_ITEM_ACTIVE_CLASS = `${SESSION_AGENDA_ITEM_CLASS} bg-[#1D232B]`;

const SESSION_AGENDA_ACTIVE_ITEM_TEXT_CLASS =
  'font-outfit text-[14px] font-light leading-[20px] tracking-[0] brand-gradient-text';

const SESSION_AGENDA_ITEM_TEXT_CLASS =
  'font-outfit text-[14px] font-light leading-[20px] tracking-[0] text-[#A7A3A3]';

const RIGHT_COLUMN_CLASS = 'flex w-full shrink-0 flex-col gap-4 lg:w-[349px]';

const CHAT_SIDEBAR_CLASS =
  'flex h-[500px] w-full flex-col overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] shadow-[0px_0px_15px_0px_#00000014] lg:h-[720px]';

const CHAT_TITLE_CLASS =
  'shrink-0 border-b border-solid border-[#393838] px-6 py-4 text-center font-outfit text-[16px] font-normal leading-[20px] text-white';

const CHAT_MESSAGES_LIST_CLASS = 'flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4';

const CHAT_MESSAGE_BUBBLE_INCOMING_CLASS =
  'box-border flex items-center rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] bg-[#262626] p-3';

const CHAT_MESSAGE_BUBBLE_OUTGOING_CLASS =
  'rounded-2xl bg-elevated px-3 py-2 font-outfit text-sm text-white';

const CHAT_AVATAR_CLASS =
  'flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-xs font-bold uppercase text-text-primary';

const CHAT_MESSAGE_TIME_CLASS =
  'font-outfit text-[12px] font-normal leading-[100%] tracking-[0] text-[#BBBABD]';

const CHAT_MESSAGE_TIME_ROW_CLASS = 'mt-1 flex items-center gap-1';

const CHAT_EMPTY_STATE_CLASS = 'font-outfit text-sm text-dash-text-quiet';

const CHAT_INPUT_ROW_CLASS = 'flex shrink-0 items-center gap-2 border-t border-solid border-[#393838] p-4';

const CHAT_SEARCH_BG_CLASS =
  'relative flex h-[50px] flex-1 items-center gap-2 rounded-[100px] bg-[#354749] px-4';

const CHAT_SEARCH_INPUT_CLASS =
  'min-w-0 flex-1 bg-transparent font-outfit text-[14px] font-light leading-[100%] tracking-[0] text-[#93A9A2] outline-none placeholder:font-outfit placeholder:text-[14px] placeholder:font-light placeholder:text-[#93A9A2]';

const CHAT_SEND_BUTTON_CLASS =
  'flex h-[47px] w-[47px] shrink-0 items-center justify-center rounded-full bg-[#0D3D49] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';

const SESSION_RECORDING_ON_BG_CLASS =
  'flex h-[37px] w-full shrink-0 items-center justify-center gap-2 rounded-[8px] bg-[#3D3D3D] px-4';

const SESSION_RECORDING_ON_TEXT_CLASS =
  'font-outfit text-[14px] font-normal leading-[24px] tracking-[0] text-[#989898] sm:text-[16px]';

const SESSION_RECORDING_ON_ELLIPSE_CLASS = 'h-[9px] w-[9px] shrink-0 rounded-full bg-[#989898]';

const SESSION_AGENDA_PLAY_ICON_CLASS = 'h-[17px] w-[19px] shrink-0';

const SESSION_AGENDA_PLAY_ARROW_CLASS = 'h-[14px] w-[13px]';

function LyftrrLogo() {
  return (
    <Link href="/dashboardsubscriptionuser" className="flex shrink-0 items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
      <span className={HEADER_LYFTRR_TEXT_CLASS}>LYFTRR</span>
    </Link>
  );
}

function LiveDot() {
  return <span className={HEADER_LIVE_DOT_CLASS} aria-hidden />;
}

function TimerIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/timer-outline-icon.png" alt="" className={HEADER_TIMER_ICON_CLASS} aria-hidden />
  );
}

function FullscreenIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/fullscreen-icon.png" alt="" className="h-[30px] w-[30px] object-contain" aria-hidden />
  );
}

// downlinkQuality is 100ms's real per-peer network score (0-100, see
// HMSConnectionQuality) — undefined until the SDK's first quality update
// arrives, which we treat as "unknown" (all bars dim) rather than "bad".
function SignalBars({ downlinkQuality }: { downlinkQuality: number | undefined }) {
  const activeBars =
    downlinkQuality === undefined
      ? 0
      : downlinkQuality >= 75
        ? 4
        : downlinkQuality >= 50
          ? 3
          : downlinkQuality >= 25
            ? 2
            : 1;
  return (
    <span
      className="flex h-[10px] items-end gap-[2px]"
      role="img"
      aria-label={downlinkQuality === undefined ? 'Connection quality unknown' : `Connection quality ${downlinkQuality} percent`}
    >
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={`w-[3px] rounded-[1px] ${bar <= activeBars ? 'bg-brand-green' : 'bg-white/25'}`}
          style={{ height: `${bar * 2.5}px` }}
        />
      ))}
    </span>
  );
}

function PlayIcon() {
  return (
    <div className={SESSION_AGENDA_PLAY_ICON_CLASS}>
      <svg viewBox="0 0 14 15" fill="none" className={SESSION_AGENDA_PLAY_ARROW_CLASS} aria-hidden>
        <defs>
          <linearGradient id="agenda-play-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="1.1%" stopColor="#0B9BC1" />
            <stop offset="101.2%" stopColor="#16F3A2" />
          </linearGradient>
        </defs>
        <path d="M0 0.5L13.458 7.583L0 14.667V0.5Z" fill="url(#agenda-play-gradient)" />
      </svg>
    </div>
  );
}

function ControlButton({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  icon: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`${CONTROL_BUTTON_BASE_CLASS} ${active ? 'text-accent-cyan' : ''}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" className={CONTROL_BUTTON_ICON_CLASS} aria-hidden />
      <span className={CONTROL_BUTTON_LABEL_CLASS}>{label}</span>
    </button>
  );
}

function formatMinutesSeconds(totalSeconds: number): string {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function ElapsedTimer({ since, durationMinutes }: { since: Date; durationMinutes: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const elapsedSeconds = Math.max(0, Math.floor((now - since.getTime()) / 1000));
  return (
    <span className={HEADER_TIMER_TEXT_CLASS}>
      {formatMinutesSeconds(elapsedSeconds)}
      {durationMinutes ? ` / ${formatMinutesSeconds(durationMinutes * 60)}` : null}
    </span>
  );
}

function VideoTile({
  trackId,
  muted,
  name,
  waitingLabel,
}: {
  trackId: string | undefined;
  muted: boolean;
  name: string;
  waitingLabel?: string;
}) {
  const trackSelector = useMemo(() => selectVideoTrackByID(trackId), [trackId]);
  const videoTrack = useHMSStore(trackSelector);
  const videoRef = useVideoRef(trackId);
  const cameraOn = Boolean(trackId) && videoTrack?.enabled !== false;
  if (!trackId || !cameraOn) {
    return (
      <div className={VIDEO_PLACEHOLDER_CLASS}>
        <div className={VIDEO_PLACEHOLDER_AVATAR_CLASS}>{initialsFromName(name)}</div>
        {waitingLabel ? <p className={VIDEO_PLACEHOLDER_TEXT_CLASS}>{waitingLabel}</p> : null}
      </div>
    );
  }
  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

type CallState =
  | { status: 'loading' }
  | { status: 'error'; message: string; session: SessionDetail | null }
  | { status: 'ready'; session: SessionDetail; room: SessionRoomResponse };

function LiveSessionContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session') ?? '';

  const [state, setState] = useState<CallState>({ status: 'loading' });
  const [retryCount, setRetryCount] = useState(0);
  const [joinError, setJoinError] = useState<HMSException | null>(null);
  const hasJoinedRef = useRef(false);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const joinedAtRef = useRef<Date | null>(null);

  const hmsActions = useHMSActions();
  const notifications = useHMSNotifications();
  const isConnected = useHMSStore(selectIsConnectedToRoom);
  const peers = useHMSStore(selectPeers);
  const micOn = useHMSStore(selectIsLocalAudioEnabled);
  const cameraOn = useHMSStore(selectIsLocalVideoEnabled);
  const sharing = useHMSStore(selectIsLocalScreenShared);
  const messages = useHMSStore(selectHMSBroadcastMessages);
  const connectionQualities = useHMSStore(selectConnectionQualities);
  const [handRaised, setHandRaised] = useState(false);
  const [chatHidden, setChatHidden] = useState(false);
  const [draft, setDraft] = useState('');

  const localPeer = peers.find((p) => p.isLocal);
  const remotePeer = peers.find((p) => !p.isLocal);

  // Raise Hand is synced via the same broadcast-message channel as chat, just
  // tagged with a distinct type so it never renders in the chat thread — 100ms's
  // core SDK has no built-in synced raise-hand action, but sendBroadcastMessage
  // already supports an arbitrary `type` param for exactly this kind of signal.
  const chatMessages = useMemo(() => messages.filter((m) => m.type !== RAISE_HAND_MESSAGE_TYPE), [messages]);
  const remoteHandRaised = useMemo(() => {
    if (!remotePeer) return false;
    const latest = [...messages]
      .reverse()
      .find((m) => m.type === RAISE_HAND_MESSAGE_TYPE && m.sender === remotePeer.id);
    return latest?.message === 'true';
  }, [messages, remotePeer]);

  const toggleHandRaised = useCallback(() => {
    setHandRaised((prev) => {
      const next = !prev;
      void hmsActions.sendBroadcastMessage(String(next), RAISE_HAND_MESSAGE_TYPE);
      return next;
    });
  }, [hmsActions]);

  // Fetch session + room token, then join the 100ms room. Loads once per
  // sessionId/retry — guarded against React StrictMode's double-invoke so we
  // don't join twice or race a leave() against an in-flight join().
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId) return;
    const ac = new AbortController();
    setState({ status: 'loading' });
    void (async () => {
      let session: SessionDetail | null = null;
      try {
        [session] = await Promise.all([fetchSession(sessionId, ac.signal)]);
        const room = await getSessionRoom(sessionId, ac.signal);
        if (ac.signal.aborted) return;
        setState({ status: 'ready', session, room });
        if (!hasJoinedRef.current) {
          hasJoinedRef.current = true;
          await hmsActions.join({
            userName: user?.fullName || user?.firstName || 'You',
            authToken: room.auth_token,
          });
          joinedAtRef.current = new Date();
        }
      } catch (err) {
        if (ac.signal.aborted) return;
        hasJoinedRef.current = false;
        setState({
          status: 'error',
          message: err instanceof Error ? err.message : 'unknown_error',
          session,
        });
      }
    })();
    return () => {
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, isSignedIn, sessionId, retryCount]);

  // Async post-join failures (e.g. 100ms rejecting the token's role) surface
  // as a one-shot notification, not a lasting store field — the reactive
  // store's own error state gets cleared again almost immediately as part of
  // the SDK's auto-leave cleanup, so selectRecentError can miss it depending
  // on render timing. The notification callback doesn't have that race.
  useEffect(() => {
    return notifications.onNotification((notification) => {
      setJoinError(notification.data);
    }, HMSNotificationTypes.ERROR);
  }, [notifications]);

  // Leave the room on unmount (navigating away, closing the tab is handled
  // server-side by 100ms's own connection-drop detection).
  useEffect(() => {
    return () => {
      if (hasJoinedRef.current) {
        hasJoinedRef.current = false;
        void hmsActions.leave();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLeave = useCallback(async () => {
    if (hasJoinedRef.current) {
      hasJoinedRef.current = false;
      await hmsActions.leave();
    }
    router.push(
      state.status === 'ready'
        ? sessionCompletedPathFor(state.session.other_party.role, state.session.id)
        : '/sessions-upcoming',
    );
  }, [hmsActions, router, state]);

  const sendMessage = useCallback(() => {
    const text = draft.trim();
    if (!text) return;
    void hmsActions.sendBroadcastMessage(text);
    // Persisted separately from the real-time broadcast above — 100ms has no
    // way to retrieve chat after the call ends, so this is the only copy that
    // survives (GET /api/sessions/:id/messages). A persistence failure
    // shouldn't block the live chat UX, just log it.
    postSessionMessage(sessionId, text).catch((err) => {
      console.error('[live-sessions] failed to persist chat message', err);
    });
    setDraft('');
  }, [draft, hmsActions, sessionId]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void videoContainerRef.current?.requestFullscreen();
    }
  }, []);

  if (state.status === 'loading' || !isLoaded) {
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-sm text-dash-text-quiet">Connecting to your session…</p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    const isOutsideWindow = state.message === 'outside_join_window';
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-lg font-medium text-auth-text">
            {isOutsideWindow ? "It's not time to join yet" : "We couldn't connect you to this session"}
          </p>
          <p className="max-w-md font-outfit text-sm text-dash-text-quiet">
            {isOutsideWindow
              ? state.session?.scheduled_at
                ? `You can join from ${JOIN_EARLY_MINUTES} minutes before the scheduled start time (${new Date(
                    state.session.scheduled_at,
                  ).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}).`
                : `You can join from ${JOIN_EARLY_MINUTES} minutes before the scheduled start time.`
              : 'Something went wrong setting up the video call. Please try again.'}
          </p>
          <div className="mt-2 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setJoinError(null);
                setRetryCount((c) => c + 1);
              }}
              className="rounded-[10px] bg-auth-btn px-5 py-2.5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
            >
              Try Again
            </button>
            <Link
              href={state.session ? sessionsPathFor(state.session.other_party.role) : '/sessions-upcoming'}
              className="rounded-[10px] bg-dash-disabled-bg px-5 py-2.5 font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-90"
            >
              Back to Sessions
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { session } = state;
  const otherName = session.other_party.name;

  // hmsActions.join() can resolve successfully and still fail asynchronously
  // once the SDK talks to 100ms's servers (e.g. a token role the room's
  // template doesn't recognize) — surfaced via the notification subscription
  // above, since the store's own error state doesn't reliably hold it long
  // enough to read. Without this the page would otherwise hang forever on
  // "Joining the call…".
  if (!isConnected && joinError) {
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-lg font-medium text-auth-text">We couldn&apos;t connect you to this call</p>
          <p className="max-w-md font-outfit text-sm text-dash-text-quiet">{joinError.description || joinError.message}</p>
          <div className="mt-2 flex gap-3">
            <button
              type="button"
              onClick={() => {
                hasJoinedRef.current = false;
                setJoinError(null);
                setRetryCount((c) => c + 1);
              }}
              className="rounded-[10px] bg-auth-btn px-5 py-2.5 font-outfit text-sm text-white transition-opacity hover:opacity-90"
            >
              Try Again
            </button>
            <Link
              href={sessionsPathFor(session.other_party.role)}
              className="rounded-[10px] bg-dash-disabled-bg px-5 py-2.5 font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-90"
            >
              Back to Sessions
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-sm text-dash-text-quiet">Joining the call…</p>
        </div>
      </div>
    );
  }

  return (
    <div className={PAGE_CLASS}>
      {/* Header */}
      <header className={HEADER_CLASS}>
        <LyftrrLogo />
        <div className={HEADER_LIVE_INFO_CLASS}>
          <LiveDot />
          <div>
            <p className={HEADER_LIVE_TITLE_CLASS}>LIVE: {otherName}</p>
            <p className={HEADER_LIVE_SUBTITLE_CLASS}>{session.topic}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-3 sm:gap-4">
          <div className={HEADER_TIMER_CLASS}>
            <TimerIcon />
            {joinedAtRef.current ? (
              <ElapsedTimer since={joinedAtRef.current} durationMinutes={session.duration_minutes} />
            ) : null}
          </div>
          <button type="button" onClick={() => void handleLeave()} className={HEADER_LEAVE_SESSION_CLASS}>
            <span className={HEADER_LEAVE_SESSION_TEXT_CLASS}>Leave Session</span>
          </button>
        </div>
      </header>

      <main className={MAIN_CLASS}>
        <div className={LEFT_COLUMN_CLASS}>
          {/* Video */}
          <div className={VIDEO_MAIN_CLASS} ref={videoContainerRef}>
            <VideoTile
              trackId={remotePeer?.videoTrack}
              muted={false}
              name={otherName}
              waitingLabel={`Waiting for ${otherName} to join…`}
            />
            <div className={VIDEO_MAIN_OVERLAY_CLASS} aria-hidden />

            {remoteHandRaised ? (
              <div className={VIDEO_RAISE_HAND_BADGE_CLASS}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/control-hand-icon.png" alt="" className={VIDEO_RAISE_HAND_ICON_CLASS} aria-hidden />
                <span className={VIDEO_RAISE_HAND_TEXT_CLASS}>{otherName} raised a hand</span>
              </div>
            ) : null}

            <div className={VIDEO_PIP_CLASS}>
              <VideoTile trackId={localPeer?.videoTrack} muted name={localPeer?.name ?? 'You'} />
              <div className={VIDEO_PIP_BADGE_CLASS}>
                <span className={VIDEO_PIP_TEXT_CLASS}>You</span>
                {!micOn ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/images/microphone-mute-icon.png" alt="" className={VIDEO_PIP_MIC_CLASS} aria-hidden />
                ) : null}
              </div>
            </div>

            <button type="button" aria-label="Fullscreen" onClick={toggleFullscreen} className={VIDEO_FULLSCREEN_BUTTON_CLASS}>
              <FullscreenIcon />
            </button>

            {remotePeer ? (
              <div className={VIDEO_PARTICIPANT_BADGE_CLASS}>
                <span className={VIDEO_PARTICIPANT_NAME_CLASS}>{remotePeer.name}</span>
                <SignalBars downlinkQuality={connectionQualities[remotePeer.id]?.downlinkQuality} />
              </div>
            ) : null}
          </div>

          {/* Controls */}
          <div className={CONTROLS_BAR_CLASS}>
            <ControlButton
              label="Mic"
              active={micOn}
              onClick={() => void hmsActions.setLocalAudioEnabled(!micOn)}
              icon="/images/control-mic-icon.png"
            />
            <ControlButton
              label="Camera"
              active={cameraOn}
              onClick={() => void hmsActions.setLocalVideoEnabled(!cameraOn)}
              icon="/images/control-camera-icon.png"
            />
            <ControlButton
              label="Share"
              active={sharing}
              onClick={() => void hmsActions.setScreenShareEnabled(!sharing)}
              icon="/images/control-share-icon.png"
            />
            <ControlButton
              label="Raise Hand"
              active={handRaised}
              onClick={toggleHandRaised}
              icon="/images/control-hand-icon.png"
            />
            <ControlButton
              label="Hide Chat"
              active={!chatHidden}
              onClick={() => setChatHidden((v) => !v)}
              icon="/images/control-hide-chat-icon.png"
            />
          </div>

          {/* Session Agenda */}
          <section className={SESSION_AGENDA_CLASS}>
            <h2 className={SESSION_AGENDA_TITLE_CLASS}>Session Agenda</h2>
            <p className={SESSION_AGENDA_SUBTITLE_CLASS}>In this session we will be covering</p>
            <div className={SESSION_AGENDA_LIST_CLASS}>
              {AGENDA_ITEMS.map((item) => (
                <div key={item.id} className={item.active ? SESSION_AGENDA_ITEM_ACTIVE_CLASS : SESSION_AGENDA_ITEM_CLASS}>
                  <span className={item.active ? SESSION_AGENDA_ACTIVE_ITEM_TEXT_CLASS : SESSION_AGENDA_ITEM_TEXT_CLASS}>
                    {item.label}
                  </span>
                  {item.active ? <PlayIcon /> : null}
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Chat sidebar — real-time only via 100ms broadcast messages; not
            persisted after the call ends (that needs a backend messages
            table, a separate story). */}
        {!chatHidden && (
          <div className={RIGHT_COLUMN_CLASS}>
            <aside className={CHAT_SIDEBAR_CLASS}>
              <h2 className={CHAT_TITLE_CLASS}>Chat</h2>

              <div className={CHAT_MESSAGES_LIST_CLASS}>
                {chatMessages.length === 0 ? (
                  <p className={CHAT_EMPTY_STATE_CLASS}>No messages yet — say hello!</p>
                ) : (
                  chatMessages.map((msg) => {
                    const isYou = msg.sender === localPeer?.id;
                    const senderName = isYou ? 'You' : (msg.senderName ?? otherName);
                    return (
                      <div key={msg.id} className={`flex gap-2 ${isYou ? 'flex-row-reverse' : ''}`}>
                        <div className={CHAT_AVATAR_CLASS} aria-hidden>
                          {initialsFromName(senderName)}
                        </div>
                        <div className={`flex max-w-[75%] flex-col ${isYou ? 'items-end' : 'items-start'}`}>
                          <div className={isYou ? CHAT_MESSAGE_BUBBLE_OUTGOING_CLASS : CHAT_MESSAGE_BUBBLE_INCOMING_CLASS}>
                            <span className="font-outfit text-sm text-dash-text-body">{msg.message}</span>
                          </div>
                          <div className={`${CHAT_MESSAGE_TIME_ROW_CLASS} ${isYou ? 'justify-end' : ''}`}>
                            <span className={CHAT_MESSAGE_TIME_CLASS}>
                              {msg.time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className={CHAT_INPUT_ROW_CLASS}>
                <div className={CHAT_SEARCH_BG_CLASS}>
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                    placeholder="Type your message..."
                    className={CHAT_SEARCH_INPUT_CLASS}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Send message"
                  disabled={!draft.trim()}
                  onClick={sendMessage}
                  className={CHAT_SEND_BUTTON_CLASS}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/chat-send-icon.png" alt="" className="pointer-events-none h-6 w-6 object-contain" aria-hidden />
                </button>
              </div>
            </aside>

            {/* Static — backend has no recording-start call yet, so this is
                display-only. Flagging rather than silently deciding: either
                wire real 100ms recording, or change/remove this copy so it
                doesn't assert a false claim about recording being active. */}
            <div className={SESSION_RECORDING_ON_BG_CLASS}>
              <span className={SESSION_RECORDING_ON_ELLIPSE_CLASS} aria-hidden />
              <span className={SESSION_RECORDING_ON_TEXT_CLASS}>Session recording is ON</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function LiveSessionPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_CLASS}>
          <div className={CENTERED_MESSAGE_CLASS}>
            <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
          </div>
        </div>
      }
    >
      <LiveSessionContent />
    </Suspense>
  );
}
