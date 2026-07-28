'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import { fetchSession, type SessionDetail } from '@/lib/sessions';

// Mirrors video.service.ts's JOIN_EARLY_MS — the backend's own join-window
// floor. Device preview here is independent of that window (plain
// getUserMedia, no 100ms room/token needed), but the Join Session button
// itself must respect the same rule the backend will enforce anyway.
const JOIN_EARLY_MINUTES = 5;

function sessionsPathFor(otherPartyRole: 'riser' | 'lifter'): string {
  return otherPartyRole === 'lifter' ? '/sessions-upcoming' : '/dashboardlifter/sessions-upcoming';
}

const PAGE_CLASS = 'flex min-h-screen w-full flex-col bg-dash-header-bg';

const CENTERED_MESSAGE_CLASS = 'flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center';

const HEADER_CLASS =
  'relative z-20 flex h-[73px] w-full shrink-0 items-center gap-4 bg-dash-header-bg px-4 shadow-[0px_0px_15px_0px_#DBDBDB26] sm:px-6 lg:px-10';

const HEADER_LYFTRR_LOGO_CLASS = 'box-border h-[27px] w-[27px] shrink-0 object-contain';

const HEADER_LYFTRR_TEXT_CLASS =
  'font-display text-[20px] font-extrabold leading-[20px] tracking-[0.08em] text-white';

const MAIN_CLASS =
  'mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8 2xl:px-10';

const LEFT_COLUMN_CLASS = 'flex min-w-0 flex-1 flex-col gap-6';

const RIGHT_COLUMN_CLASS = 'flex w-full shrink-0 flex-col gap-4 lg:w-[380px]';

const PAGE_TITLE_CLASS = 'font-outfit text-2xl font-medium text-white xl:text-[30px]';

const CAMERA_PREVIEW_CLASS =
  'relative aspect-video w-full overflow-hidden rounded-[20px] bg-dash-card-bg';

const CAMERA_OFF_CLASS =
  'absolute inset-0 flex flex-col items-center justify-center gap-3 bg-dash-card-bg';

const CAMERA_OFF_TEXT_CLASS = 'font-outfit text-sm text-dash-text-quiet';

const DEVICE_ROW_CLASS =
  'flex w-full flex-col gap-3 rounded-[20px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-4 sm:flex-row sm:items-center';

const DEVICE_SELECT_WRAP_CLASS = 'flex flex-1 flex-col gap-1.5';

const DEVICE_LABEL_CLASS = 'font-outfit text-[12px] font-light text-[#A7A3A3]';

const DEVICE_SELECT_CLASS =
  'h-[42px] w-full rounded-[10px] border border-solid border-[#3A3A3D] bg-[#1D232B] px-3 font-outfit text-[14px] text-white outline-none';

const CONTROLS_BAR_CLASS =
  'flex w-full flex-wrap items-center justify-center gap-2 rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#323A4533] px-3 py-3 sm:gap-3 sm:px-4';

const CONTROL_BUTTON_BASE_CLASS =
  'box-border flex h-[37px] shrink-0 items-center gap-2 rounded-[8px] bg-[#0000004D] px-4 font-outfit text-[14px] text-[#DDDDDD] transition-opacity hover:opacity-80';

const CONTROL_BUTTON_OFF_CLASS = `${CONTROL_BUTTON_BASE_CLASS} text-[#FF6565]`;

const MIC_TEST_CLASS =
  'flex w-full flex-col gap-3 rounded-[20px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-4';

const MIC_LEVEL_TRACK_CLASS = 'flex h-[14px] w-full items-center gap-[3px] overflow-hidden rounded-full bg-[#1D232B] p-1';

const MIC_LEVEL_BAR_ON_CLASS = 'h-full flex-1 rounded-full bg-brand-green transition-opacity';

const MIC_LEVEL_BAR_OFF_CLASS = 'h-full flex-1 rounded-full bg-[#2C2C2E]';

const CARD_CLASS =
  'w-full rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] p-6 shadow-[0px_0px_15px_0px_#00000014]';

const CARD_TITLE_CLASS = 'font-outfit text-[16px] font-normal leading-[20px] text-white';

const CARD_SUBTITLE_CLASS = 'mt-1 font-outfit text-[13px] font-light leading-[20px] text-[#A7A3A3]';

const COUNTDOWN_VALUE_CLASS = 'font-outfit text-[28px] font-medium brand-gradient-text';

const TOPIC_NOTE_CLASS = 'mt-2 whitespace-pre-wrap font-outfit text-[14px] font-light leading-[22px] text-[#CACACA]';

const JOIN_BUTTON_CLASS =
  'flex h-[52px] w-full shrink-0 items-center justify-center rounded-[12px] bg-auth-btn font-outfit text-[16px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-dash-disabled-bg disabled:text-dash-text-quiet disabled:hover:opacity-100';

function LyftrrLogo() {
  return (
    <Link href="/dashboardsubscriptionuser" className="flex shrink-0 items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
      <span className={HEADER_LYFTRR_TEXT_CLASS}>LYFTRR</span>
    </Link>
  );
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

// Bars react to a level between 0 and 1 (RMS-ish, from the AnalyserNode).
function MicLevelMeter({ level, muted }: { level: number; muted: boolean }) {
  const BAR_COUNT = 20;
  const activeBars = muted ? 0 : Math.round(level * BAR_COUNT);
  return (
    <div className={MIC_LEVEL_TRACK_CLASS} role="img" aria-label={muted ? 'Microphone muted' : `Microphone level ${Math.round(level * 100)} percent`}>
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <span key={i} className={i < activeBars ? MIC_LEVEL_BAR_ON_CLASS : MIC_LEVEL_BAR_OFF_CLASS} />
      ))}
    </div>
  );
}

function PreLobbyContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session') ?? '';

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const previewGenerationRef = useRef(0);
  // Toggling mic/camera should flip the already-open track, not restart the
  // preview — kept in refs so the animation-frame loop and getUserMedia calls
  // (both set up once) always read the latest value without re-subscribing.
  const cameraOnRef = useRef(cameraOn);
  const micOnRef = useRef(micOn);
  cameraOnRef.current = cameraOn;
  micOnRef.current = micOn;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId) return;
    const ac = new AbortController();
    fetchSession(sessionId, ac.signal)
      .then(setSession)
      .catch((err) => {
        if (!ac.signal.aborted) setLoadError(err instanceof Error ? err.message : 'unknown_error');
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn, sessionId]);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  // Opens (or re-opens, on device switch) the camera/mic stream, repopulates
  // the device lists now that labels are available (browsers hide device
  // labels until permission is granted), and starts the mic-level meter.
  // `previewGenerationRef` guards against React Strict Mode's dev-only
  // double-invoke of the mount effect below: two overlapping calls can both
  // be mid-flight on getUserMedia at once, and without this guard whichever
  // one resolves LAST wins and silently overwrites the other's (possibly
  // still-live) stream/state — same class of race live-sessions/page.tsx
  // already guards against for hmsActions.join(), just via a counter instead
  // of a boolean since a device switch can also supersede an in-flight call.
  const startPreview = useCallback(
    async (videoDeviceId?: string, audioDeviceId?: string) => {
      const myGeneration = ++previewGenerationRef.current;
      setMediaError(null);
      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoDeviceId ? { deviceId: { exact: videoDeviceId } } : true,
          audio: audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true,
        });
        if (myGeneration !== previewGenerationRef.current) {
          // Superseded while awaiting permission — release this stream
          // immediately (don't leave a camera light on for a stream nothing
          // references) and leave state untouched for the newer call.
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        stream.getVideoTracks().forEach((t) => { t.enabled = cameraOnRef.current; });
        stream.getAudioTracks().forEach((t) => { t.enabled = micOnRef.current; });
        if (videoRef.current) videoRef.current.srcObject = stream;

        const devices = await navigator.mediaDevices.enumerateDevices();
        const vids = devices.filter((d) => d.kind === 'videoinput');
        const auds = devices.filter((d) => d.kind === 'audioinput');
        setVideoDevices(vids);
        setAudioDevices(auds);
        setSelectedVideoId(stream.getVideoTracks()[0]?.getSettings().deviceId ?? vids[0]?.deviceId ?? '');
        setSelectedAudioId(stream.getAudioTracks()[0]?.getSettings().deviceId ?? auds[0]?.deviceId ?? '');

        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) {
          const audioCtx = new AudioContext();
          audioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(new MediaStream([audioTrack]));
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setMicLevel(Math.min(1, avg / 128));
            rafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch (err) {
        if (myGeneration !== previewGenerationRef.current) return;
        setMediaError(
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'camera_mic_permission_denied'
            : 'camera_mic_unavailable',
        );
      }
    },
    [stopStream],
  );

  useEffect(() => {
    void startPreview();
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleCamera = useCallback(() => {
    setCameraOn((prev) => {
      const next = !prev;
      streamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
      return next;
    });
  }, []);

  const toggleMic = useCallback(() => {
    setMicOn((prev) => {
      const next = !prev;
      streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
      return next;
    });
  }, []);

  const handleJoin = useCallback(() => {
    stopStream();
    router.push(`/live-sessions?session=${sessionId}`);
  }, [router, sessionId, stopStream]);

  if (!isLoaded || (!session && !loadError)) {
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-sm text-dash-text-quiet">Loading your session…</p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className={PAGE_CLASS}>
        <div className={CENTERED_MESSAGE_CLASS}>
          <p className="font-outfit text-lg font-medium text-auth-text">We couldn&apos;t load this session</p>
          <Link href="/sessions-upcoming" className="rounded-[10px] bg-auth-btn px-5 py-2.5 font-outfit text-sm text-white transition-opacity hover:opacity-90">
            Back to Sessions
          </Link>
        </div>
      </div>
    );
  }

  const scheduledAt = session.scheduled_at ? new Date(session.scheduled_at) : null;
  const joinOpensAt = scheduledAt ? scheduledAt.getTime() - JOIN_EARLY_MINUTES * 60 * 1000 : null;
  const canJoin = joinOpensAt !== null && now >= joinOpensAt;
  const msUntilJoin = joinOpensAt !== null ? joinOpensAt - now : 0;

  return (
    <div className={PAGE_CLASS}>
      <header className={HEADER_CLASS}>
        <LyftrrLogo />
        <Link
          href={sessionsPathFor(session.other_party.role)}
          className="ml-auto font-outfit text-sm text-dash-text-quiet transition-opacity hover:opacity-80"
        >
          Back to Sessions
        </Link>
      </header>

      <main className={MAIN_CLASS}>
        <div className={LEFT_COLUMN_CLASS}>
          <h1 className={PAGE_TITLE_CLASS}>Video Pre-Lobby</h1>

          <div className={CAMERA_PREVIEW_CLASS}>
            {cameraOn && !mediaError ? (
              <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover [transform:scaleX(-1)]" />
            ) : (
              <div className={CAMERA_OFF_CLASS}>
                <p className={CAMERA_OFF_TEXT_CLASS}>
                  {mediaError === 'camera_mic_permission_denied'
                    ? 'Camera/microphone access was denied — allow access in your browser to test your setup.'
                    : mediaError === 'camera_mic_unavailable'
                      ? "Couldn't access your camera or microphone."
                      : 'Camera is off'}
                </p>
              </div>
            )}
          </div>

          <div className={CONTROLS_BAR_CLASS}>
            <button type="button" aria-pressed={micOn} onClick={toggleMic} className={micOn ? CONTROL_BUTTON_BASE_CLASS : CONTROL_BUTTON_OFF_CLASS}>
              {micOn ? 'Mic On' : 'Mic Off'}
            </button>
            <button type="button" aria-pressed={cameraOn} onClick={toggleCamera} className={cameraOn ? CONTROL_BUTTON_BASE_CLASS : CONTROL_BUTTON_OFF_CLASS}>
              {cameraOn ? 'Camera On' : 'Camera Off'}
            </button>
          </div>

          <div className={DEVICE_ROW_CLASS}>
            <div className={DEVICE_SELECT_WRAP_CLASS}>
              <label htmlFor="camera-select" className={DEVICE_LABEL_CLASS}>Camera</label>
              <select
                id="camera-select"
                className={DEVICE_SELECT_CLASS}
                value={selectedVideoId}
                onChange={(e) => {
                  setSelectedVideoId(e.target.value);
                  void startPreview(e.target.value, selectedAudioId);
                }}
              >
                {videoDevices.length === 0 ? <option value="">No camera found</option> : null}
                {videoDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || 'Camera'}
                  </option>
                ))}
              </select>
            </div>
            <div className={DEVICE_SELECT_WRAP_CLASS}>
              <label htmlFor="mic-select" className={DEVICE_LABEL_CLASS}>Microphone</label>
              <select
                id="mic-select"
                className={DEVICE_SELECT_CLASS}
                value={selectedAudioId}
                onChange={(e) => {
                  setSelectedAudioId(e.target.value);
                  void startPreview(selectedVideoId, e.target.value);
                }}
              >
                {audioDevices.length === 0 ? <option value="">No microphone found</option> : null}
                {audioDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || 'Microphone'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={MIC_TEST_CLASS}>
            <p className={DEVICE_LABEL_CLASS}>Microphone test — speak to see the level</p>
            <MicLevelMeter level={micLevel} muted={!micOn} />
          </div>
        </div>

        <div className={RIGHT_COLUMN_CLASS}>
          <section className={CARD_CLASS}>
            <h2 className={CARD_TITLE_CLASS}>{canJoin ? 'Ready to join' : 'Session starts in'}</h2>
            {!canJoin ? <p className={COUNTDOWN_VALUE_CLASS}>{formatCountdown(msUntilJoin)}</p> : null}
            <p className={CARD_SUBTITLE_CLASS}>
              {scheduledAt
                ? scheduledAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                : 'Scheduled time unavailable'}
            </p>
          </section>

          <section className={CARD_CLASS}>
            <h2 className={CARD_TITLE_CLASS}>Topic brief</h2>
            <p className={CARD_SUBTITLE_CLASS}>{session.topic}</p>
            <p className={TOPIC_NOTE_CLASS}>
              {session.topic_notes?.trim() ? session.topic_notes : 'No additional notes were added at booking.'}
            </p>
          </section>

          <button type="button" disabled={!canJoin} onClick={handleJoin} className={JOIN_BUTTON_CLASS}>
            {canJoin ? 'Join Session' : `Available ${JOIN_EARLY_MINUTES} min before start`}
          </button>
        </div>
      </main>
    </div>
  );
}

export default function VideoPreLobbyPage() {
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
      <PreLobbyContent />
    </Suspense>
  );
}
