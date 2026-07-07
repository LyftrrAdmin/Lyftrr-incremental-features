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

const HEADER_LYFTRR_LOGO_CLASS =
  'box-border h-[26.547916412353516px] w-[26.5500545501709px] shrink-0 object-contain opacity-100';

const HEADER_LYFTRR_LINK_CLASS = 'relative block h-[26.547916412353516px] w-[150px] shrink-0';

const HEADER_LYFTRR_TEXT_CLASS =
  'absolute left-[37.58px] top-[4.73px] box-border flex h-[20.199966430664062px] w-[112.41429138183594px] shrink-0 items-center opacity-100 font-display text-[20px] font-extrabold leading-[20.199966430664062px] tracking-[0.08em] text-[#FFFFFF]';

const HEADER_LYFTRR_LIVE_DIVIDER_CLASS =
  'absolute left-[214px] top-[16px] box-border h-[41.000000000000036px] w-0 border-l-[0.4px] border-solid border-[#FFFFFF] opacity-100';

const HEADER_LIVE_DOT_CLASS =
  'absolute left-[236px] top-[28px] box-border h-3 w-3 shrink-0 rounded-full bg-[#32D700] opacity-100';

const HEADER_LIVE_TITLE_CLASS =
  'absolute left-[262px] top-[14px] box-border flex h-[20px] w-[200px] items-center opacity-100 align-middle font-outfit text-[20px] font-light leading-[20px] tracking-[0.35px] text-[#FFFFFF]';

const HEADER_LIVE_SUBTITLE_CLASS =
  'absolute left-[262px] top-[42px] box-border flex h-[15px] w-[143px] items-center opacity-100 font-outfit text-[12px] font-normal leading-[100%] tracking-[0] text-[#888888]';

const HEADER_TIMER_CLASS =
  'absolute left-[632px] top-[17px] box-border h-[40px] w-[177px] rounded-[9.54px] bg-[#1D232B] opacity-100';

const HEADER_TIMER_ICON_CLASS =
  'absolute left-[644px] top-[28px] box-border h-[20px] w-[20px] shrink-0 object-contain opacity-100';

function TimerIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/timer-outline-icon.png" alt="" className={HEADER_TIMER_ICON_CLASS} aria-hidden />
  );
}

const HEADER_TIMER_TEXT_CLASS =
  'absolute left-[672px] top-[20px] box-border flex h-[33px] w-[123px] items-center justify-center opacity-100 align-middle text-center font-outfit text-[19.09px] font-normal leading-[31.81px] tracking-[0] brand-gradient-text';

const HEADER_LEAVE_SESSION_CLASS =
  'absolute left-[1257px] top-[20px] box-border flex h-[34px] w-[143px] items-center justify-center gap-2 rounded-[12px] bg-[#4D3838] pt-3 pr-[19.68px] pb-3 pl-[19.69px] opacity-100 transition-opacity hover:opacity-90';

const HEADER_LEAVE_SESSION_TEXT_CLASS =
  'flex h-[24px] w-[99px] items-center justify-center text-center font-outfit text-[16px] font-normal leading-[24px] tracking-[0] text-[#FF6565]';

const VIDEO_MAIN_CLASS =
  'absolute left-[40px] top-[92px] box-border h-[587px] w-[984px] overflow-hidden rounded-[20px] bg-dash-card-bg opacity-100';

const VIDEO_MAIN_OVERLAY_CLASS =
  'pointer-events-none absolute inset-0 opacity-100 [background:linear-gradient(180deg,rgba(0,0,0,0)_20.27%,#000000_125.04%)]';

const VIDEO_FULLSCREEN_BUTTON_CLASS =
  'absolute left-[966px] top-[117px] box-border flex h-[30px] w-[30px] items-center justify-center p-0 opacity-100 transition-opacity hover:opacity-80';

const VIDEO_PARTICIPANT_NAME_CLASS =
  'absolute left-[71px] top-[634px] box-border flex h-[15px] w-[65px] items-center opacity-100 font-outfit text-[12px] font-normal leading-[100%] tracking-[0] text-[#FFFFFF]';

const VIDEO_PARTICIPANT_BADGE_CLASS =
  'absolute left-[61px] top-[632px] box-border h-[21px] w-[108px] rounded-[8px] bg-[#0000004D] opacity-100';

const VIDEO_PARTICIPANT_SIGNAL_CLASS =
  'absolute left-[141px] top-[637px] box-border h-[9px] w-[14px] shrink-0 object-contain opacity-100';

const VIDEO_PIP_CLASS =
  'absolute left-[736px] top-[425px] box-border h-[164px] w-[273px] overflow-hidden rounded-[20px] opacity-100 relative';

const VIDEO_PIP_BADGE_CLASS =
  'absolute left-[751px] top-[632px] box-border h-[21px] w-[55px] rounded-[8px] bg-[#0000004D] opacity-100';

const VIDEO_PIP_TEXT_CLASS =
  'absolute left-[761px] top-[634px] box-border flex h-[15px] w-[20px] items-center opacity-100 font-outfit text-[12px] font-normal leading-[100%] tracking-[0] text-[#FFFFFF]';

const VIDEO_PIP_MIC_CLASS =
  'absolute left-[784px] top-[636px] box-border h-[12px] w-[12px] shrink-0 object-contain opacity-100';

const CONTROLS_BAR_CLASS =
  'absolute left-[43px] top-[701px] box-border h-[76px] w-[981px] rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#323A4533] opacity-100';

const CONTROL_BUTTON_BASE_CLASS =
  'box-border flex h-[37px] shrink-0 items-center justify-center rounded-[8px] bg-[#0000004D] opacity-100 text-text-secondary transition-opacity hover:opacity-80';

const CONTROL_BUTTON_MIC_CLASS =
  'absolute left-[216px] top-[720px] w-[80px]';

const CONTROL_BUTTON_MIC_LABEL_CLASS =
  'absolute left-[234px] top-[729px] box-border flex h-[15px] w-[24px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD] pointer-events-none';

const CONTROL_BUTTON_MIC_ICON_CLASS =
  'absolute left-[261px] top-[731px] box-border h-[16px] w-[16px] shrink-0 object-contain opacity-100 pointer-events-none';

const CONTROL_BUTTON_CAMERA_CLASS =
  'absolute left-[308px] top-[720px] w-[119px]';

const CONTROL_BUTTON_CAMERA_LABEL_CLASS =
  'absolute left-[326px] top-[729px] box-border flex h-[15px] w-[62px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD] pointer-events-none';

const CONTROL_BUTTON_CAMERA_ICON_CLASS =
  'absolute left-[392px] top-[730px] box-border h-[18px] w-[18px] shrink-0 object-contain opacity-100 pointer-events-none';

const CONTROL_BUTTON_SHARE_CLASS =
  'absolute left-[439px] top-[720px] w-[112px]';

const CONTROL_BUTTON_SHARE_LABEL_CLASS =
  'absolute left-[457px] top-[729px] box-border flex h-[15px] w-[62px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD] pointer-events-none';

const CONTROL_BUTTON_SHARE_ICON_CLASS =
  'absolute left-[523px] top-[730px] box-border h-[18px] w-[18px] shrink-0 object-contain opacity-100 pointer-events-none';

const CONTROL_BUTTON_HAND_CLASS =
  'absolute left-[563px] top-[720px] w-[144px]';

const CONTROL_BUTTON_HAND_LABEL_CLASS =
  'absolute left-[581px] top-[729px] box-border flex h-[15px] w-[73px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD] pointer-events-none';

const CONTROL_BUTTON_HAND_ICON_CLASS =
  'absolute left-[665px] top-[728px] box-border h-[20px] w-[20px] shrink-0 object-contain opacity-100 pointer-events-none';

const CONTROL_BUTTON_HIDE_CHAT_CLASS =
  'absolute left-[719px] top-[720px] w-[133px]';

const CONTROL_BUTTON_HIDE_CHAT_LABEL_CLASS =
  'absolute left-[737px] top-[729px] box-border flex h-[15px] w-[73px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#DDDDDD] pointer-events-none';

const CONTROL_BUTTON_HIDE_CHAT_ICON_CLASS =
  'absolute left-[814px] top-[729px] box-border h-[19px] w-[19px] shrink-0 object-contain opacity-100 pointer-events-none';

const SESSION_AGENDA_CLASS =
  'absolute left-[43px] top-[803px] z-0 box-border h-[224px] w-[981px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const SESSION_AGENDA_TITLE_CLASS =
  'absolute left-[71px] top-[821px] z-10 box-border flex h-[28px] w-[190px] items-center opacity-100 align-middle font-outfit text-[16px] font-normal leading-[60px] tracking-[0] text-[#FFFFFF]';

const SESSION_AGENDA_SUBTITLE_CLASS =
  'absolute left-[71px] top-[846px] z-10 box-border flex h-[28px] w-[384px] items-center opacity-100 align-middle font-outfit text-[12px] font-light leading-[60px] tracking-[0] text-[#A7A3A3]';

const SESSION_AGENDA_ACTIVE_ITEM_TEXT_CLASS =
  'absolute left-[71px] top-[885px] z-10 box-border flex h-[28px] w-[171px] items-center opacity-100 align-middle font-outfit text-[14px] font-light leading-[60px] tracking-[0] brand-gradient-text';

const SESSION_AGENDA_SKILL_GAP_TEXT_CLASS =
  'absolute left-[71px] top-[925px] z-10 box-border flex h-[28px] w-[171px] items-center opacity-100 align-middle font-outfit text-[14px] font-light leading-[60px] tracking-[0] text-[#A7A3A3]';

const SESSION_AGENDA_ACTION_PLAN_TEXT_CLASS =
  'absolute left-[71px] top-[961px] z-10 box-border flex h-[28px] w-[297px] items-center opacity-100 align-middle font-outfit text-[14px] font-light leading-[60px] tracking-[0] text-[#A7A3A3]';

const SESSION_AGENDA_ACTIVE_ITEM_BG_CLASS =
  'absolute left-[60px] top-[882px] z-[5] box-border h-[35px] w-[931px] rounded-[10px] bg-[#1D232B] opacity-100';

const SESSION_AGENDA_PLAY_ICON_CLASS =
  'absolute left-[955px] top-[891px] z-10 box-border h-[17.007088508605957px] w-[19.117893371582031px] opacity-100';

const SESSION_AGENDA_PLAY_ARROW_CLASS =
  'absolute left-[2.83px] top-[1.42px] box-border h-[14.167088508605957px] w-[13.457893371582031px] opacity-100';

const PAGE_CLASS = 'relative min-h-[max(100vh,1086px)] w-full bg-[#060E16]';

const CHAT_SIDEBAR_CLASS =
  'absolute left-[1051px] top-[92px] box-border flex h-[844px] w-[349px] flex-col overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100 shadow-[0px_0px_15px_0px_#00000014]';

const CHAT_TITLE_CLASS =
  'absolute left-[1078px] top-[113px] z-10 box-border flex h-[28px] w-[54px] items-center justify-center opacity-100 text-center align-middle font-outfit text-[16px] font-normal leading-[60px] tracking-[0] text-[#FFFFFF]';

const CHAT_DIVIDER_CLASS =
  'absolute left-[1055px] top-[153px] z-10 box-border h-0 w-[345.0000000000013px] border-t border-solid border-[#393838] opacity-100';

const CHAT_MESSAGES_LIST_CLASS =
  'absolute left-[1070px] top-[193px] z-10 box-border flex h-[552px] w-[311px] flex-col gap-4 overflow-y-auto opacity-100';

const CHAT_MESSAGE_BUBBLE_INCOMING_CLASS =
  'box-border flex h-[48px] w-[204px] items-center rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] bg-[#262626] p-3 opacity-100';

const CHAT_MESSAGE_AUDIBLE_QUESTION_TEXT_CLASS =
  'box-border flex h-[24px] w-[168px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[24px] tracking-[0] text-[#FFFFFF]';

const CHAT_MESSAGE_BUBBLE_AUDIBLE_CLASS =
  'box-border flex h-[48px] w-[97px] items-center justify-center rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] bg-[#DEDEDE33] p-3 opacity-100 font-outfit text-sm text-white -rotate-180';

const CHAT_AVATAR_CLASS =
  'box-border h-[50px] w-[50px] shrink-0 rounded-full object-cover opacity-100';

const CHAT_MESSAGE_TIME_CLASS =
  'box-border flex h-[18px] w-[52px] items-center opacity-100 font-outfit text-[14px] font-normal leading-[100%] tracking-[0] text-[#BBBABD]';

const CHAT_MESSAGE_TIME_ROW_CLASS = 'mt-1 flex items-center gap-1';

const CHAT_MESSAGE_TIME_ICON_CLASS =
  'box-border h-[14px] w-[14px] shrink-0 object-contain opacity-100';

const SESSION_RECORDING_ON_BG_CLASS =
  'absolute left-[1051px] top-[956px] z-10 box-border flex h-[37px] w-[349px] items-center justify-center gap-2 rounded-[8px] bg-[#3D3D3D] px-[19.69px] py-3 pr-[19.68px] opacity-100';

const SESSION_RECORDING_ON_TEXT_CLASS =
  'box-border flex h-[24px] w-[166px] items-center justify-center opacity-100 text-center align-middle font-outfit text-[16px] font-normal leading-[24px] tracking-[0] text-[#989898]';

const SESSION_RECORDING_ON_ELLIPSE_CLASS =
  'box-border h-[8.99609375px] w-[8.99609375px] shrink-0 rounded-full bg-[#989898] opacity-100';

const CHAT_SEARCH_BG_CLASS =
  'relative box-border h-[50px] w-[251.99998474121094px] rounded-[100px] bg-[#354749] opacity-100';

const CHAT_SEARCH_INPUT_CLASS =
  'absolute left-[26px] top-[16px] box-border h-[18px] w-[131px] bg-transparent font-outfit text-[14px] font-light leading-[100%] tracking-[0] text-[#93A9A2] outline-none placeholder:font-outfit placeholder:text-[14px] placeholder:font-light placeholder:leading-[100%] placeholder:tracking-[0] placeholder:text-[#93A9A2]';

const CHAT_INPUT_ROW_CLASS = 'relative box-border h-[50px] w-[311px] opacity-100';

const CHAT_SEND_BUTTON_CLASS =
  'absolute left-[264px] top-[1.5px] box-border flex h-[47px] w-[47px] items-center justify-center rounded-full bg-[#0D3D49] opacity-100 transition-opacity hover:opacity-90';

const CHAT_SEND_ICON_CLASS =
  'pointer-events-none absolute left-[276px] top-[13.5px] box-border h-6 w-6 object-contain opacity-100';

const CHAT_IMAGE_ICON_CLASS =
  'box-border h-5 w-5 object-contain opacity-100';

const CHAT_IMAGE_BUTTON_CLASS =
  'absolute left-[212px] top-[15px] box-border flex h-5 w-5 items-center justify-center p-0 opacity-100 transition-opacity hover:opacity-80';

const CHAT_ATTACH_ICON_CLASS =
  'box-border h-[19px] w-[19px] object-contain opacity-100';

const CHAT_ATTACH_BUTTON_CLASS =
  'absolute left-[183px] top-[15px] box-border flex h-[19px] w-[19px] items-center justify-center p-0 opacity-100 transition-opacity hover:opacity-80';

function LyftrrLogo() {
  return (
    <Link href="/dashboardsubscriptionuser" className={HEADER_LYFTRR_LINK_CLASS}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/lyftrr-logo.png" alt="" className={HEADER_LYFTRR_LOGO_CLASS} aria-hidden />
      <span className={HEADER_LYFTRR_TEXT_CLASS}>LYFTRR</span>
    </Link>
  );
}

function LiveDot() {
  return <span className={HEADER_LIVE_DOT_CLASS} aria-hidden />;
}

function MicIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      {muted ? (
        <>
          <path strokeLinecap="round" d="M9 9v3a3 3 0 005.12 2.12M15 9V5a3 3 0 00-6 0v4" />
          <path strokeLinecap="round" d="M12 19v3M8 23h8M5 5l14 14" />
          <path strokeLinecap="round" d="M12 14a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3z" />
        </>
      ) : (
        <>
          <rect x="9" y="2" width="6" height="11" rx="3" />
          <path strokeLinecap="round" d="M5 10a7 7 0 0014 0M12 18v3M8 21h8" />
        </>
      )}
    </svg>
  );
}

function CameraIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      {off ? (
        <>
          <path strokeLinecap="round" d="M2 7l3-2h11l3 2v10l-3 2H5l-3-2V7z" />
          <path strokeLinecap="round" d="M5 5l14 14" />
        </>
      ) : (
        <>
          <path strokeLinecap="round" d="M2 7l3-2h11l3 2v10l-3 2H5l-3-2V7z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path strokeLinecap="round" d="M8 20h8M12 16v4" />
    </svg>
  );
}

function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 11V6a2 2 0 114 0v5M11 10V5a2 2 0 114 0v6M15 11V7a2 2 0 114 0v8a5 5 0 01-5 5h-1a5 5 0 01-5-5v-3" />
    </svg>
  );
}

function ChatSlashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" d="M21 12a8 8 0 01-8 8H6l-4 3V12a8 8 0 018-8h5" />
      <path strokeLinecap="round" d="M5 5l14 14" />
    </svg>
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
      <svg
        viewBox="0 0 14 15"
        fill="none"
        className={SESSION_AGENDA_PLAY_ARROW_CLASS}
        aria-hidden
      >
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
  children,
  className = '',
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`${CONTROL_BUTTON_BASE_CLASS} ${active ? 'text-accent-cyan' : ''} ${className}`}
    >
      {children}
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
      <header className="relative h-[73px] shrink-0 bg-[#060E16] shadow-[0px_0px_15px_0px_#DBDBDB26]">
        <LiveDot />
        <div className={HEADER_LYFTRR_LIVE_DIVIDER_CLASS} aria-hidden />
        <span className={HEADER_LIVE_TITLE_CLASS}>LIVE: Arun Kumar</span>
        <p className={HEADER_LIVE_SUBTITLE_CLASS}>1:1 Career Strategy Session</p>
        <div className={HEADER_TIMER_CLASS} aria-hidden />
        <TimerIcon />
        <span className={HEADER_TIMER_TEXT_CLASS}>20:24 / 60:00</span>
        <Link href="/sessions-upcoming" className={HEADER_LEAVE_SESSION_CLASS}>
          <span className={HEADER_LEAVE_SESSION_TEXT_CLASS}>Leave Session</span>
        </Link>
        <div className="relative flex h-full w-full items-center px-6 lg:px-10">
          <LyftrrLogo />
        </div>
      </header>

      {/* Video */}
      <div className={VIDEO_MAIN_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/arun-kumar-avatar.png"
          alt="Arun Kumar"
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div className={VIDEO_MAIN_OVERLAY_CLASS} aria-hidden />
      </div>

      <div className={VIDEO_PIP_CLASS}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/myra-smith-avatar.png"
          alt="You"
          className="h-full w-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
      </div>

      <div className={VIDEO_PIP_BADGE_CLASS} aria-hidden />
      <span className={VIDEO_PIP_TEXT_CLASS}>You</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/microphone-mute-icon.png" alt="" className={VIDEO_PIP_MIC_CLASS} aria-hidden />

      <button type="button" aria-label="Fullscreen" className={VIDEO_FULLSCREEN_BUTTON_CLASS}>
        <FullscreenIcon />
      </button>

      <div className={VIDEO_PARTICIPANT_BADGE_CLASS} aria-hidden />
      <span className={VIDEO_PARTICIPANT_NAME_CLASS}>Arun Kumar</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/mobile-signal-icon.png" alt="" className={VIDEO_PARTICIPANT_SIGNAL_CLASS} aria-hidden />

      {/* Controls */}
      <div className={CONTROLS_BAR_CLASS} aria-hidden />

      <ControlButton
        label="Toggle microphone"
        active={micOn}
        onClick={() => setMicOn((v) => !v)}
        className={CONTROL_BUTTON_MIC_CLASS}
      />
      <span className={CONTROL_BUTTON_MIC_LABEL_CLASS}>Mic</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/control-mic-icon.png" alt="" className={CONTROL_BUTTON_MIC_ICON_CLASS} aria-hidden />

      <ControlButton
        label="Toggle camera"
        active={cameraOn}
        onClick={() => setCameraOn((v) => !v)}
        className={CONTROL_BUTTON_CAMERA_CLASS}
      />
      <span className={CONTROL_BUTTON_CAMERA_LABEL_CLASS}>Camera</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/control-camera-icon.png" alt="" className={CONTROL_BUTTON_CAMERA_ICON_CLASS} aria-hidden />

      <ControlButton
        label="Share screen"
        active={sharing}
        onClick={() => setSharing((v) => !v)}
        className={CONTROL_BUTTON_SHARE_CLASS}
      />
      <span className={CONTROL_BUTTON_SHARE_LABEL_CLASS}>Share</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/control-share-icon.png" alt="" className={CONTROL_BUTTON_SHARE_ICON_CLASS} aria-hidden />

      <ControlButton
        label="Raise hand"
        active={handRaised}
        onClick={() => setHandRaised((v) => !v)}
        className={CONTROL_BUTTON_HAND_CLASS}
      />
      <span className={CONTROL_BUTTON_HAND_LABEL_CLASS}>Raise Hand</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/control-hand-icon.png" alt="" className={CONTROL_BUTTON_HAND_ICON_CLASS} aria-hidden />

      <ControlButton
        label="Hide chat"
        active={!chatHidden}
        onClick={() => setChatHidden((v) => !v)}
        className={CONTROL_BUTTON_HIDE_CHAT_CLASS}
      />
      <span className={CONTROL_BUTTON_HIDE_CHAT_LABEL_CLASS}>Hide Chat</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/control-hide-chat-icon.png" alt="" className={CONTROL_BUTTON_HIDE_CHAT_ICON_CLASS} aria-hidden />

      {/* Session Agenda */}
      <section className={SESSION_AGENDA_CLASS} aria-hidden />
      <h2 className={SESSION_AGENDA_TITLE_CLASS}>Session Agenda</h2>
      <p className={SESSION_AGENDA_SUBTITLE_CLASS}>In this session we will be covering</p>
      <span className={SESSION_AGENDA_ACTIVE_ITEM_TEXT_CLASS}>Trajectory review (10 mins)</span>
      <span className={SESSION_AGENDA_SKILL_GAP_TEXT_CLASS}>Skill gap analysis (15 mins)</span>
      <span className={SESSION_AGENDA_ACTION_PLAN_TEXT_CLASS}>Action plan creation (20 mins)</span>
      <div className={SESSION_AGENDA_ACTIVE_ITEM_BG_CLASS} aria-hidden />
      <PlayIcon />

      <div className={SESSION_RECORDING_ON_BG_CLASS}>
        <span className={SESSION_RECORDING_ON_ELLIPSE_CLASS} aria-hidden />
        <span className={SESSION_RECORDING_ON_TEXT_CLASS}>Session recording is ON</span>
      </div>

      {/* Chat sidebar */}
      {!chatHidden && (
        <>
          <h2 className={CHAT_TITLE_CLASS}>Chat</h2>
          <div className={CHAT_DIVIDER_CLASS} aria-hidden />
          <aside className={CHAT_SIDEBAR_CLASS}>
            <div className="mt-auto p-4">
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
                <button type="button" aria-label="Attach file" className={CHAT_ATTACH_BUTTON_CLASS}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/chat-attach-icon.png" alt="" className={CHAT_ATTACH_ICON_CLASS} aria-hidden />
                </button>
                <button type="button" aria-label="Attach image" className={CHAT_IMAGE_BUTTON_CLASS}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/chat-image-icon.png" alt="" className={CHAT_IMAGE_ICON_CLASS} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Send message"
                  onClick={sendMessage}
                  className={CHAT_SEND_BUTTON_CLASS}
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/chat-send-icon.png" alt="" className={CHAT_SEND_ICON_CLASS} aria-hidden />
              </div>
            </div>
          </aside>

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
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/images/chat-time-icon.png" alt="" className={CHAT_MESSAGE_TIME_ICON_CLASS} aria-hidden />
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
