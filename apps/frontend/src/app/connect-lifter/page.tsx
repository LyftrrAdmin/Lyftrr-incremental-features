'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useUser } from '@/lib/clerk-react';
import { Avatar } from '@/components/ui/Avatar';

const NAV_LINKS = [
  { label: 'Dashboard', href: '/dashboardsubscriptionuser' },
  { label: 'Rise', href: '/dashboardrise' },
  { label: 'Connect', href: '/connect-lifter' },
  { label: 'Feeds', href: '/dashboardsubscriptionuser#feeds' },
] as const;

const NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:-left-[3px] after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_CONNECT_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:left-[2px] after:top-[53px] after:h-[7px] after:w-[70px] after:rounded-b-[5px] after:rounded-t-none after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_ACTIVE_UNDERLINE_CLASS =
  'after:absolute after:left-0 after:top-[53px] after:h-[7px] after:w-[93.99999237060547px] after:bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] after:opacity-100 after:content-[""]';

const NAV_BAR_CLASS =
  'absolute left-[471px] top-[26px] box-border hidden h-[28px] w-[575px] items-center gap-[80px] opacity-100 md:flex';

const NAV_RISE_ACTIVE_UNDERLINE_CLASS =
  'pointer-events-none absolute left-[500.37px] top-[79px] z-10 h-[7px] w-[61.63426971435547px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]';

const HEADER_LYFTRR_LOGO_CLASS =
  'box-border h-[26.547916412353516px] w-[26.5500545501709px] shrink-0 object-contain opacity-100';

const HEADER_LYFTRR_LINK_CLASS = 'relative block h-[26.547916412353516px] w-[150px] shrink-0';

const HEADER_LYFTRR_TEXT_CLASS =
  'absolute left-[37.58px] top-[4.73px] box-border flex h-[20.199966430664062px] w-[112.4154052734375px] shrink-0 items-center opacity-100 font-display text-[20px] font-extrabold leading-[20.199966430664062px] tracking-[0.08em] text-[#FFFFFF]';

const HEADER_ACCOUNT_NAME_CLASS =
  'flex h-[20px] w-[68px] shrink-0 items-center truncate text-[14px] font-medium leading-[20px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const HEADER_ACCOUNT_AVATAR_CLASS =
  '!box-border !h-[29px] !w-[29px] shrink-0 !rounded-full !object-cover opacity-100';

const HEADER_ACCOUNT_CHEVRON_CLASS = 'relative h-[16px] w-[16px] shrink-0 opacity-100';

const HEADER_ACCOUNT_CHEVRON_ICON_CLASS = 'absolute left-[4px] top-[6px] h-[4px] w-[8px] opacity-100';

const HEADER_ACTIONS_CLASS = 'absolute left-[1210px] top-[20px] flex items-center';

const HEADER_NOTIFICATION_BUTTON_CLASS =
  'box-border flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-elevated text-text-primary opacity-100 transition-colors hover:bg-surface';

const HEADER_NOTIFICATION_BELL_CLASS = 'h-[15px] w-[15px] opacity-100';

const HEADER_ACCOUNT_BUTTON_CLASS =
  'absolute left-[1257px] top-[20px] box-border flex h-[36px] w-[143px] shrink-0 items-center gap-1.5 rounded-[9999px] py-[10px] pl-[10px] pr-[24px] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] transition-opacity hover:opacity-90';

const CONNECT_PAGE_TITLE_CLASS =
  'absolute left-[38px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-normal text-white opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PAGE_SUBTITLE_CLASS =
  'absolute left-[41px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_PAGE_BREADCRUMB_CLASS =
  'absolute left-[1184px] top-[137px] z-10 box-border flex h-[20px] w-[216px] items-center justify-end text-right text-[18px] font-normal leading-[20px] tracking-normal text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const CONNECT_TAB_TOGGLE_CLASS =
  'absolute left-[42px] top-[229px] z-10 box-border h-[42px] w-[275px] rounded-[15px] border border-[#000000] bg-[#000000] opacity-100 [box-shadow:inset_0_0_0_1px_#9999994D,inset_0_0_0_1px_#33333373]';

const CONNECT_TAB_ACTIVE_PILL_CLASS =
  'pointer-events-none absolute top-[8px] box-border h-[28px] w-[124px] rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] opacity-100 transition-[left] duration-300 ease-in-out';

const CONNECT_TAB_LABEL_BASE_CLASS =
  'absolute top-[7px] box-border flex h-[28px] items-center justify-center text-center text-[14px] leading-[28px] tracking-normal opacity-100 transition-colors duration-300 ease-in-out [font-family:var(--font-outfit)]';

const CONNECT_TAB_LIFTERS_LABEL_CLASS = `${CONNECT_TAB_LABEL_BASE_CLASS} left-[52px] w-[41px] font-medium`;

const CONNECT_TAB_RISERS_LABEL_CLASS = `${CONNECT_TAB_LABEL_BASE_CLASS} left-[184px] w-[37px] font-normal`;

const CONNECT_SEARCH_BAR_CLASS =
  'absolute left-[42px] top-[303px] z-10 box-border h-[69px] w-[1356px] rounded-[12px] border border-[#1B202C] bg-[#0C1420] opacity-100 [backdrop-filter:blur(4px)]';

const CONNECT_SEARCH_ICON_CLASS =
  'pointer-events-none absolute left-[35px] top-[22px] h-[25.5px] w-[25.5px] text-[#6D6D6D]';

const CONNECT_SEARCH_INPUT_CLASS =
  'absolute left-[73px] top-[22px] box-border h-[24px] w-[325px] border-0 bg-transparent p-0 text-[16px] font-normal leading-[1.5] tracking-normal text-[#6D6D6D] placeholder:text-[#6D6D6D] outline-none opacity-100 [font-family:var(--font-outfit)] focus:ring-0';

const EXPERIENCE_OPTIONS = ['0-3 years', '3-8 years', '8-10 years', '10-15 years', '15+ Years'] as const;
const INDUSTRY_OPTIONS = ['Technology', 'Hospitality', 'Healthcare', 'Finance', 'Entertainment'] as const;
const AVAILABILITY_OPTIONS = ['Instant', '1 week', '1 month', '2 months'] as const;

const MOCK_LIFTERS = [
  {
    id: '1',
    name: 'Arun Kumar',
    role: 'Sr. PM, Google',
    match: 94,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/arun-kumar-avatar.png',
  },
  {
    id: '2',
    name: 'Myra Smith',
    role: 'Sr. PM, Google',
    match: 92,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/myra-smith-avatar.png',
  },
  {
    id: '3',
    name: 'Akash Rai',
    role: 'Sr. PM, Google',
    match: 91,
    bio: '8 years building consumer products at Google. Specializes in 0→1 product development and senior PM....',
    skills: ['Product Strategy', 'Leadership'],
    rating: 4.8,
    sessions: 130,
    avatar: '/images/akash-rai-avatar.png',
  },
] as const;

const PAGE_SIZE = 9;

function navIsActive(pathname: string, href: string) {
  if (href.startsWith('/dashboardsubscriptionuser#') || href.startsWith('/dashboardfreeuser#')) return false;
  if (href === '/dashboardsubscriptionuser') {
    return pathname === '/dashboardsubscriptionuser' || pathname === '/dashboardfreeuser';
  }
  if (href === '/dashboardrise') return pathname.startsWith('/dashboardrise') || pathname.startsWith('/roi');
  if (href === '/connect-lifter') {
    return pathname.startsWith('/connect') || pathname.startsWith('/lifter');
  }
  return pathname.startsWith(href);
}

function LyftrrLogo() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/lyftrr-logo.png"
      alt=""
      className={HEADER_LYFTRR_LOGO_CLASS}
      aria-hidden
    />
  );
}

function FilterCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <span
        className={[
          'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border',
          checked ? 'border-[#0B9BC1] bg-[#0B9BC1]' : 'border-[#4A5568] bg-transparent',
        ].join(' ')}
      >
        {checked && (
          <svg viewBox="0 0 12 12" className="h-3 w-3 text-white" aria-hidden>
            <path
              d="M2 6l2.5 2.5L10 3"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span className="text-[14px] font-normal leading-[20px] text-[#9CA3AF] [font-family:var(--font-outfit)]">
        {label}
      </span>
    </label>
  );
}

function PriceRangeSlider({
  min,
  max,
  valueMin,
  valueMax,
  onChange,
}: {
  min: number;
  max: number;
  valueMin: number;
  valueMax: number;
  onChange: (min: number, max: number) => void;
}) {
  const minPct = ((valueMin - min) / (max - min)) * 100;
  const maxPct = ((valueMax - min) / (max - min)) * 100;

  return (
    <div className="mt-3">
      <div className="relative h-1.5 w-full rounded-full bg-[#1D232B]">
        <div
          className="absolute h-full rounded-full bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)]"
          style={{ left: `${minPct}%`, right: `${100 - maxPct}%` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          value={valueMin}
          onChange={(e) => onChange(Math.min(Number(e.target.value), valueMax - 100), valueMax)}
          className="pointer-events-none absolute inset-0 z-20 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#0B9BC1] [&::-webkit-slider-thumb]:bg-[#060E16]"
        />
        <input
          type="range"
          min={min}
          max={max}
          value={valueMax}
          onChange={(e) => onChange(valueMin, Math.max(Number(e.target.value), valueMin + 100))}
          className="pointer-events-none absolute inset-0 z-20 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#0B9BC1] [&::-webkit-slider-thumb]:bg-[#060E16]"
        />
      </div>
      <div className="mt-3 flex justify-between text-[12px] text-[#6B7280] [font-family:var(--font-outfit)]">
        <span>₹{valueMin.toLocaleString('en-IN')}</span>
        <span>₹{valueMax >= max ? `${valueMax.toLocaleString('en-IN')}+` : valueMax.toLocaleString('en-IN')}</span>
      </div>
    </div>
  );
}

function MatchBadge({ match }: { match: number }) {
  return (
    <span className="inline-flex h-[25px] items-center gap-1.5 rounded-[6px] border border-[#0D3D49] bg-[#0D3D49] px-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/match-target-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
      <span className="text-[14px] font-normal leading-[20px] text-[#C3C1C1] [font-family:var(--font-outfit)]">
        {match}% Match
      </span>
    </span>
  );
}

function LifterGridCard({
  lifter,
}: {
  lifter: (typeof MOCK_LIFTERS)[number];
}) {
  return (
    <article className="flex flex-col rounded-[20px] border border-[#1E2227] bg-[#11161D] p-3 shadow-[0px_0px_15px_0px_#00000014]">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={lifter.avatar}
          alt={lifter.name}
          className="h-[99px] w-[99px] shrink-0 rounded-full object-cover"
        />
        <div className="min-w-0 pt-2">
          <h3 className="truncate text-[20px] font-medium leading-[20px] text-[#DDDDDD] [font-family:var(--font-outfit)]">
            {lifter.name}
          </h3>
          <p className="mt-1 truncate text-[14px] font-normal leading-[20px] text-[#868686] [font-family:var(--font-outfit)]">
            {lifter.role}
          </p>
          <div className="mt-2">
            <MatchBadge match={lifter.match} />
          </div>
        </div>
      </div>

      <p className="mt-4 text-[14px] font-normal leading-[20px] text-[#717171] [font-family:var(--font-outfit)]">
        {lifter.bio}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {lifter.skills.map((skill) => (
          <span
            key={skill}
            className="rounded-[6px] bg-[#1D232B] px-2 py-0.5 text-[12px] font-normal leading-[20px] [font-family:var(--font-outfit)]"
          >
            <span className="bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent">
              {skill}
            </span>
          </span>
        ))}
      </div>

      <div className="my-4 h-px w-full bg-[#494949]" />

      <div className="flex items-center gap-4 text-[16px] font-normal leading-[20px] text-[#8C8C8C] [font-family:var(--font-outfit)]">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 20 20" className="h-[14px] w-[14px] fill-accent-gold" aria-hidden>
            <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.34l-4.94 2.37.94-5.5-4-3.9 5.53-.8L10 1.5z" />
          </svg>
          {lifter.rating}
        </span>
        <span>{lifter.sessions} sessions</span>
      </div>

      <div className="mt-3 flex gap-3">
        <Link
          href={`/lifter/${lifter.id}`}
          className="flex flex-1 items-center justify-center rounded-[10px] bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] p-px"
        >
          <span className="flex h-[42px] w-full items-center justify-center rounded-[10px] bg-[#232C3A] text-[16px] font-normal leading-[24px] text-[#BCBCBC] [font-family:var(--font-outfit)]">
            View Profile
          </span>
        </Link>
        <Link
          href="/settings"
          className="flex flex-1 items-center justify-center rounded-[10px] bg-[#064655] py-3 text-[16px] font-normal leading-[24px] text-white [font-family:var(--font-outfit)] transition-opacity hover:opacity-90"
        >
          Book Session
        </Link>
      </div>
    </article>
  );
}

export default function ConnectLifterPage() {
  const pathname = usePathname();
  const { user } = useUser();
  const displayName = user?.fullName || user?.firstName || 'k. manjunath';

  const [activeTab, setActiveTab] = useState<'lifters' | 'risers'>('lifters');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortLowToHigh, setSortLowToHigh] = useState(false);
  const [sortHighToLow, setSortHighToLow] = useState(true);
  const [priceMin, setPriceMin] = useState(100);
  const [priceMax, setPriceMax] = useState(30100);
  const [experience, setExperience] = useState<Record<string, boolean>>({});
  const [industry, setIndustry] = useState<Record<string, boolean>>({});
  const [availability, setAvailability] = useState<Record<string, boolean>>({});

  const gridLifters = useMemo(() => {
    const base = [...MOCK_LIFTERS, ...MOCK_LIFTERS, ...MOCK_LIFTERS];
    const filtered = searchQuery.trim()
      ? base.filter(
          (l) =>
            l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.skills.some((s) => s.toLowerCase().includes(searchQuery.toLowerCase())),
        )
      : base;

    const sorted = [...filtered];
    if (sortHighToLow) sorted.sort((a, b) => b.rating - a.rating);
    else if (sortLowToHigh) sorted.sort((a, b) => a.rating - b.rating);

    return sorted.slice(0, PAGE_SIZE);
  }, [searchQuery, sortHighToLow, sortLowToHigh]);

  const handleSortLowToHigh = (checked: boolean) => {
    setSortLowToHigh(checked);
    if (checked) setSortHighToLow(false);
  };

  const handleSortHighToLow = (checked: boolean) => {
    setSortHighToLow(checked);
    if (checked) setSortLowToHigh(false);
  };

  return (
    <div className="relative mx-auto w-full max-w-[1502px]">
      <div
        className="pointer-events-none absolute left-[1104px] top-[63px] z-0 h-[363px] w-[363px] rounded-full bg-[rgb(6_49_66/0.65)] [backdrop-filter:blur(400px)]"
        aria-hidden
      />

      <header className="sticky top-0 z-40 relative -left-[25px] mx-auto box-border h-[73px] w-[1502px] bg-[#060E16] opacity-100 shadow-[0px_0px_15px_0px_#DBDBDB26]">
        <div className="relative flex h-full w-full items-center justify-between px-6 lg:px-10">
          {navIsActive(pathname, '/dashboardrise') && (
            <span className={NAV_RISE_ACTIVE_UNDERLINE_CLASS} aria-hidden />
          )}
          <Link href="/dashboardsubscriptionuser" className={HEADER_LYFTRR_LINK_CLASS}>
            <LyftrrLogo />
            <span className={HEADER_LYFTRR_TEXT_CLASS}>LYFTRR</span>
          </Link>

          <nav className={NAV_BAR_CLASS} aria-label="Main">
            {NAV_LINKS.map((link) => {
              const active = navIsActive(pathname, link.href);
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  className={[
                    'relative flex h-[28px] items-center text-sm font-medium transition-colors',
                    active
                      ? [
                          'font-semibold bg-gradient-to-r from-[#0B9BC1] to-[#16F3A2] bg-clip-text text-transparent',
                          link.label === 'Dashboard'
                            ? NAV_DASHBOARD_ACTIVE_UNDERLINE_CLASS
                            : link.label === 'Connect'
                              ? NAV_CONNECT_ACTIVE_UNDERLINE_CLASS
                            : link.label === 'Rise'
                              ? ''
                              : NAV_ACTIVE_UNDERLINE_CLASS,
                        ].join(' ')
                      : 'text-text-secondary hover:text-text-primary',
                  ].join(' ')}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className={HEADER_ACTIONS_CLASS}>
            <button
              type="button"
              aria-label="Notifications"
              className={HEADER_NOTIFICATION_BUTTON_CLASS}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={HEADER_NOTIFICATION_BELL_CLASS}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .53-.21 1.04-.59 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
            </button>
          </div>

          <button type="button" aria-label="Account menu" className={HEADER_ACCOUNT_BUTTON_CLASS}>
            <Avatar name={displayName} src={user?.imageUrl} size="sm" className={HEADER_ACCOUNT_AVATAR_CLASS} />
            <span className={HEADER_ACCOUNT_NAME_CLASS}>{displayName}</span>
            <span className={HEADER_ACCOUNT_CHEVRON_CLASS} aria-hidden>
              <svg viewBox="0 0 8 4" fill="none" className={HEADER_ACCOUNT_CHEVRON_ICON_CLASS}>
                <path
                  d="M1 1L4 3L7 1"
                  stroke="#FFFFFF"
                  strokeWidth={1.33}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        </div>
      </header>

      <h1 className={CONNECT_PAGE_TITLE_CLASS}>Connect</h1>
      <p className={CONNECT_PAGE_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career
      </p>
      <nav aria-label="Breadcrumb" className={CONNECT_PAGE_BREADCRUMB_CLASS}>
        <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
          Home
        </Link>
        <span className="mx-2">&gt;&gt;</span>
        <span>Connect</span>
      </nav>

      <div className={CONNECT_TAB_TOGGLE_CLASS} role="tablist" aria-label="Connect tabs">
        <div
          className={`${CONNECT_TAB_ACTIVE_PILL_CLASS} ${activeTab === 'lifters' ? 'left-[11px]' : 'left-[140px]'}`}
          aria-hidden
        />
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lifters'}
          onClick={() => setActiveTab('lifters')}
          className={[
            CONNECT_TAB_LIFTERS_LABEL_CLASS,
            activeTab === 'lifters' ? 'text-[#1D1D1D]' : 'text-[#A6A6A6] hover:text-[#9CA3AF]',
          ].join(' ')}
        >
          Lifters
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'risers'}
          onClick={() => setActiveTab('risers')}
          className={[
            CONNECT_TAB_RISERS_LABEL_CLASS,
            activeTab === 'risers' ? 'text-[#1D1D1D]' : 'text-[#A6A6A6]',
          ].join(' ')}
        >
          Risers
        </button>
      </div>

      <div className={CONNECT_SEARCH_BAR_CLASS}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          className={CONNECT_SEARCH_ICON_CLASS}
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" />
          <path strokeLinecap="round" d="M20 20l-3-3" />
        </svg>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search risers or lifters..."
          className={CONNECT_SEARCH_INPUT_CLASS}
        />
      </div>

      <div className="relative mx-auto max-w-[1502px] px-[38px] pb-16 pt-[320px]">
        <div
          className="pointer-events-none absolute -left-[65px] top-[400px] z-0 h-[511px] w-[511px] rounded-full bg-[rgb(51_67_74/0.65)] [backdrop-filter:blur(400px)]"
          aria-hidden
        />

        <div className="relative flex flex-col gap-8 lg:flex-row">
          <aside className="w-full shrink-0 rounded-[20px] border border-[#1E2227] bg-[#0B1620] p-6 lg:w-[280px]">
            <h2 className="mb-6 text-[18px] font-semibold leading-[24px] text-[#DDDDDD] [font-family:var(--font-outfit)]">
              Filters
            </h2>

            <div className="space-y-6">
              <div>
                <h3 className="mb-3 text-[14px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Sort By Rating
                </h3>
                <div className="space-y-2.5">
                  <FilterCheckbox label="Low to High" checked={sortLowToHigh} onChange={handleSortLowToHigh} />
                  <FilterCheckbox label="High to Low" checked={sortHighToLow} onChange={handleSortHighToLow} />
                </div>
              </div>

              <div>
                <h3 className="mb-1 text-[14px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Session Price Range
                </h3>
                <PriceRangeSlider
                  min={100}
                  max={30100}
                  valueMin={priceMin}
                  valueMax={priceMax}
                  onChange={(min, max) => {
                    setPriceMin(min);
                    setPriceMax(max);
                  }}
                />
              </div>

              <div>
                <h3 className="mb-3 text-[14px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Experience
                </h3>
                <div className="space-y-2.5">
                  {EXPERIENCE_OPTIONS.map((opt) => (
                    <FilterCheckbox
                      key={opt}
                      label={opt}
                      checked={!!experience[opt]}
                      onChange={(checked) => setExperience((prev) => ({ ...prev, [opt]: checked }))}
                    />
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-[14px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Industry
                </h3>
                <div className="space-y-2.5">
                  {INDUSTRY_OPTIONS.map((opt) => (
                    <FilterCheckbox
                      key={opt}
                      label={opt}
                      checked={!!industry[opt]}
                      onChange={(checked) => setIndustry((prev) => ({ ...prev, [opt]: checked }))}
                    />
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-[14px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Availability
                </h3>
                <div className="space-y-2.5">
                  {AVAILABILITY_OPTIONS.map((opt) => (
                    <FilterCheckbox
                      key={opt}
                      label={opt}
                      checked={!!availability[opt]}
                      onChange={(checked) => setAvailability((prev) => ({ ...prev, [opt]: checked }))}
                    />
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="mt-8 w-full rounded-[10px] bg-[#064655] py-3 text-[16px] font-medium text-white transition-opacity hover:opacity-90 [font-family:var(--font-outfit)]"
            >
              Apply Filters
            </button>
          </aside>

          <main className="min-w-0 flex-1">
            {activeTab === 'lifters' ? (
              <>
                <div className="mb-6">
                  <h2 className="text-[24px] font-semibold leading-[28px] text-[#DDDDDD] [font-family:var(--font-outfit)]">
                    Recommended Lifters
                  </h2>
                  <p className="mt-1 text-[16px] font-normal leading-[20px] text-[#8E8E8E] [font-family:var(--font-outfit)]">
                    Mentors matched to your career stage, skills and goals
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {gridLifters.map((lifter, index) => (
                    <LifterGridCard key={`${lifter.id}-${index}`} lifter={lifter} />
                  ))}
                </div>

                <nav
                  className="mt-10 flex items-center justify-center gap-2"
                  aria-label="Pagination"
                >
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E2227] text-[#9CA3AF] transition-colors hover:border-[#0B9BC1] hover:text-[#DDDDDD] disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>
                  {[1, 2, 3].map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={[
                        'flex h-9 w-9 items-center justify-center rounded-lg text-[14px] font-medium [font-family:var(--font-outfit)]',
                        currentPage === page
                          ? 'bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] text-white'
                          : 'border border-[#1E2227] text-[#9CA3AF] hover:border-[#0B9BC1] hover:text-[#DDDDDD]',
                      ].join(' ')}
                    >
                      {page}
                    </button>
                  ))}
                  <span className="px-1 text-[#6B7280]">…</span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => p + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E2227] text-[#9CA3AF] transition-colors hover:border-[#0B9BC1] hover:text-[#DDDDDD]"
                    aria-label="Next page"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 18l6-6-6-6" />
                    </svg>
                  </button>
                </nav>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-[20px] border border-[#1E2227] bg-[#11161D] py-24">
                <p className="text-[18px] font-medium text-[#DDDDDD] [font-family:var(--font-outfit)]">
                  Risers coming soon
                </p>
                <p className="mt-2 text-[14px] text-[#8E8E8E] [font-family:var(--font-outfit)]">
                  Connect with professionals at a similar career stage.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
