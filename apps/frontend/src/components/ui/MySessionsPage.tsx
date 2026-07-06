'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DashboardTopBar } from './DashboardTopBar';

const SESSION_TABS = ['Upcoming', 'Completed', 'Cancelled'] as const;
type SessionTab = (typeof SESSION_TABS)[number];

const TAB_ROUTES: Record<SessionTab, string | null> = {
  Upcoming: '/sessions-upcoming',
  Completed: '/session-completed',
  Cancelled: null,
};

type SessionItem = { id: string; date: string; hasReview: boolean };

const UPCOMING_SESSIONS: SessionItem[] = [
  { id: '1', date: '30/12/2026', hasReview: false },
  { id: '2', date: '28/12/2026', hasReview: false },
  { id: '3', date: '25/12/2026', hasReview: false },
  { id: '4', date: '22/12/2026', hasReview: false },
  { id: '5', date: '20/12/2026', hasReview: false },
  { id: '6', date: '18/12/2026', hasReview: false },
  { id: '7', date: '15/12/2026', hasReview: false },
  { id: '8', date: '12/12/2026', hasReview: false },
  { id: '9', date: '10/12/2026', hasReview: false },
];

const COMPLETED_SESSIONS: SessionItem[] = [
  { id: '1', date: '30/12/2026', hasReview: true },
  { id: '2', date: '28/12/2026', hasReview: true },
  { id: '3', date: '25/12/2026', hasReview: true },
  { id: '4', date: '22/12/2026', hasReview: false },
  { id: '5', date: '20/12/2026', hasReview: true },
  { id: '6', date: '18/12/2026', hasReview: false },
  { id: '7', date: '15/12/2026', hasReview: true },
  { id: '8', date: '12/12/2026', hasReview: true },
  { id: '9', date: '10/12/2026', hasReview: true },
];

const SESSIONS_PER_PAGE = 9;
const TOTAL_PAGES = 3;

function CalendarIcon() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/solar-calendar-linear-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
  );
}

function PaginationArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 6 10" fill="none" className={`h-2.5 w-1.5 ${direction === 'left' ? 'rotate-180' : ''}`} aria-hidden>
      <path d="M1 1L5 5L1 9" stroke="#FFFFFF" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Pagination({
  currentPage,
  onPageChange,
}: {
  currentPage: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <nav className="mt-10 flex items-center justify-center gap-2" aria-label="Pagination">
      <button
        type="button"
        onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        disabled={currentPage === 1}
        aria-label="Previous page"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        <PaginationArrowIcon direction="left" />
      </button>
      {Array.from({ length: TOTAL_PAGES }, (_, index) => index + 1).map((page) => (
        <button
          key={page}
          type="button"
          onClick={() => onPageChange(page)}
          aria-current={currentPage === page ? 'page' : undefined}
          className={`flex h-9 w-9 items-center justify-center rounded-lg font-outfit text-sm font-medium transition-opacity hover:opacity-90 ${
            currentPage === page
              ? 'brand-gradient-bg text-white'
              : 'border border-dash-card-border bg-dash-pagination-bg text-dash-tab-inactive-text'
          }`}
        >
          {page}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onPageChange(Math.min(TOTAL_PAGES, currentPage + 1))}
        disabled={currentPage === TOTAL_PAGES}
        aria-label="Next page"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        <PaginationArrowIcon direction="right" />
      </button>
    </nav>
  );
}

function SessionCardShell({
  date,
  children,
}: {
  date: string;
  children: React.ReactNode;
}) {
  return (
    <article className="flex flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-outfit text-lg font-medium text-auth-text">Career Strategy Session</h3>
        <span className="flex shrink-0 items-center gap-1.5 font-outfit text-sm text-dash-text-quiet">
          <CalendarIcon />
          {date}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4 font-outfit text-sm text-dash-text-quiet">
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
          60 mins
        </span>
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
          Video Meet
        </span>
      </div>

      <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

      <p className="mt-4 font-outfit text-sm font-medium text-auth-text">Mentor</p>
      <div className="mt-3 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/arun-kumar-avatar.png" alt="Arun Kumar" className="h-[53px] w-[53px] shrink-0 rounded-full object-cover" />
        <div className="min-w-0 flex-1">
          <p className="font-outfit text-sm font-medium text-auth-text">Arun Kumar</p>
          <p className="font-outfit text-sm text-dash-text-role">Sr. PM, Google</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-outfit text-sm text-dash-text-quiet">
          <span className="flex items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
            4.8
          </span>
          <span className="h-4 w-px bg-dash-card-divider" aria-hidden />
          <span>130 sessions</span>
        </div>
      </div>

      <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

      <div className="mt-4 flex gap-2">{children}</div>
    </article>
  );
}

function UpcomingSessionCard({ date }: { date: string }) {
  return (
    <SessionCardShell date={date}>
      <button
        type="button"
        aria-label="Cancel session"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(193,23,11,0.1)] transition-opacity hover:opacity-90"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/cancel-session-icon.png" alt="" className="h-6 w-6 object-contain" aria-hidden />
      </button>
      <button
        type="button"
        className="group flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-dash-disabled-bg font-outfit text-sm text-dash-view-profile-text transition-colors hover:bg-white hover:text-dash-tab-active-text"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/video-camera-icon.png"
          alt=""
          className="h-[18px] w-[18px] object-contain opacity-70 transition-[filter] group-hover:brightness-0"
          aria-hidden
        />
        Join Session
      </button>
      <button
        type="button"
        className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
      >
        View Details
      </button>
    </SessionCardShell>
  );
}

function CompletedSessionCard({ date, hasReview }: { date: string; hasReview: boolean }) {
  return (
    <SessionCardShell date={date}>
      {hasReview && (
        <button
          type="button"
          className="brand-gradient-bg flex h-11 flex-1 items-center justify-center rounded-[10px] p-px transition-opacity hover:opacity-90"
        >
          <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text">
            Add Review
          </span>
        </button>
      )}
      <button
        type="button"
        className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
      >
        View Details
      </button>
    </SessionCardShell>
  );
}

export function MySessionsPage({ initialTab }: { initialTab: SessionTab }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SessionTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const filteredSessions = useMemo(() => {
    const sessions = activeTab === 'Upcoming' ? UPCOMING_SESSIONS : activeTab === 'Completed' ? COMPLETED_SESSIONS : [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return sessions;
    return sessions.filter(
      (session) => 'career strategy session'.includes(query) || 'arun kumar'.includes(query) || session.date.includes(query),
    );
  }, [activeTab, searchQuery]);

  const paginatedSessions = useMemo(() => {
    const start = (currentPage - 1) * SESSIONS_PER_PAGE;
    return filteredSessions.slice(start, start + SESSIONS_PER_PAGE);
  }, [filteredSessions, currentPage]);

  const handleTabClick = (tab: SessionTab) => {
    if (tab === activeTab) return;
    const route = TAB_ROUTES[tab];
    if (route) {
      router.push(route);
    } else {
      setActiveTab(tab);
      setCurrentPage(1);
    }
  };

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Sessions</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              View all your booked sessions right here
            </p>
          </div>
          <nav aria-label="Breadcrumb" className="shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="hover:opacity-80">
              Home
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <Link href="/settings" className="hover:opacity-80">
              Settings
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <span>My Sessions</span>
          </nav>
        </div>

        <div
          role="tablist"
          aria-label="Session status"
          className="relative mt-6 inline-flex h-[42px] w-[308px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
        >
          <div
            className={`brand-gradient-bg pointer-events-none absolute top-1.5 h-[30px] w-[91px] rounded-[10px] transition-[left] duration-300 ease-in-out ${
              activeTab === 'Upcoming' ? 'left-1.5' : activeTab === 'Completed' ? 'left-[100px]' : 'left-[199px]'
            }`}
            aria-hidden
          />
          {SESSION_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => handleTabClick(tab)}
              className={`relative z-10 flex-1 font-outfit text-sm font-medium transition-colors ${
                activeTab === tab ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="mt-6 flex h-[69px] items-center gap-3 rounded-[12px] border border-dash-input-border bg-dash-input-bg px-6">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5 shrink-0 text-dash-placeholder" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="M20 20l-3-3" />
          </svg>
          <label className="sr-only" htmlFor="session-search">
            Search sessions
          </label>
          <input
            id="session-search"
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search here..."
            className="h-full flex-1 border-0 bg-transparent font-outfit text-[16px] text-dash-placeholder outline-none placeholder:text-dash-placeholder focus:ring-0"
          />
        </div>

        <div className="mt-6">
          {activeTab === 'Cancelled' ? (
            <div className="flex items-center justify-center rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-24">
              <p className="font-outfit text-sm text-dash-text-quiet">Cancelled sessions will appear here.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {paginatedSessions.map((session) =>
                  activeTab === 'Upcoming' ? (
                    <UpcomingSessionCard key={session.id} date={session.date} />
                  ) : (
                    <CompletedSessionCard key={session.id} date={session.date} hasReview={session.hasReview} />
                  ),
                )}
              </div>

              {filteredSessions.length === 0 ? (
                <p className="py-16 text-center font-outfit text-sm text-dash-text-quiet">No sessions match your search.</p>
              ) : (
                <Pagination currentPage={currentPage} onPageChange={setCurrentPage} />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
