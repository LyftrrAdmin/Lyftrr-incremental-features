'use client';

import Link from 'next/link';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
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
  selectRecordingState,
  selectScreenShareByPeerID,
  selectVideoTrackByID,
  type HMSException,
} from '@100mslive/hms-video-store';
import { useAuth, useUser } from '@/lib/clerk-react';
import { useHMSActions, useHMSNotifications, useHMSStore, useVideoRef } from '@/lib/hms';
import { initialsFromName } from '@/lib/connect';
import {
  completeSession,
  fetchSession,
  getSessionRoom,
  type SessionAgendaItem,
  type SessionDetail,
  type SessionRoomResponse,
} from '@/lib/sessions';
import {
  fetchMessageAttachmentUrl,
  fetchSessionMessages,
  postSessionMessage,
  toggleMessageReaction,
  REACTION_EMOJIS,
  type MessageReactionSummary,
  type ReactionEmoji,
  type SessionMessageView,
} from '@/lib/session-messages';
import { VIDEO_JOIN_EARLY_MINUTES, DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';

// Risers and Lifters have separate "My Sessions" routes (/sessions/upcoming vs
// /dashboard-lifter/sessions-upcoming) — other_party.role is the OTHER person's
// role, so my own role is the opposite of theirs.
function sessionsPathFor(otherPartyRole: 'riser' | 'lifter'): string {
  return otherPartyRole === 'lifter' ? '/sessions/upcoming' : '/dashboard-lifter/sessions-upcoming';
}

// Where a real call ending should land — the per-session "Session Completed!"
// rate/review screen, not the plain list (which stays the fallback for a failed
// join, see the error-state "Back to Sessions" link below).
function sessionCompletedPathFor(otherPartyRole: 'riser' | 'lifter', sessionId: string): string {
  const base = otherPartyRole === 'lifter' ? '/sessions/completed' : '/dashboard-lifter/session-completed';
  return `${base}/${sessionId}`;
}

const JOIN_EARLY_MINUTES = VIDEO_JOIN_EARLY_MINUTES;

// Distinct HMS broadcast-message type for Raise Hand signals — keeps them out
// of the chat thread (which only ever renders the default 'chat' type).
const RAISE_HAND_MESSAGE_TYPE = 'raise_hand';

// Attachments can't ride the broadcast as binary (sendBroadcastMessage is
// string-only) — every message (text, an attachment, or both) is persisted
// first via a real POST, then the saved SessionMessageView is JSON-stringified
// and sent over this same broadcast channel (100ms has no built-in structured
// payload, but nothing stops JSON.stringify like the Raise Hand type-tagging
// above already relies on). Persisting first — rather than the old
// fire-and-forget-after-broadcasting text path — means every message has a
// real, stable id from the moment it's shown, which reactions need. No
// polling: this is the one real-time channel both participants already hold
// open for the whole call, reused rather than duplicated with a second live
// transport (e.g. our own Redis pub/sub, which solves a different problem —
// no existing connection at all — that doesn't apply here).
const PERSISTED_MESSAGE_TYPE = 'chat_message';
const CHAT_ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const CHAT_ATTACHMENT_MAX_BYTES = DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES;

// Reaction toggles ride the same broadcast channel as chat/attachments — both
// participants already hold this connection open for the whole call, so
// there's no reason to stand up a second live transport (e.g. our own Redis
// pub/sub) for something the video provider's own channel already covers.
// Persisted underneath via the real toggle endpoint, so a reload still shows
// the correct state (unlike Raise Hand, which is fine to lose).
const REACTION_MESSAGE_TYPE = 'reaction_update';

/** Common shape both message sources (persisted history + the 100ms
 * broadcast, for either text or attachment payloads) render through. Does
 * NOT carry reactions directly — those are looked up separately at render
 * time via the latest reaction_update broadcast for this message, so a
 * reaction on a message from before this session's own history fetch still
 * updates live without re-fetching the whole transcript. */
type ChatFeedItem = {
  key: string;
  senderId: string;
  senderName: string;
  timestampMs: number;
  text: string | null;
  attachment: { messageId: string; filename: string | null; mime: string | null } | null;
  initialReactions: MessageReactionSummary[];
};

function historyToFeedItem(m: SessionMessageView): ChatFeedItem {
  return {
    key: m.id,
    senderId: m.sender_id,
    senderName: m.sender_name,
    timestampMs: new Date(m.sent_at).getTime(),
    text: m.content,
    attachment: m.has_attachment
      ? { messageId: m.id, filename: m.attachment_filename, mime: m.attachment_mime }
      : null,
    initialReactions: m.reactions,
  };
}

const PAGE_CLASS = 'flex min-h-screen w-full flex-col bg-dash-header-bg';

const CENTERED_MESSAGE_CLASS = 'flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center';

const HEADER_CLASS =
  'relative z-20 flex h-[73px] w-full shrink-0 items-center gap-4 bg-dash-header-bg px-4 shadow-[0px_0px_15px_0px_#DBDBDB26] sm:px-6 lg:px-10';

const HEADER_LYFTRR_WORDMARK_CLASS = 'box-border h-[27px] w-auto shrink-0 object-contain';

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

// Lifter-only "End Session" (Zoom's host-only "End Meeting for All") — an
// outline instead of Leave's filled style, so the two are visually distinct:
// one steps you out, the other ends it for everyone.
const HEADER_END_SESSION_CLASS =
  'flex h-[34px] shrink-0 items-center justify-center gap-2 rounded-[12px] border border-[#FF6565] px-4 transition-opacity hover:opacity-90 sm:px-5 disabled:cursor-not-allowed disabled:opacity-60';

const HEADER_END_SESSION_TEXT_CLASS =
  'whitespace-nowrap font-outfit text-[14px] font-normal leading-[24px] tracking-[0] text-[#FF6565] sm:text-[16px]';

const END_SESSION_CONFIRM_ERROR_CLASS = 'mt-3 font-outfit text-sm text-[#FF6565]';

const END_SESSION_CONFIRM_BUTTON_CLASS =
  'flex h-11 flex-1 items-center justify-center rounded-[10px] bg-[#4D3838] font-outfit text-sm text-[#FF6565] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60';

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
  'box-border flex h-[37px] shrink-0 items-center gap-2 rounded-[8px] border px-3 text-text-secondary transition-colors hover:opacity-80';

const CONTROL_BUTTON_LABEL_CLASS =
  'font-outfit text-[14px] font-normal leading-[100%] tracking-[0]';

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
    <Link href={RISER_HOME_URL} className="flex shrink-0 items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className={HEADER_LYFTRR_WORDMARK_CLASS} />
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
  highlightWhenActive = true,
  variant = 'accent',
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  /** A real icon element for the current state (e.g. a different <img> or
   * inline SVG per on/off) — not just one static glyph re-tinted. */
  icon: React.ReactNode;
  /** Whether the highlighted (colored) treatment applies when `active` is true
   * — e.g. Share/Raise Hand, where "currently engaged" is the notable state —
   * or when it's false — e.g. Mic/Camera, where "muted/off" is the state that
   * needs to stand out. Without this, on and off looked visually identical. */
  highlightWhenActive?: boolean;
  /** 'accent' for a normal "this is on" state; 'danger' for "you're muted/off"
   * — matches the mute/camera-off convention every other call product uses. */
  variant?: 'accent' | 'danger';
}) {
  const highlighted = highlightWhenActive ? !!active : !active;
  const highlightClasses =
    variant === 'danger'
      ? 'border-dash-badge-red bg-dash-badge-red/15 text-dash-badge-red'
      : 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan';
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`${CONTROL_BUTTON_BASE_CLASS} ${
        highlighted ? highlightClasses : 'border-transparent bg-black/30'
      }`}
    >
      <span className={`${CONTROL_BUTTON_ICON_CLASS} ${highlighted ? 'opacity-100' : 'opacity-60'}`}>{icon}</span>
      <span className={`${CONTROL_BUTTON_LABEL_CLASS} ${highlighted ? '' : 'text-auth-text'}`}>{label}</span>
    </button>
  );
}

// control-mic-icon.png (meant for "mic on") turned out to be byte-identical to
// microphone-mute-icon.png (same asset used twice by mistake) — there was no
// real "unmuted" glyph at all, so both states rendered the same slashed mic.
// Drawn fresh here rather than reusing another PNG, same reasoning as CameraOffIcon.
function MicOnIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-full w-full" aria-hidden>
      <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z" />
      <path d="M17 11a1 1 0 0 0-2 0 3 3 0 0 1-6 0 1 1 0 0 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 0 0 0 2h6a1 1 0 0 0 0-2h-2v-3.1A5 5 0 0 0 17 11z" />
    </svg>
  );
}

function CameraOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-full w-full"
      aria-hidden
    >
      <path d="M15 8l6-4v16l-6-4" />
      <rect x="3" y="6" width="12" height="12" rx="2" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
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

/** Highlights whichever agenda item the elapsed call time falls into — derived
 * live, not a fabricated flag (the item this replaces hardcoded `active`). */
function SessionAgendaSection({
  agenda,
  since,
}: {
  agenda: SessionAgendaItem[] | null;
  since: Date | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsedMinutes = since ? Math.max(0, (now - since.getTime()) / 60000) : -1;

  const items = (agenda ?? []).reduce<
    { key: number; item: SessionAgendaItem; active: boolean; cumulativeEnd: number }[]
  >((acc, item, index) => {
    const start = acc.length > 0 ? acc[acc.length - 1]!.cumulativeEnd : 0;
    const cumulativeEnd = start + item.duration_minutes;
    return [
      ...acc,
      { key: index, item, active: elapsedMinutes >= start && elapsedMinutes < cumulativeEnd, cumulativeEnd },
    ];
  }, []);

  return (
    <section className={SESSION_AGENDA_CLASS}>
      <h2 className={SESSION_AGENDA_TITLE_CLASS}>Session Agenda</h2>
      <p className={SESSION_AGENDA_SUBTITLE_CLASS}>In this session we will be covering</p>
      {items.length === 0 ? (
        <p className={`${SESSION_AGENDA_ITEM_TEXT_CLASS} mt-4`}>No agenda has been set for this session yet.</p>
      ) : (
        <div className={SESSION_AGENDA_LIST_CLASS}>
          {items.map(({ key, item, active }) => (
            <div key={key} className={active ? SESSION_AGENDA_ITEM_ACTIVE_CLASS : SESSION_AGENDA_ITEM_CLASS}>
              <span className={active ? SESSION_AGENDA_ACTIVE_ITEM_TEXT_CLASS : SESSION_AGENDA_ITEM_TEXT_CLASS}>
                {item.label} ({item.duration_minutes} mins)
              </span>
              {active ? <PlayIcon /> : null}
            </div>
          ))}
        </div>
      )}
    </section>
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
  const recordingState = useHMSStore(selectRecordingState);
  const [handRaised, setHandRaised] = useState(false);
  const [chatHidden, setChatHidden] = useState(false);
  const [endSessionConfirmOpen, setEndSessionConfirmOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [endSessionError, setEndSessionError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [sendingAttachment, setSendingAttachment] = useState(false);
  // Persisted transcript, fetched once on mount — fixes a real pre-existing
  // gap where the chat thread only ever showed 100ms's ephemeral broadcast,
  // so a reload/rejoin lost everything. New messages sent during this page's
  // own session still arrive live via the broadcast below, not by re-fetching.
  const [historyMessages, setHistoryMessages] = useState<SessionMessageView[]>([]);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isSignedIn || !sessionId) return;
    const ac = new AbortController();
    fetchSessionMessages(sessionId, ac.signal)
      .then((history) => {
        if (!ac.signal.aborted) setHistoryMessages(history);
      })
      .catch((err) => {
        if (!ac.signal.aborted) console.error('[live-sessions] failed to load chat history', err);
      });
    return () => ac.abort();
  }, [isSignedIn, sessionId]);

  const localPeer = peers.find((p) => p.isLocal);
  const remotePeer = peers.find((p) => !p.isLocal);

  // A screen share is a separate auxiliary track from the sharer's camera —
  // peer.videoTrack (used for the main tile below) is only ever the camera.
  // Without reading this track too, the main tile kept showing the sharer's
  // face regardless of `sharing`/`Share` being toggled on — the share itself
  // was real (captured, sent), just never rendered for either side to see.
  const remoteScreenShare = useHMSStore(selectScreenShareByPeerID(remotePeer?.id));
  const localScreenShare = useHMSStore(selectScreenShareByPeerID(localPeer?.id));
  const activeScreenShare = remoteScreenShare ?? localScreenShare;
  const screenSharerName = remoteScreenShare ? remotePeer?.name : localScreenShare ? 'You' : null;

  // Latest reaction_update per message — a plain chronological scan (like
  // Raise Hand's "latest wins" below), so a reaction toggled after this
  // session's history fetch still reflects live without re-fetching anything.
  const reactionOverrides = useMemo(() => {
    const map = new Map<string, MessageReactionSummary[]>();
    for (const m of messages) {
      if (m.type !== REACTION_MESSAGE_TYPE) continue;
      try {
        const payload = JSON.parse(m.message) as { messageId: string; reactions: MessageReactionSummary[] };
        map.set(payload.messageId, payload.reactions);
      } catch {
        // ignore malformed payload
      }
    }
    return map;
  }, [messages]);
  // Every message sent during this page's own session (text, an attachment,
  // or both) rides the broadcast tagged as PERSISTED_MESSAGE_TYPE, carrying
  // the already-persisted SessionMessageView as JSON — no second fetch
  // needed to display it the instant it's sent/received.
  const liveMessages = useMemo<ChatFeedItem[]>(() => {
    return messages
      .filter((m) => m.type === PERSISTED_MESSAGE_TYPE)
      .map((m) => {
        try {
          return historyToFeedItem(JSON.parse(m.message) as SessionMessageView);
        } catch {
          return null;
        }
      })
      .filter((item): item is ChatFeedItem => item !== null);
  }, [messages]);
  const remoteHandRaised = useMemo(() => {
    if (!remotePeer) return false;
    const latest = [...messages]
      .reverse()
      .find((m) => m.type === RAISE_HAND_MESSAGE_TYPE && m.sender === remotePeer.id);
    return latest?.message === 'true';
  }, [messages, remotePeer]);

  // Unified, time-sorted feed: persisted history (fetched once) + this
  // session's own live messages. No overlap between the two — history is a
  // snapshot taken once at mount, before any message sent during this page's
  // own session exists.
  const feedItems = useMemo<ChatFeedItem[]>(() => {
    const fromHistory = historyMessages.map(historyToFeedItem);
    return [...fromHistory, ...liveMessages].sort((a, b) => a.timestampMs - b.timestampMs);
  }, [historyMessages, liveMessages]);

  const toggleReaction = useCallback(async (messageId: string, emoji: ReactionEmoji) => {
    try {
      const reactions = await toggleMessageReaction(sessionId, messageId, emoji);
      void hmsActions.sendBroadcastMessage(JSON.stringify({ messageId, reactions }), REACTION_MESSAGE_TYPE);
    } catch (err) {
      console.error('[live-sessions] failed to toggle reaction', err);
    }
  }, [sessionId, hmsActions]);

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

  // Fires for whoever is still in the call when the OTHER party (the Lifter)
  // clicks "End Session" — that call disables the 100ms room outright, which
  // is what actually disconnects everyone else, not just a status change they
  // wouldn't otherwise notice mid-call. Re-check the real session status
  // rather than assuming completion, same reasoning as handleLeave below.
  useEffect(() => {
    return notifications.onNotification(() => {
      if (state.status !== 'ready') return;
      hasJoinedRef.current = false;
      void fetchSession(state.session.id)
        .then((fresh) => {
          router.push(
            fresh.status === 'COMPLETED'
              ? sessionCompletedPathFor(state.session.other_party.role, state.session.id)
              : sessionsPathFor(state.session.other_party.role),
          );
        })
        .catch(() => router.push(sessionsPathFor(state.session.other_party.role)));
    }, HMSNotificationTypes.ROOM_ENDED);
  }, [notifications, state, router]);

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
    if (state.status !== 'ready') {
      router.push('/sessions/upcoming');
      return;
    }
    // Leaving the call is not the same as the session being over — the other
    // party may still be on the call, or may rejoin shortly. Re-check the
    // real backend status right now (rather than trusting the stale value
    // fetched on page load, or assuming "I left" always means "it's done")
    // before deciding whether to route to the Session Completed screen.
    // Only a genuinely terminal status sends the user there; anything else
    // sends them back to their sessions list, where they can rejoin.
    const path = sessionsPathFor(state.session.other_party.role);
    try {
      const fresh = await fetchSession(state.session.id);
      router.push(
        fresh.status === 'COMPLETED'
          ? sessionCompletedPathFor(state.session.other_party.role, state.session.id)
          : path,
      );
    } catch {
      router.push(path);
    }
  }, [hmsActions, router, state]);

  // Lifter-only "End Session" — Zoom's host-only "End Meeting for All",
  // deliberately distinct from Leave: this is the one deliberate action that
  // actually finishes the appointment early, rather than an inferred one from
  // a room happening to go empty (the bug this whole redesign fixes). Ends
  // the 100ms room for both parties (which fires ROOM_ENDED for whoever's
  // still connected, handled above) and starts escrow/feedback like any
  // other real completion.
  const handleEndSession = useCallback(async () => {
    if (state.status !== 'ready') return;
    setEndingSession(true);
    setEndSessionError(null);
    try {
      await completeSession(state.session.id);
      hasJoinedRef.current = false;
      await hmsActions.leave();
      router.push(sessionCompletedPathFor(state.session.other_party.role, state.session.id));
    } catch (err) {
      setEndSessionError(err instanceof Error ? err.message : 'Could not end the session — please try again.');
      setEndingSession(false);
    }
  }, [hmsActions, router, state]);

  // Persist first (a reaction needs a real, stable message id, which only
  // exists once the row is written — a fire-and-forget broadcast-then-persist
  // path, like this used to be for text-only, can never provide that for the
  // sender's own live-typed messages), then send the saved record itself over
  // the broadcast — file bytes never go over it, only this small JSON payload.
  const sendChatMessage = useCallback(async (text: string, file: File | null) => {
    setSendingAttachment(true);
    setAttachmentError(null);
    try {
      const saved = await postSessionMessage(sessionId, { content: text || null, attachment: file });
      void hmsActions.sendBroadcastMessage(JSON.stringify(saved), PERSISTED_MESSAGE_TYPE);
      setDraft('');
      setAttachment(null);
    } catch (err) {
      console.error('[live-sessions] failed to send message', err);
      setAttachmentError('Could not send — please try again.');
    } finally {
      setSendingAttachment(false);
    }
  }, [sessionId, hmsActions]);

  const sendMessage = useCallback(() => {
    const text = draft.trim();
    if (!text && !attachment) return;
    void sendChatMessage(text, attachment);
  }, [draft, attachment, sendChatMessage]);

  const handleAttachmentChange = useCallback((file: File | null) => {
    if (!file) {
      setAttachment(null);
      setAttachmentError(null);
      return;
    }
    if (!CHAT_ATTACHMENT_ACCEPT.split(',').includes(file.type)) {
      setAttachment(null);
      setAttachmentError('Please attach a JPG, PNG, WEBP, or PDF file.');
      return;
    }
    if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
      setAttachment(null);
      setAttachmentError('That file is too large — max 5MB.');
      return;
    }
    setAttachment(file);
    setAttachmentError(null);
  }, []);

  const viewAttachment = useCallback(async (messageId: string) => {
    try {
      const url = await fetchMessageAttachmentUrl(sessionId, messageId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('[live-sessions] failed to load attachment', err);
    }
  }, [sessionId]);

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
              href={state.session ? sessionsPathFor(state.session.other_party.role) : '/sessions/upcoming'}
              className="rounded-[10px] bg-dash-disabled-bg px-5 py-2.5 font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-90"
            >
              Back to Sessions
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { session, room } = state;
  const otherName = session.other_party.name;
  const isLifter = session.other_party.role === 'riser';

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

  // Prefer the real server-recorded start time (set the instant the call
  // actually went IN_PROGRESS) over this tab's own join instant — otherwise a
  // refresh mid-call made the elapsed timer and agenda cumulative-time both
  // look like they'd restarted from zero, even though the real call (and its
  // 45-min allotment) never did.
  const callStartedAt = session.started_at ? new Date(session.started_at) : joinedAtRef.current;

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
            {callStartedAt ? (
              <ElapsedTimer since={callStartedAt} durationMinutes={session.duration_minutes} />
            ) : null}
          </div>
          {isLifter && (
            <button
              type="button"
              onClick={() => setEndSessionConfirmOpen(true)}
              className={HEADER_END_SESSION_CLASS}
            >
              <span className={HEADER_END_SESSION_TEXT_CLASS}>End Session</span>
            </button>
          )}
          <button type="button" onClick={() => void handleLeave()} className={HEADER_LEAVE_SESSION_CLASS}>
            <span className={HEADER_LEAVE_SESSION_TEXT_CLASS}>Leave Session</span>
          </button>
        </div>
      </header>

      {endSessionConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-session-confirm-title"
          onClick={() => {
            if (!endingSession) setEndSessionConfirmOpen(false);
          }}
        >
          <div
            className="w-full max-w-[420px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="end-session-confirm-title" className="font-outfit text-lg font-semibold text-white">
              End session for everyone?
            </h2>
            <p className="mt-2 font-outfit text-sm text-dash-text-quiet">
              This ends the call for {otherName} too, right now, and marks the session complete. If you just want to
              step out yourself, use Leave Session instead — you can rejoin.
            </p>
            {endSessionError && (
              <p className={END_SESSION_CONFIRM_ERROR_CLASS}>{endSessionError}</p>
            )}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setEndSessionConfirmOpen(false)}
                disabled={endingSession}
                className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-dash-insight-tag-bg font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleEndSession()}
                disabled={endingSession}
                className={END_SESSION_CONFIRM_BUTTON_CLASS}
              >
                {endingSession ? 'Ending…' : 'End Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main className={MAIN_CLASS}>
        <div className={LEFT_COLUMN_CLASS}>
          {/* Video */}
          <div className={VIDEO_MAIN_CLASS} ref={videoContainerRef}>
            <VideoTile
              trackId={activeScreenShare ? activeScreenShare.id : remotePeer?.videoTrack}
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

            {activeScreenShare ? (
              <div className={VIDEO_PARTICIPANT_BADGE_CLASS}>
                <span className={VIDEO_PARTICIPANT_NAME_CLASS}>{screenSharerName} is sharing their screen</span>
              </div>
            ) : remotePeer ? (
              <div className={VIDEO_PARTICIPANT_BADGE_CLASS}>
                <span className={VIDEO_PARTICIPANT_NAME_CLASS}>{remotePeer.name}</span>
                <SignalBars downlinkQuality={connectionQualities[remotePeer.id]?.downlinkQuality} />
              </div>
            ) : null}
          </div>

          {/* Controls */}
          <div className={CONTROLS_BAR_CLASS}>
            <ControlButton
              label={micOn ? 'Mic' : 'Muted'}
              active={micOn}
              highlightWhenActive={false}
              variant="danger"
              onClick={() => void hmsActions.setLocalAudioEnabled(!micOn)}
              icon={
                micOn ? (
                  <MicOnIcon />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/images/microphone-mute-icon.png" alt="" className="h-full w-full object-contain" aria-hidden />
                )
              }
            />
            <ControlButton
              label={cameraOn ? 'Camera' : 'Camera Off'}
              active={cameraOn}
              highlightWhenActive={false}
              variant="danger"
              onClick={() => void hmsActions.setLocalVideoEnabled(!cameraOn)}
              icon={
                cameraOn ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/images/control-camera-icon.png" alt="" className="h-full w-full object-contain" aria-hidden />
                ) : (
                  <CameraOffIcon />
                )
              }
            />
            <ControlButton
              label={sharing ? 'Sharing' : 'Share'}
              active={sharing}
              onClick={() => void hmsActions.setScreenShareEnabled(!sharing)}
              icon={
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/images/control-share-icon.png" alt="" className="h-full w-full object-contain" aria-hidden />
              }
            />
            <ControlButton
              label="Raise Hand"
              active={handRaised}
              onClick={toggleHandRaised}
              icon={
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/images/control-hand-icon.png" alt="" className="h-full w-full object-contain" aria-hidden />
              }
            />
            <ControlButton
              label={chatHidden ? 'Show Chat' : 'Hide Chat'}
              active={!chatHidden}
              onClick={() => setChatHidden((v) => !v)}
              icon={
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/images/control-hide-chat-icon.png" alt="" className="h-full w-full object-contain" aria-hidden />
              }
            />
          </div>

          <SessionAgendaSection agenda={session.agenda} since={callStartedAt} />
        </div>

        {/* Chat sidebar — real-time only via 100ms broadcast messages; not
            persisted after the call ends (that needs a backend messages
            table, a separate story). */}
        {!chatHidden && (
          <div className={RIGHT_COLUMN_CLASS}>
            <aside className={CHAT_SIDEBAR_CLASS}>
              <h2 className={CHAT_TITLE_CLASS}>Chat</h2>

              <div className={CHAT_MESSAGES_LIST_CLASS}>
                {feedItems.length === 0 ? (
                  <p className={CHAT_EMPTY_STATE_CLASS}>No messages yet — say hello!</p>
                ) : (
                  feedItems.map((item) => {
                    const isYou = item.senderId === localPeer?.id;
                    const senderName = isYou ? 'You' : (item.senderName || otherName);
                    const reactions = reactionOverrides.get(item.key) ?? item.initialReactions;
                    const pickerOpen = reactionPickerFor === item.key;
                    return (
                      <div key={item.key} className={`group flex gap-2 ${isYou ? 'flex-row-reverse' : ''}`}>
                        <div className={CHAT_AVATAR_CLASS} aria-hidden>
                          {initialsFromName(senderName)}
                        </div>
                        <div className={`flex max-w-[75%] flex-col ${isYou ? 'items-end' : 'items-start'}`}>
                          <div className="flex items-center gap-1">
                            {isYou && (
                              <button
                                type="button"
                                aria-label="React"
                                onClick={() => setReactionPickerFor(pickerOpen ? null : item.key)}
                                className="opacity-0 transition-opacity group-hover:opacity-100 font-outfit text-xs text-dash-text-quiet hover:opacity-80"
                              >
                                🙂+
                              </button>
                            )}
                            <div className={isYou ? CHAT_MESSAGE_BUBBLE_OUTGOING_CLASS : CHAT_MESSAGE_BUBBLE_INCOMING_CLASS}>
                              {item.text && <span className="font-outfit text-sm text-dash-text-body">{item.text}</span>}
                              {item.attachment && (
                                <button
                                  type="button"
                                  onClick={() => void viewAttachment(item.attachment!.messageId)}
                                  className={`flex items-center gap-2 font-outfit text-sm text-accent-cyan underline ${item.text ? 'mt-1' : ''}`}
                                >
                                  📎 {item.attachment.filename ?? 'Attachment'}
                                </button>
                              )}
                            </div>
                            {!isYou && (
                              <button
                                type="button"
                                aria-label="React"
                                onClick={() => setReactionPickerFor(pickerOpen ? null : item.key)}
                                className="opacity-0 transition-opacity group-hover:opacity-100 font-outfit text-xs text-dash-text-quiet hover:opacity-80"
                              >
                                🙂+
                              </button>
                            )}
                          </div>
                          {pickerOpen && (
                            <div className="mt-1 flex gap-1 rounded-[10px] bg-dash-insight-tag-bg px-2 py-1">
                              {REACTION_EMOJIS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    void toggleReaction(item.key, emoji);
                                    setReactionPickerFor(null);
                                  }}
                                  className="text-base transition-transform hover:scale-125"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}
                          {reactions.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {reactions.map((r) => (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => void toggleReaction(item.key, r.emoji)}
                                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-outfit text-xs ${
                                    r.reacted_by_me ? 'bg-accent-cyan/20 text-accent-cyan' : 'bg-dash-insight-tag-bg text-dash-text-quiet'
                                  }`}
                                >
                                  <span>{r.emoji}</span>
                                  <span>{r.count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          <div className={`${CHAT_MESSAGE_TIME_ROW_CLASS} ${isYou ? 'justify-end' : ''}`}>
                            <span className={CHAT_MESSAGE_TIME_CLASS}>
                              {new Date(item.timestampMs).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {attachment && (
                <div className="mx-4 mb-2 flex items-center justify-between rounded-[8px] bg-dash-insight-tag-bg px-3 py-2">
                  <span className="truncate font-outfit text-xs text-dash-text-quiet">📎 {attachment.name}</span>
                  <button
                    type="button"
                    aria-label="Remove attachment"
                    onClick={() => handleAttachmentChange(null)}
                    className="font-outfit text-xs text-dash-text-quiet hover:opacity-80"
                  >
                    ×
                  </button>
                </div>
              )}
              {attachmentError && (
                <p className="mx-4 mb-2 font-outfit text-xs text-dash-badge-red">{attachmentError}</p>
              )}

              <div className={CHAT_INPUT_ROW_CLASS}>
                <input
                  ref={attachmentInputRef}
                  type="file"
                  accept={CHAT_ATTACHMENT_ACCEPT}
                  className="hidden"
                  onChange={(e) => handleAttachmentChange(e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  aria-label="Attach a file"
                  onClick={() => attachmentInputRef.current?.click()}
                  className={CHAT_SEND_BUTTON_CLASS}
                >
                  📎
                </button>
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
                  disabled={(!draft.trim() && !attachment) || sendingAttachment}
                  onClick={sendMessage}
                  className={CHAT_SEND_BUTTON_CLASS}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/chat-send-icon.png" alt="" className="pointer-events-none h-6 w-6 object-contain" aria-hidden />
                </button>
              </div>
            </aside>

            {/* Real, not a static claim: room.recording_enabled reflects 100ms's
                actual room/template config (checked server-side at join time),
                and recordingState reflects whether a recording is genuinely
                running right now. Renders nothing when either is false, rather
                than asserting something that isn't happening. */}
            {room.recording_enabled && (recordingState.browser?.running || recordingState.server?.running) && (
              <div className={SESSION_RECORDING_ON_BG_CLASS}>
                <span className={SESSION_RECORDING_ON_ELLIPSE_CLASS} aria-hidden />
                <span className={SESSION_RECORDING_ON_TEXT_CLASS}>Session recording is ON</span>
              </div>
            )}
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
