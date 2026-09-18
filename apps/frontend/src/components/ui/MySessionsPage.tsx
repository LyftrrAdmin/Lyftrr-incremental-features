'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { VIDEO_JOIN_EARLY_MINUTES, VIDEO_JOIN_LATE_MINUTES } from '@lyftrr/constants';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/clerk-react';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { DashboardTopBar } from './DashboardTopBar';
import { LifterTopBar } from './LifterTopBar';
import { CancelBookingConfirmationModal, CancelSessionModal, RescheduleDateTimeModal } from './SessionCancelModals';
import { SessionFeedbackModal } from './SessionFeedbackModal';
import { ReportIssueModal } from './ReportIssueModal';
import { AgendaEditorModal } from './AgendaEditorModal';
import { LifterBookingDetailModal } from './LifterBookingDetailModal';
import {
  cancelSession,
  fetchSessions,
  formatTimeRemaining,
  respondToReschedule,
  type SessionDetail,
  type SessionPaymentStatus,
  type SessionStatus,
  type SessionView,
} from '@/lib/sessions';
import { fetchLifterProfile, initialsFromName, type LifterProfile } from '@/lib/connect';

const SESSION_TABS = ['Upcoming', 'Completed', 'Cancelled'] as const;
type SessionTab = (typeof SESSION_TABS)[number];

export type SessionsViewerRole = 'riser' | 'lifter';

// Everything that differs between a Riser and a Lifter viewing "My Sessions" —
// same shared UI (cards, tabs, search, pagination), different chrome/copy/routes.
// This is the one Figma design, reused across 4 routes instead of forked —
// see dashboard-design-system skill point 6 for why forking these pages is a trap.
const ROLE_CONFIG: Record<SessionsViewerRole, {
  TopBar: () => React.ReactElement;
  homeHref: string;
  tabRoutes: Record<SessionTab, string | null>;
  emptyCopy: Record<SessionTab, string>;
  showBrowseLiftersCta: boolean;
}> = {
  riser: {
    TopBar: DashboardTopBar,
    homeHref: RISER_HOME_URL,
    tabRoutes: { Upcoming: '/sessions/upcoming', Completed: '/sessions/completed', Cancelled: '/sessions/cancelled' },
    emptyCopy: {
      Upcoming: 'No upcoming sessions yet — book one with a lifter.',
      Completed: 'No completed sessions yet.',
      Cancelled: 'No cancelled sessions.',
    },
    showBrowseLiftersCta: true,
  },
  lifter: {
    TopBar: LifterTopBar,
    homeHref: '/dashboard-lifter',
    tabRoutes: { Upcoming: '/dashboard-lifter/sessions-upcoming', Completed: '/dashboard-lifter/session-completed', Cancelled: '/dashboard-lifter/session-cancelled' },
    emptyCopy: {
      Upcoming: 'No upcoming sessions yet.',
      Completed: 'No completed sessions yet.',
      Cancelled: 'No cancelled sessions.',
    },
    showBrowseLiftersCta: false,
  },
};

// Tab → backend status filter (GET /api/sessions?status=A,B)
const TAB_STATUSES: Record<SessionTab, SessionStatus[]> = {
  Upcoming: ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'PENDING_RESCHEDULE_CONFIRMATION'],
  Completed: ['COMPLETED', 'NO_SHOW'],
  Cancelled: ['CANCELLED', 'EXPIRED'],
};

export const STATUS_LABEL: Record<SessionStatus, string> = {
  PENDING: 'Awaiting acceptance',
  ACCEPTED: 'Accepted',
  SCHEDULED: 'Scheduled',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  NO_SHOW: 'No show',
  // Shown to both roles (this component renders for role="riser" and role="lifter")
  // so kept direction-neutral rather than asserting who owes the next action.
  PENDING_RESCHEDULE_CONFIRMATION: 'Awaiting confirmation',
};

// Not every session_payment_status is worth surfacing to the Riser — `payout_reversed`
// is a lifter-payout-internal concern. Anything unmapped here just renders nothing.
export const PAYMENT_STATUS_META: Partial<Record<SessionPaymentStatus, { label: string; className: string }>> = {
  created:   { label: 'Payment processing', className: 'text-dash-badge-gold' },
  paid:      { label: 'Payment confirmed', className: 'text-dash-success-green' },
  in_escrow: { label: 'Escrow secured', className: 'text-dash-success-green' },
  disputed:  { label: 'Payment disputed', className: 'text-dash-badge-red' },
  refunded:  { label: 'Refunded', className: 'text-dash-text-quiet' },
  released:  { label: 'Payment released', className: 'text-dash-text-quiet' },
};

const SESSIONS_PER_PAGE = 9;

export function formatSessionDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return `${date}, ${time}`;
}

/** Mirrors the backend's own computeJoinWindow (video.service.ts) so the card's
 * "can I join yet" affordance matches what the real join call will actually
 * allow — same constants, same math — rather than the card just trusting
 * status alone (which used to show an active-looking Join Session button the
 * instant a session became SCHEDULED, even when it was days away). */
function getJoinWindow(session: SessionDetail): { from: number; until: number } | null {
  if (!session.scheduled_at) return null;
  const start = new Date(session.scheduled_at).getTime();
  const durationMs = (session.duration_minutes ?? 60) * 60_000;
  return {
    from: start - VIDEO_JOIN_EARLY_MINUTES * 60_000,
    until: start + durationMs + VIDEO_JOIN_LATE_MINUTES * 60_000,
  };
}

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
  totalPages,
  onPageChange,
}: {
  currentPage: number;
  totalPages: number;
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
      {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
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
        onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        disabled={currentPage === totalPages}
        aria-label="Next page"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-dash-card-border bg-dash-pagination-bg transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        <PaginationArrowIcon direction="right" />
      </button>
    </nav>
  );
}

function SessionCardShell({
  session,
  lifterProfile,
  children,
}: {
  session: SessionDetail;
  lifterProfile: LifterProfile | null;
  children: React.ReactNode;
}) {
  const other = session.other_party;
  const partyLabel = other.role === 'lifter' ? 'Mentor' : 'Riser';

  return (
    <article className="flex flex-col rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-outfit text-lg font-medium text-auth-text">{session.topic}</h3>
        <span className="flex shrink-0 items-center gap-1.5 font-outfit text-sm text-dash-text-quiet">
          <CalendarIcon />
          {formatSessionDate(session.scheduled_at)}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-4 font-outfit text-sm text-dash-text-quiet">
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
          {STATUS_LABEL[session.status]}
        </span>
        <span className="flex items-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
          Video Meet
        </span>
      </div>

      {session.payment_status && PAYMENT_STATUS_META[session.payment_status] && (
        <p className={`mt-1.5 font-outfit text-xs ${PAYMENT_STATUS_META[session.payment_status]!.className}`}>
          {PAYMENT_STATUS_META[session.payment_status]!.label}
        </p>
      )}

      <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

      <p className="mt-4 font-outfit text-sm font-medium text-auth-text">{partyLabel}</p>
      <div className="mt-3 flex items-center gap-3">
        {lifterProfile?.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lifterProfile.photo_url} alt={other.name} className="h-[53px] w-[53px] shrink-0 rounded-full object-cover" />
        ) : (
          <div className="flex h-[53px] w-[53px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-cyan/30 to-accent-purple/30 text-sm font-bold uppercase text-text-primary">
            {initialsFromName(other.name)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-outfit text-sm font-medium capitalize text-auth-text">{other.name}</p>
          <p className="truncate font-outfit text-sm capitalize text-dash-text-role">{other.title}</p>
        </div>
        {lifterProfile && (
          <div className="flex shrink-0 items-center gap-2 font-outfit text-sm text-dash-text-quiet">
            <span className="flex items-center gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/rating-star-icon.png" alt="" className="h-[14px] w-[14px] object-contain" aria-hidden />
              {lifterProfile.rating ?? 'New'}
            </span>
            <span className="h-4 w-px bg-dash-card-divider" aria-hidden />
            <span>{lifterProfile.session_count} sessions</span>
          </div>
        )}
      </div>

      <div className="mt-4 h-px w-full bg-dash-card-divider" aria-hidden />

      <div className="mt-4 flex gap-2">{children}</div>
    </article>
  );
}

// ⚠️ Add Review is still display-only — its endpoint exists (POST /api/sessions/:id/feedback)
// but the review-form flow is a separate piece of work. Cancel is wired below via
// SessionCancelModals; Join Session is wired below too.
function UpcomingSessionCard({
  session,
  lifterProfile,
  role,
  now,
  respondingRescheduleId,
  onCancelClick,
  onEditAgendaClick,
  onRespondToReschedule,
  onViewDetailsClick,
}: {
  session: SessionDetail;
  lifterProfile: LifterProfile | null;
  role: SessionsViewerRole;
  now: number;
  respondingRescheduleId: string | null;
  onCancelClick: (session: SessionDetail) => void;
  onEditAgendaClick: (session: SessionDetail) => void;
  onRespondToReschedule: (session: SessionDetail, action: 'accept' | 'reject') => void;
  onViewDetailsClick: (session: SessionDetail) => void;
}) {
  // IN_PROGRESS means someone already validly joined — the call is objectively
  // live, so always allow joining regardless of the computed window. SCHEDULED
  // only counts as joinable once actually inside that window; before it, the
  // card shows a "starts in" status instead of a falsely-active button.
  const joinWindow = getJoinWindow(session);
  const withinJoinWindow = joinWindow !== null && now >= joinWindow.from && now <= joinWindow.until;
  const beforeJoinWindow = joinWindow !== null && now < joinWindow.from;
  const canJoin = session.status === 'IN_PROGRESS' || (session.status === 'SCHEDULED' && withinJoinWindow);
  const isResponding = respondingRescheduleId === session.id;

  // Whichever party did NOT propose the pending reschedule can accept/reject it
  // (backend-enforced) — the proposer sees a waiting state instead, same as
  // PENDING below. Either side can be the proposer now, so this is derived
  // from reschedule_proposed_by rather than assumed to always be the Lifter.
  const myIdInThisSession = role === 'riser' ? session.riser_id : session.lifter_id;
  const iAmReschedulingProposer = session.reschedule_proposed_by === myIdInThisSession;
  if (session.status === 'PENDING_RESCHEDULE_CONFIRMATION') {
    return (
      <SessionCardShell session={session} lifterProfile={lifterProfile}>
        {!iAmReschedulingProposer ? (
          <>
            <div className="flex h-11 flex-1 flex-col items-start justify-center gap-0.5 rounded-[10px] bg-dash-disabled-bg px-3">
              <span className="font-outfit text-xs text-dash-view-profile-text">New time proposed</span>
              <span className="font-outfit text-xs font-medium text-auth-text">
                {formatSessionDate(session.proposed_alternative_at)}
              </span>
            </div>
            <button
              type="button"
              disabled={isResponding}
              onClick={() => onRespondToReschedule(session, 'reject')}
              className="flex h-11 shrink-0 items-center justify-center rounded-[10px] border-[0.5px] border-dash-card-border px-4 font-outfit text-sm font-semibold text-dash-text-body transition-colors hover:bg-white/5 disabled:opacity-50"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={isResponding}
              onClick={() => onRespondToReschedule(session, 'accept')}
              className="brand-gradient-bg flex h-11 shrink-0 items-center justify-center rounded-[10px] px-4 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Accept
            </button>
          </>
        ) : (
          <div className="flex h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] bg-dash-disabled-bg px-3 text-center">
            <span className="font-outfit text-xs text-dash-view-profile-text">
              Waiting for {session.other_party.name} to confirm
            </span>
            <span className="font-outfit text-xs font-medium text-auth-text">
              {formatSessionDate(session.proposed_alternative_at)}
            </span>
          </div>
        )}
        {role === 'lifter' ? (
          <button
            type="button"
            onClick={() => onViewDetailsClick(session)}
            className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
          >
            View Details
          </button>
        ) : (
          <Link
            href={`/booking-confirmed?session=${session.id}`}
            className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
          >
            View Details
          </Link>
        )}
      </SessionCardShell>
    );
  }

  return (
    <SessionCardShell session={session} lifterProfile={lifterProfile}>
      <button
        type="button"
        aria-label="Cancel session"
        onClick={() => onCancelClick(session)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[rgba(193,23,11,0.1)] transition-opacity hover:opacity-90"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/cancel-session-icon.png" alt="" className="h-6 w-6 object-contain" aria-hidden />
      </button>
      {/* Edit-agenda entry point disabled per product request (2026-09-11) — re-enable by
          uncommenting when the feature is ready to ship again.
      {role === 'lifter' && (
        <button
          type="button"
          aria-label="Edit session agenda"
          onClick={() => onEditAgendaClick(session)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-dash-insight-tag-bg transition-opacity hover:opacity-90"
        >
          <img src="/images/solar-calendar-linear-icon.png" alt="" className="h-5 w-5 object-contain" aria-hidden />
        </button>
      )} */}
      {canJoin ? (
        <Link
          href={`/video-pre-lobby?session=${session.id}`}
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
        </Link>
      ) : session.status === 'PENDING' ? (
        role === 'lifter' ? (
          <Link
            href="/dashboard-lifter/session-requests"
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-dash-disabled-bg font-outfit text-sm text-dash-view-profile-text transition-colors hover:bg-white hover:text-dash-tab-active-text"
          >
            Respond to request →
          </Link>
        ) : (
          // Deliberately styled unlike the buttons either side of it (outlined,
          // not filled; a status icon instead of a call-to-action) — this is a
          // read-only status, not something clickable, and the earlier filled
          // "disabled button" look invited exactly that confusion.
          <div className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-dash-card-border px-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] shrink-0 object-contain opacity-70" aria-hidden />
            <span className="truncate font-outfit text-xs text-dash-text-quiet">
              Awaiting {session.other_party.name}&apos;s response
            </span>
            {(() => {
              const deadline = formatTimeRemaining(session.response_deadline, now);
              if (deadline.expired || deadline.label === '—') return null;
              return (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-outfit text-[10px] font-semibold ${
                    deadline.urgent
                      ? 'bg-dash-badge-red/15 text-dash-badge-red'
                      : 'bg-dash-success-green/15 text-dash-success-green'
                  }`}
                >
                  {deadline.label}
                </span>
              );
            })()}
          </div>
        )
      ) : session.status === 'SCHEDULED' && beforeJoinWindow ? (
        // Same "this is a status, not a button" treatment as the PENDING case
        // above — showing an enabled-looking "Join Session" days or hours
        // before the call can actually start just invites a click that goes
        // nowhere useful.
        <div className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-dash-card-border px-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] shrink-0 object-contain opacity-70" aria-hidden />
          <span className="truncate font-outfit text-xs text-dash-text-quiet">
            Starts in {formatTimeRemaining(session.scheduled_at, now).label}
          </span>
        </div>
      ) : (
        <button
          type="button"
          disabled
          className="flex h-11 flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-[10px] bg-dash-disabled-bg font-outfit text-sm text-dash-view-profile-text opacity-60"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/video-camera-icon.png" alt="" className="h-[18px] w-[18px] object-contain opacity-70" aria-hidden />
          Join Session
        </button>
      )}
      {role === 'lifter' ? (
        <button
          type="button"
          onClick={() => onViewDetailsClick(session)}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          View Details
        </button>
      ) : (
        <Link
          href={`/booking-confirmed?session=${session.id}`}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          View Details
        </Link>
      )}
    </SessionCardShell>
  );
}

function CompletedSessionCard({
  session,
  lifterProfile,
  reviewed,
  role,
  onAddReview,
  onRaiseDispute,
  onViewDetailsClick,
}: {
  session: SessionDetail;
  lifterProfile: LifterProfile | null;
  reviewed: boolean;
  role: SessionsViewerRole;
  onAddReview: (session: SessionDetail) => void;
  onRaiseDispute: (session: SessionDetail) => void;
  onViewDetailsClick: (session: SessionDetail) => void;
}) {
  // Matches the backend's own gate (POST /:id/report-issue, 410 once resolved) —
  // only the Riser can dispute, and only while the payment is still in escrow.
  const canDispute = role === 'riser' && session.payment_status === 'in_escrow';
  return (
    <SessionCardShell session={session} lifterProfile={lifterProfile}>
      {session.status === 'COMPLETED' && (
        <button
          type="button"
          onClick={() => onAddReview(session)}
          disabled={reviewed}
          className="brand-gradient-bg flex h-11 flex-1 items-center justify-center rounded-[10px] p-px transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-dash-view-profile-bg font-outfit text-sm text-dash-view-profile-text">
            {reviewed ? 'Review Submitted' : 'Add Review'}
          </span>
        </button>
      )}
      {canDispute && (
        <button
          type="button"
          onClick={() => onRaiseDispute(session)}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-dash-match-badge-bg font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          Raise Dispute
        </button>
      )}
      {role === 'lifter' ? (
        <button
          type="button"
          onClick={() => onViewDetailsClick(session)}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          View Details
        </button>
      ) : (
        <Link
          href={`/sessions/detail?session=${session.id}&role=${role}`}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          View Details
        </Link>
      )}
    </SessionCardShell>
  );
}

function CancelledSessionCard({
  session,
  lifterProfile,
  role,
}: {
  session: SessionDetail;
  lifterProfile: LifterProfile | null;
  role: SessionsViewerRole;
}) {
  // Only the Riser gets a recovery prompt, and only when the Lifter was the
  // one who cancelled — comparing cancelled_by to lifter_id (not a stored
  // role) so this stays correct even for a 'both' user (see sessions.service.ts).
  const showExploreOtherLifters = role === 'riser' && session.cancelled_by === session.lifter_id;
  const exploreHref = session.offering_category
    ? `/connect-lifter?category=${encodeURIComponent(session.offering_category)}`
    : '/connect-lifter';

  return (
    <SessionCardShell session={session} lifterProfile={lifterProfile}>
      {showExploreOtherLifters && (
        <Link
          href={exploreHref}
          className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-dash-match-badge-bg font-outfit text-sm text-white transition-opacity hover:opacity-90"
        >
          Explore other lifters
        </Link>
      )}
      <Link
        href={`/sessions/detail?session=${session.id}&role=${role}`}
        className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90"
      >
        View Details
      </Link>
    </SessionCardShell>
  );
}

export function MySessionsPage({
  initialTab,
  role,
}: {
  initialTab: SessionTab;
  role: SessionsViewerRole;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoaded, isSignedIn } = useAuth();
  const { TopBar, homeHref, tabRoutes, emptyCopy, showBrowseLiftersCta } = ROLE_CONFIG[role];
  const [activeTab, setActiveTab] = useState<SessionTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [sessions, setSessions] = useState<SessionDetail[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  // Mentor rating/photo aren't in the session DTO — batch-fetch each unique lifter's profile.
  const [lifterProfiles, setLifterProfiles] = useState<Record<string, LifterProfile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [cancelFlowSession, setCancelFlowSession] = useState<SessionDetail | null>(null);
  const [cancelBookingOpen, setCancelBookingOpen] = useState(false);
  const [rescheduleSessionTarget, setRescheduleSessionTarget] = useState<SessionDetail | null>(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const [feedbackFlowSession, setFeedbackFlowSession] = useState<SessionDetail | null>(null);
  const [reviewedSessionIds, setReviewedSessionIds] = useState<Set<string>>(new Set());
  const [disputeFlowSession, setDisputeFlowSession] = useState<SessionDetail | null>(null);
  const [agendaFlowSession, setAgendaFlowSession] = useState<SessionDetail | null>(null);
  const [lifterDetailSession, setLifterDetailSession] = useState<SessionDetail | null>(null);

  const [now, setNow] = useState(() => Date.now());
  const [respondingRescheduleId, setRespondingRescheduleId] = useState<string | null>(null);

  // Keeps the PENDING-session deadline countdown fresh without a per-second re-render.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // `?overlay=reschedule` is the deep link settings/notifications' "Booking
  // Cancelled!" notification sends users to. The link carries no session id (a pre-existing
  // gap, see DRIFT-020), so this opens the reschedule modal for the first upcoming session
  // once the list has loaded, rather than doing nothing.
  useEffect(() => {
    if (searchParams.get('overlay') !== 'reschedule') return;
    if (sessions.length === 0) return;
    setRescheduleSessionTarget(sessions[0]!);
  }, [searchParams, sessions]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetchSessions(
          { status: TAB_STATUSES[activeTab], role, page: currentPage, limit: SESSIONS_PER_PAGE },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setSessions(res.sessions);
        setTotalPages(res.total_pages);

        const lifterIds = [
          ...new Set(
            res.sessions
              .filter((s) => s.other_party.role === 'lifter')
              .map((s) => s.other_party.user_id),
          ),
        ];
        const profiles = await Promise.all(
          lifterIds.map((id) => fetchLifterProfile(id, ac.signal).catch(() => null)),
        );
        if (ac.signal.aborted) return;
        const byId: Record<string, LifterProfile> = {};
        for (const p of profiles) {
          if (p) byId[p.lifter_id] = p;
        }
        setLifterProfiles(byId);
      } catch {
        if (!ac.signal.aborted) setError(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, activeTab, currentPage, role]);

  // GET /api/sessions has no keyword param — search filters the loaded page client-side.
  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return sessions;
    return sessions.filter(
      (s) =>
        s.topic.toLowerCase().includes(query) ||
        s.other_party.name.toLowerCase().includes(query) ||
        formatSessionDate(s.scheduled_at).includes(query),
    );
  }, [sessions, searchQuery]);

  const handleTabClick = (tab: SessionTab) => {
    if (tab === activeTab) return;
    const route = tabRoutes[tab];
    if (route) {
      router.push(route);
    } else {
      setActiveTab(tab);
      setCurrentPage(1);
    }
  };

  const handleCancelClick = (session: SessionDetail) => {
    setCancelFlowSession(session);
  };

  const closeCancelFlow = () => {
    setCancelFlowSession(null);
    setCancelBookingOpen(false);
  };

  const handleChooseCancel = () => {
    setCancelBookingOpen(true);
  };

  const handleChooseReschedule = () => {
    setRescheduleSessionTarget(cancelFlowSession);
    setCancelFlowSession(null);
  };

  // The propose call only returns SessionView fields — spread over the
  // existing SessionDetail, same pattern as handleRespondToReschedule's
  // accept branch, so other_party/payment_status/etc are preserved.
  const handleRescheduled = (updated: SessionView) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
  };

  const handleConfirmCancel = async (reason: string) => {
    if (!cancelFlowSession) return;
    setCancelSubmitting(true);
    try {
      await cancelSession(cancelFlowSession.id, reason);
      setSessions((prev) => prev.filter((s) => s.id !== cancelFlowSession.id));
      closeCancelFlow();
    } catch {
      setError(true);
    } finally {
      setCancelSubmitting(false);
    }
  };

  // Mirrors handleConfirmCancel's in-place-update pattern: 'reject' cancels the
  // session (removed from Upcoming), 'accept' schedules it (merged in place —
  // respondToReschedule only returns SessionView fields, so spread over the
  // existing SessionDetail rather than replacing it, to keep other_party/payment_status/etc).
  const handleRespondToReschedule = async (session: SessionDetail, action: 'accept' | 'reject') => {
    setRespondingRescheduleId(session.id);
    try {
      const result = await respondToReschedule(session.id, action);
      if (action === 'reject') {
        setSessions((prev) => prev.filter((s) => s.id !== session.id));
      } else {
        setSessions((prev) =>
          prev.map((s) => (s.id === session.id ? { ...s, ...result.session } : s)),
        );
      }
    } catch {
      setError(true);
    } finally {
      setRespondingRescheduleId(null);
    }
  };

  const renderCard = (session: SessionDetail) => {
    const profile =
      session.other_party.role === 'lifter'
        ? (lifterProfiles[session.other_party.user_id] ?? null)
        : null;
    if (activeTab === 'Upcoming') {
      return (
        <UpcomingSessionCard
          key={session.id}
          session={session}
          lifterProfile={profile}
          role={role}
          now={now}
          respondingRescheduleId={respondingRescheduleId}
          onCancelClick={handleCancelClick}
          onEditAgendaClick={setAgendaFlowSession}
          onRespondToReschedule={handleRespondToReschedule}
          onViewDetailsClick={setLifterDetailSession}
        />
      );
    }
    if (activeTab === 'Completed') {
      return (
        <CompletedSessionCard
          key={session.id}
          session={session}
          lifterProfile={profile}
          reviewed={session.has_submitted_feedback || reviewedSessionIds.has(session.id)}
          role={role}
          onAddReview={setFeedbackFlowSession}
          onRaiseDispute={setDisputeFlowSession}
          onViewDetailsClick={setLifterDetailSession}
        />
      );
    }
    return <CancelledSessionCard key={session.id} session={session} lifterProfile={profile} role={role} />;
  };

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <TopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Sessions</h1>
            <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              View all your booked sessions right here
            </p>
          </div>
          <nav aria-label="Breadcrumb" className="shrink-0 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href={homeHref} className="hover:opacity-80">
              Home
            </Link>
            <span className="mx-2">&gt;&gt;</span>
            <span>My Sessions</span>
          </nav>
        </div>

        <div
          role="tablist"
          aria-label="Session status"
          className="relative mt-6 inline-flex h-[42px] w-[340px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
        >
          {/* Pill width = one flex-1 button (a third of the padded track), so it always aligns. */}
          <div
            className="brand-gradient-bg pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc((100%-0.75rem)/3)] rounded-[10px] transition-transform duration-300 ease-in-out"
            style={{ transform: `translateX(${SESSION_TABS.indexOf(activeTab) * 100}%)` }}
            aria-hidden
          />
          {SESSION_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => handleTabClick(tab)}
              className={`relative z-10 flex-1 px-2 font-outfit text-sm font-medium transition-colors ${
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
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search here..."
            className="h-full flex-1 border-0 bg-transparent font-outfit text-[16px] text-dash-placeholder outline-none placeholder:text-dash-placeholder focus:ring-0"
          />
        </div>

        <div className="mt-6">
          {!isLoaded || loading ? (
            <div className="flex justify-center py-24">
              <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
            </div>
          ) : !isSignedIn ? (
            <div className="flex justify-center py-24">
              <p className="font-outfit text-sm text-dash-text-quiet">Sign in to view your sessions.</p>
            </div>
          ) : error ? (
            <div className="flex justify-center py-24">
              <p className="font-outfit text-sm text-dash-text-quiet">Could not load your sessions.</p>
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg py-24">
              <p className="font-outfit text-sm text-dash-text-quiet">
                {searchQuery.trim() ? 'No sessions match your search.' : emptyCopy[activeTab]}
              </p>
              {showBrowseLiftersCta && activeTab === 'Upcoming' && !searchQuery.trim() && (
                <Link href="/connect-lifter" className="brand-gradient-text mt-3 font-outfit text-sm font-medium hover:opacity-80">
                  Browse lifters →
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {filteredSessions.map(renderCard)}
              </div>

              {totalPages > 1 && (
                <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
              )}
            </>
          )}
        </div>
      </main>

      <CancelSessionModal
        session={cancelFlowSession}
        scheduledLabel={cancelFlowSession ? formatSessionDate(cancelFlowSession.scheduled_at) : ''}
        open={cancelFlowSession !== null && !cancelBookingOpen}
        onClose={closeCancelFlow}
        onChooseCancel={handleChooseCancel}
        onChooseReschedule={handleChooseReschedule}
      />
      <CancelBookingConfirmationModal
        open={cancelBookingOpen}
        onClose={closeCancelFlow}
        onConfirm={handleConfirmCancel}
        submitting={cancelSubmitting}
      />
      <RescheduleDateTimeModal
        session={rescheduleSessionTarget}
        open={rescheduleSessionTarget !== null}
        onClose={() => setRescheduleSessionTarget(null)}
        onRescheduled={handleRescheduled}
      />
      {feedbackFlowSession && (
        <SessionFeedbackModal
          open={feedbackFlowSession !== null}
          onClose={() => setFeedbackFlowSession(null)}
          sessionId={feedbackFlowSession.id}
          role={role}
          otherPartyName={feedbackFlowSession.other_party.name}
          onSubmitted={() => {
            setReviewedSessionIds((prev) => new Set(prev).add(feedbackFlowSession.id));
          }}
        />
      )}
      {disputeFlowSession && (
        <ReportIssueModal
          open={disputeFlowSession !== null}
          onClose={() => setDisputeFlowSession(null)}
          sessionId={disputeFlowSession.id}
        />
      )}
      <AgendaEditorModal
        session={agendaFlowSession}
        open={agendaFlowSession !== null}
        onClose={() => setAgendaFlowSession(null)}
        onSaved={(agenda) => {
          setSessions((prev) =>
            prev.map((s) => (s.id === agendaFlowSession?.id ? { ...s, agenda } : s)),
          );
        }}
      />
      <LifterBookingDetailModal
        session={lifterDetailSession}
        open={lifterDetailSession !== null}
        onClose={() => setLifterDetailSession(null)}
        onCancelClick={handleCancelClick}
      />
    </div>
  );
}
