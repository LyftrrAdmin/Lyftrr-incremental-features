'use client';

import Link from 'next/link';
import { useState } from 'react';

type ChatMessage = {
  id: string;
  sender: 'lifter' | 'you';
  text: string;
  time: string;
};

const INITIAL_MESSAGES: ChatMessage[] = [
  { id: '1', sender: 'lifter', text: 'Am I audible?', time: '2:30 PM' },
  { id: '2', sender: 'you', text: 'Audible', time: '2:31 PM' },
  { id: '3', sender: 'lifter', text: 'www.pmcourses26.com', time: '2:30 PM' },
  { id: '4', sender: 'lifter', text: 'www.pmcourses26.com', time: '2:30 PM' },
  { id: '5', sender: 'lifter', text: 'www.pmcourses26.com', time: '2:30 PM' },
  { id: '6', sender: 'lifter', text: 'www.pmcourses26.com', time: '2:30 PM' },
];

const AGENDA_ITEMS = [
  { id: 'trajectory', label: 'Trajectory review (10 mins)', active: true },
  { id: 'skill-gap', label: 'Skill gap analysis (15 mins)', active: false },
  { id: 'action-plan', label: 'Action plan creation (20 mins)', active: false },
] as const;

const PAGE_CLASS = 'flex min-h-screen w-full flex-col bg-dash-header-bg';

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
  'flex h-[34px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-[#4D3838] px-4 transition-opacity hover:opacity-90 sm:px-5';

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

const VIDEO_PARTICIPANT_SIGNAL_CLASS = 'h-[9px] w-[14px] shrink-0 object-contain';

const VIDEO_PIP_CLASS =
  'absolute bottom-4 right-4 h-[28%] max-h-[164px] w-[26%] max-w-[273px] min-w-[110px] overflow-hidden rounded-[20px]';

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

const CHAT_MESSAGE_AUDIBLE_QUESTION_TEXT_CLASS =
  'font-outfit text-[14px] font-normal leading-[24px] tracking-[0] text-white';

const CHAT_MESSAGE_BUBBLE_AUDIBLE_CLASS =
  'box-border flex items-center justify-center rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] bg-[#DEDEDE33] p-3 font-outfit text-sm text-white -rotate-180';

const CHAT_AVATAR_CLASS = 'box-border h-[40px] w-[40px] shrink-0 rounded-full object-cover';

const CHAT_MESSAGE_TIME_CLASS =
  'font-outfit text-[12px] font-normal leading-[100%] tracking-[0] text-[#BBBABD]';

const CHAT_MESSAGE_TIME_ROW_CLASS = 'mt-1 flex items-center gap-1';

const CHAT_MESSAGE_TIME_ICON_CLASS = 'box-border h-[14px] w-[14px] shrink-0 object-contain';

const CHAT_INPUT_ROW_CLASS = 'flex shrink-0 items-center gap-2 border-t border-solid border-[#393838] p-4';

const CHAT_SEARCH_BG_CLASS =
  'relative flex h-[50px] flex-1 items-center gap-2 rounded-[100px] bg-[#354749] px-4';

const CHAT_SEARCH_INPUT_CLASS =
  'min-w-0 flex-1 bg-transparent font-outfit text-[14px] font-light leading-[100%] tracking-[0] text-[#93A9A2] outline-none placeholder:font-outfit placeholder:text-[14px] placeholder:font-light placeholder:text-[#93A9A2]';

const CHAT_ICON_BUTTON_CLASS = 'flex h-5 w-5 shrink-0 items-center justify-center transition-opacity hover:opacity-80';

const CHAT_IMAGE_ICON_CLASS = 'box-border h-5 w-5 object-contain';

const CHAT_ATTACH_ICON_CLASS = 'box-border h-[19px] w-[19px] object-contain';

const CHAT_SEND_BUTTON_CLASS =
  'flex h-[47px] w-[47px] shrink-0 items-center justify-center rounded-full bg-[#0D3D49] transition-opacity hover:opacity-90';

const CHAT_SEND_ICON_CLASS = 'pointer-events-none h-6 w-6 object-contain';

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

export default function LiveSessionPage() {
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [chatHidden, setChatHidden] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');

  function sendMessage() {
    const text = draft.trim();
    if (!text) return;
    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        sender: 'you',
        text,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      },
    ]);
    setDraft('');
  }

  return (
    <div className={PAGE_CLASS}>
      {/* Header */}
      <header className={HEADER_CLASS}>
        <LyftrrLogo />
        <div className={HEADER_LIVE_INFO_CLASS}>
          <LiveDot />
          <div>
            <p className={HEADER_LIVE_TITLE_CLASS}>LIVE: Arun Kumar</p>
            <p className={HEADER_LIVE_SUBTITLE_CLASS}>1:1 Career Strategy Session</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-3 sm:gap-4">
          <div className={HEADER_TIMER_CLASS}>
            <TimerIcon />
            <span className={HEADER_TIMER_TEXT_CLASS}>20:24 / 60:00</span>
          </div>
          <Link href="/sessions-upcoming" className={HEADER_LEAVE_SESSION_CLASS}>
            <span className={HEADER_LEAVE_SESSION_TEXT_CLASS}>Leave Session</span>
          </Link>
        </div>
      </header>

      <main className={MAIN_CLASS}>
        <div className={LEFT_COLUMN_CLASS}>
          {/* Video */}
          <div className={VIDEO_MAIN_CLASS}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/arun-kumar-avatar.png"
              alt="Arun Kumar"
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
            <div className={VIDEO_MAIN_OVERLAY_CLASS} aria-hidden />

            <div className={VIDEO_PIP_CLASS}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/myra-smith-avatar.png"
                alt="You"
                className="h-full w-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" aria-hidden />
              <div className={VIDEO_PIP_BADGE_CLASS}>
                <span className={VIDEO_PIP_TEXT_CLASS}>You</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/microphone-mute-icon.png" alt="" className={VIDEO_PIP_MIC_CLASS} aria-hidden />
              </div>
            </div>

            <button type="button" aria-label="Fullscreen" className={VIDEO_FULLSCREEN_BUTTON_CLASS}>
              <FullscreenIcon />
            </button>

            <div className={VIDEO_PARTICIPANT_BADGE_CLASS}>
              <span className={VIDEO_PARTICIPANT_NAME_CLASS}>Arun Kumar</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/mobile-signal-icon.png" alt="" className={VIDEO_PARTICIPANT_SIGNAL_CLASS} aria-hidden />
            </div>
          </div>

          {/* Controls */}
          <div className={CONTROLS_BAR_CLASS}>
            <ControlButton
              label="Mic"
              active={micOn}
              onClick={() => setMicOn((v) => !v)}
              icon="/images/control-mic-icon.png"
            />
            <ControlButton
              label="Camera"
              active={cameraOn}
              onClick={() => setCameraOn((v) => !v)}
              icon="/images/control-camera-icon.png"
            />
            <ControlButton
              label="Share"
              active={sharing}
              onClick={() => setSharing((v) => !v)}
              icon="/images/control-share-icon.png"
            />
            <ControlButton
              label="Raise Hand"
              active={handRaised}
              onClick={() => setHandRaised((v) => !v)}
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

        {/* Chat sidebar */}
        {!chatHidden && (
          <div className={RIGHT_COLUMN_CLASS}>
            <aside className={CHAT_SIDEBAR_CLASS}>
              <h2 className={CHAT_TITLE_CLASS}>Chat</h2>

              <div className={CHAT_MESSAGES_LIST_CLASS}>
                {messages.map((msg) => {
                  const isYou = msg.sender === 'you';
                  return (
                    <div key={msg.id} className={`flex gap-2 ${isYou ? 'flex-row-reverse' : ''}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={isYou ? '/images/myra-smith-avatar.png' : '/images/arun-kumar-avatar.png'}
                        alt=""
                        className={CHAT_AVATAR_CLASS}
                        aria-hidden
                      />
                      <div className={`flex max-w-[75%] flex-col ${isYou ? 'items-end' : 'items-start'}`}>
                        <div
                          className={
                            msg.text === 'Audible'
                              ? CHAT_MESSAGE_BUBBLE_AUDIBLE_CLASS
                              : isYou
                                ? 'rounded-2xl bg-elevated px-3 py-2 font-outfit text-sm text-white'
                                : CHAT_MESSAGE_BUBBLE_INCOMING_CLASS
                          }
                        >
                          {msg.text === 'Audible' ? (
                            <span className="rotate-180">{msg.text}</span>
                          ) : msg.text === 'Am I audible?' ? (
                            <span className={CHAT_MESSAGE_AUDIBLE_QUESTION_TEXT_CLASS}>{msg.text}</span>
                          ) : (
                            <span className="font-outfit text-sm text-dash-text-body">{msg.text}</span>
                          )}
                        </div>
                        <div className={`${CHAT_MESSAGE_TIME_ROW_CLASS} ${isYou ? 'justify-end' : ''}`}>
                          <span className={CHAT_MESSAGE_TIME_CLASS}>{msg.time}</span>
                          {msg.text !== 'Audible' ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src="/images/chat-time-icon.png" alt="" className={CHAT_MESSAGE_TIME_ICON_CLASS} aria-hidden />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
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
                  <button type="button" aria-label="Attach file" className={CHAT_ICON_BUTTON_CLASS}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/chat-attach-icon.png" alt="" className={CHAT_ATTACH_ICON_CLASS} aria-hidden />
                  </button>
                  <button type="button" aria-label="Attach image" className={CHAT_ICON_BUTTON_CLASS}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/chat-image-icon.png" alt="" className={CHAT_IMAGE_ICON_CLASS} aria-hidden />
                  </button>
                </div>
                <button type="button" aria-label="Send message" onClick={sendMessage} className={CHAT_SEND_BUTTON_CLASS}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/chat-send-icon.png" alt="" className={CHAT_SEND_ICON_CLASS} aria-hidden />
                </button>
              </div>
            </aside>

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
